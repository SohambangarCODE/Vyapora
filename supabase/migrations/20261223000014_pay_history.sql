-- Pay history: each month's salary uses the pay that applied in that month.
-- staff_pay stays the current pay; staff_pay_history records every change with the month it applies
-- from. payroll_inputs_raw reads the pay in force on the month's last day, so a raise given on 1 Feb
-- no longer changes January's salary. update_staff only records a change when the pay really changes
-- (a phone-number edit no longer touches pay), and takes the month the new pay applies from.

create table public.staff_pay_history (
  staff_id uuid not null references public.staff (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  effective_from date not null check (effective_from = date_trunc('month', effective_from)::date),
  pay_type public.pay_type not null,
  base_rate numeric(12, 2) not null check (base_rate >= 0),
  ot_rate numeric(10, 2) check (ot_rate is null or ot_rate >= 0),
  commission_pct numeric(5, 2) check (commission_pct is null or commission_pct between 0 and 100),
  created_at timestamptz not null default now(),
  primary key (staff_id, effective_from)
);
create index staff_pay_history_business_idx on public.staff_pay_history (business_id);

alter table public.staff_pay_history enable row level security;
revoke all on public.staff_pay_history from anon, authenticated;
grant select on public.staff_pay_history to authenticated;
create policy staff_pay_history_read on public.staff_pay_history for select to authenticated
  using (public.can_payroll(business_id));

-- Everyone's current pay counts from the month they joined.
insert into public.staff_pay_history (staff_id, business_id, effective_from, pay_type, base_rate, ot_rate, commission_pct)
select p.staff_id, p.business_id, date_trunc('month', s.join_date)::date, p.pay_type, p.base_rate, p.ot_rate, p.commission_pct
from public.staff_pay p join public.staff s on s.id = p.staff_id;

create or replace function public.create_staff(
  p_business_id uuid,
  p_name text,
  p_phone text default null,
  p_designation text default null,
  p_join_date date default null,
  p_shift_id uuid default null,
  p_pay_type public.pay_type default 'monthly',
  p_base_rate numeric default 0,
  p_ot_rate numeric default null,
  p_commission_pct numeric default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform public.assert_access(p_business_id, '{owner}', 'staff');
  perform public.assert_staff_capacity(p_business_id);
  insert into public.staff (business_id, name, phone, designation, join_date, shift_id)
  values (p_business_id, btrim(p_name), nullif(btrim(p_phone), ''), nullif(btrim(p_designation), ''),
          coalesce(p_join_date, public.local_today(p_business_id)), public.resolve_shift(p_business_id, p_shift_id))
  returning id into v_id;
  insert into public.staff_pay (staff_id, business_id, pay_type, base_rate, ot_rate, commission_pct)
  values (v_id, p_business_id, p_pay_type, p_base_rate, p_ot_rate, p_commission_pct);
  insert into public.staff_pay_history (staff_id, business_id, effective_from, pay_type, base_rate, ot_rate, commission_pct)
  select v_id, p_business_id, date_trunc('month', s.join_date)::date, p_pay_type, p_base_rate, p_ot_rate, p_commission_pct
  from public.staff s where s.id = v_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'staff.created', 'staff', v_id, public.staff_snapshot(v_id));
  return v_id;
end;
$$;

-- New optional argument p_pay_from, so the old signature is replaced.
drop function public.update_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric);
create function public.update_staff(
  p_staff_id uuid,
  p_name text,
  p_phone text default null,
  p_designation text default null,
  p_join_date date default null,
  p_shift_id uuid default null,
  p_pay_type public.pay_type default 'monthly',
  p_base_rate numeric default 0,
  p_ot_rate numeric default null,
  p_commission_pct numeric default null,
  p_pay_from date default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_before jsonb;
  v_pay public.staff_pay%rowtype;
  v_from date;
begin
  select business_id into v_business from public.staff where id = p_staff_id;
  if v_business is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_business, '{owner}', 'staff');
  v_before := public.staff_snapshot(p_staff_id);
  update public.staff set
    name = btrim(p_name),
    phone = nullif(btrim(p_phone), ''),
    designation = nullif(btrim(p_designation), ''),
    join_date = coalesce(p_join_date, join_date),
    shift_id = public.resolve_shift(v_business, coalesce(p_shift_id, shift_id))
  where id = p_staff_id;
  select * into v_pay from public.staff_pay where staff_id = p_staff_id;
  -- Pay only changes (and is only recorded in the history) when one of its values really changes.
  if (v_pay.pay_type, v_pay.base_rate, v_pay.ot_rate, v_pay.commission_pct)
     is distinct from (p_pay_type, p_base_rate::numeric(12, 2), p_ot_rate::numeric(10, 2), p_commission_pct::numeric(5, 2)) then
    -- New pay applies from the start of the chosen month (default: this month), never a future month,
    -- and never into or before a month whose salary is already finalized.
    v_from := date_trunc('month', coalesce(p_pay_from, public.local_today(v_business)))::date;
    if v_from > date_trunc('month', public.local_today(v_business))::date then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.payroll_runs
               where business_id = v_business and status = 'finalized' and month >= v_from) then
      raise exception 'PAYROLL_LOCKED' using errcode = 'P0001';
    end if;
    update public.staff_pay set
      pay_type = p_pay_type, base_rate = p_base_rate, ot_rate = p_ot_rate, commission_pct = p_commission_pct
    where staff_id = p_staff_id;
    -- The new pay holds from v_from on: it replaces any change dated later.
    delete from public.staff_pay_history where staff_id = p_staff_id and effective_from > v_from;
    insert into public.staff_pay_history (staff_id, business_id, effective_from, pay_type, base_rate, ot_rate, commission_pct)
    values (p_staff_id, v_business, v_from, p_pay_type, p_base_rate, p_ot_rate, p_commission_pct)
    on conflict (staff_id, effective_from) do update
      set pay_type = excluded.pay_type, base_rate = excluded.base_rate, ot_rate = excluded.ot_rate,
          commission_pct = excluded.commission_pct, created_at = now();
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_business, auth.uid(), 'staff.updated', 'staff', p_staff_id, v_before, public.staff_snapshot(p_staff_id));
end;
$$;
revoke execute on function public.update_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric, date) from public, anon;
grant execute on function public.update_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric, date) to authenticated;

create or replace function public.payroll_inputs_raw(p_business_id uuid, p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select p_month as m_start, (p_month + interval '1 month' - interval '1 day')::date as m_end
  ),
  people as (
    select s.id, s.name,
           coalesce(h.pay_type, p.pay_type) as pay_type,
           coalesce(h.base_rate, p.base_rate) as base_rate,
           case when h.staff_id is null then p.ot_rate else h.ot_rate end as ot_rate,
           greatest(b.m_start, s.join_date) as d_from,
           least(b.m_end, coalesce(s.left_on, b.m_end)) as d_to
    from public.staff s
    join public.staff_pay p on p.staff_id = s.id
    cross join bounds b
    -- The pay in force on the month's last day; before the first change, the earliest pay known.
    left join lateral (
      select x.staff_id, x.pay_type, x.base_rate, x.ot_rate from public.staff_pay_history x
      where x.staff_id = s.id
      order by (x.effective_from <= b.m_end) desc,
               case when x.effective_from <= b.m_end then x.effective_from end desc nulls last,
               x.effective_from
      limit 1
    ) h on true
    where s.business_id = p_business_id
      and s.join_date <= b.m_end
      and (s.left_on is null or s.left_on >= b.m_start)
  )
  select jsonb_build_object(
    'month', to_char(p_month, 'YYYY-MM-DD'),
    'daysInMonth', extract(day from (select m_end from bounds))::int,
    'periodDays', coalesce(
      (select to_jsonb((settings->>'payroll_period_days')::int) from public.businesses
       where id = p_business_id and settings->>'payroll_period_days' in ('26', '30')),
      '"calendar"'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'staffId', pp.id,
        'name', pp.name,
        'payType', pp.pay_type,
        'baseRate', pp.base_rate,
        'otRate', pp.ot_rate,
        'days', coalesce((
          select jsonb_agg(jsonb_build_object(
            'date', to_char(d.day, 'YYYY-MM-DD'),
            'status', coalesce(e.override_status, e.status),
            'paidLeave', coalesce(e.override_status, e.status) = 'leave' and exists (
              select 1 from public.leave_requests r join public.leave_types t on t.id = r.leave_type_id
              where r.staff_id = pp.id and r.status = 'approved' and t.paid
                and d.day between r.from_date and r.to_date),
            'workedMinutes', e.worked_minutes,
            'otMinutes', e.ot_minutes
          ) order by d.day)
          from generate_series(pp.d_from::timestamp, pp.d_to::timestamp, interval '1 day') as g(ts)
          cross join lateral (select g.ts::date as day) d
          cross join lateral public.effective_day(pp.id, d.day) e
        ), '[]'::jsonb),
        'adjustments', coalesce((
          select jsonb_agg(jsonb_build_object('kind', a.kind, 'amount', a.amount, 'note', a.note)
                           order by a.created_at, a.id)
          from public.staff_adjustments a
          where a.staff_id = pp.id and a.month = p_month
        ), '[]'::jsonb),
        'advances', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', v.id,
            'givenOn', to_char(v.given_on, 'YYYY-MM-DD'),
            'outstanding', public.advance_outstanding(v.id),
            'recoveryMode', v.recovery_mode,
            'instalmentAmount', v.instalment_amount,
            'startMonth', to_char(v.start_month, 'YYYY-MM-DD')
          ) order by v.given_on, v.created_at, v.id)
          from public.staff_advances v
          where v.staff_id = pp.id and v.status = 'active'
            and v.given_on <= (select m_end from bounds)
        ), '[]'::jsonb)
      ) order by pp.name, pp.id)
      from people pp
    ), '[]'::jsonb)
  )
$$;
