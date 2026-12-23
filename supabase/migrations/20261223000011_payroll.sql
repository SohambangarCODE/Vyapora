-- Phase 2a: monthly payroll runs. The phone works out the payslips with @vyapora/payroll; the
-- server hands it the inputs, checks what it saves, and on finalize recovers advances. Spec §8.4, §9.

create table public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  -- md5 of the inputs the draft was worked out from; finalize refuses when they have changed.
  fingerprint text not null,
  computed_at timestamptz not null default now(),
  computed_by uuid references public.profiles (id) on delete set null,
  finalized_at timestamptz,
  finalized_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, month)
);
create trigger set_updated_at before update on public.payroll_runs for each row execute function public.set_updated_at();

create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.payroll_runs (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  month date not null,
  gross numeric(12, 2) not null,
  deductions numeric(12, 2) not null,
  net numeric(12, 2) not null check (net >= 0),
  breakdown jsonb not null,
  paid_at date,
  paid_via public.advance_paid_via,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (run_id, staff_id)
);
create index payslips_staff_idx on public.payslips (staff_id, month);
create index payslips_business_idx on public.payslips (business_id, month);
create trigger set_updated_at before update on public.payslips for each row execute function public.set_updated_at();

alter table public.advance_transactions
  add constraint advance_transactions_payslip_fk foreign key (payslip_id) references public.payslips (id) on delete set null;
create index advance_transactions_payslip_idx on public.advance_transactions (payslip_id);

-- ---------------------------------------------------------------- inputs

-- Raises unless p_month is the first of a month that has ended in the business's timezone.
create function public.assert_month_over(p_business_id uuid, p_month date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_month is null or extract(day from p_month) <> 1 then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if (p_month + interval '1 month')::date > public.local_today(p_business_id) then
    raise exception 'PAYROLL_MONTH_NOT_OVER' using errcode = 'P0001';
  end if;
end;
$$;

-- Everything the salary engine needs for one month, with no access check and nothing that
-- depends on when it is read: the fingerprint is md5 of this text.
create function public.payroll_inputs_raw(p_business_id uuid, p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select p_month as m_start, (p_month + interval '1 month' - interval '1 day')::date as m_end
  ),
  people as (
    select s.id, s.name, p.pay_type, p.base_rate, p.ot_rate,
           greatest(b.m_start, s.join_date) as d_from,
           least(b.m_end, coalesce(s.left_on, b.m_end)) as d_to
    from public.staff s
    join public.staff_pay p on p.staff_id = s.id
    cross join bounds b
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

create function public.payroll_fingerprint(p_business_id uuid, p_month date) returns text
language sql stable security definer set search_path = '' as $$
  select md5(public.payroll_inputs_raw(p_business_id, p_month)::text)
$$;

-- What the app feeds the engine, plus the fingerprint to send back with the draft.
create function public.payroll_inputs(p_business_id uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_inputs jsonb;
begin
  perform public.assert_payroll(p_business_id);
  perform public.assert_month_over(p_business_id, p_month);
  v_inputs := public.payroll_inputs_raw(p_business_id, p_month);
  return v_inputs || jsonb_build_object('fingerprint', md5(v_inputs::text));
end;
$$;

-- ---------------------------------------------------------------- drafts

-- p_payslips: [{staffId, lines: [{code, amount, note, edited}], days}] as the engine (and any hand
-- edits) produced it. p_fingerprint: the one payroll_inputs returned, so a change made in between
-- is caught here rather than saved into the draft.
create function public.save_payroll_draft(
  p_business_id uuid, p_month date, p_payslips jsonb, p_fingerprint text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_inputs jsonb;
  v_fingerprint text;
  v_run public.payroll_runs%rowtype;
  v_slip jsonb;
  v_line jsonb;
  v_person jsonb;
  v_code text;
  v_amount numeric;
  v_gross numeric;
  v_deductions numeric;
  v_advance numeric;
  v_ids uuid[] := '{}';
  v_staff_id uuid;
begin
  perform public.assert_payroll(p_business_id);
  perform public.assert_month_over(p_business_id, p_month);
  select * into v_run from public.payroll_runs where business_id = p_business_id and month = p_month for update;
  if v_run.status = 'finalized' then
    raise exception 'PAYROLL_FINALIZED' using errcode = 'P0001';
  end if;
  v_inputs := public.payroll_inputs_raw(p_business_id, p_month);
  v_fingerprint := md5(v_inputs::text);
  if p_fingerprint is distinct from v_fingerprint then
    raise exception 'PAYROLL_STALE' using errcode = 'P0001';
  end if;
  if p_payslips is null or jsonb_typeof(p_payslips) <> 'array' then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;

  if v_run.id is null then
    insert into public.payroll_runs (business_id, month, fingerprint, computed_by)
    values (p_business_id, p_month, v_fingerprint, auth.uid())
    returning * into v_run;
  else
    update public.payroll_runs set fingerprint = v_fingerprint, computed_at = now(), computed_by = auth.uid()
    where id = v_run.id returning * into v_run;
  end if;

  for v_slip in select value from jsonb_array_elements(p_payslips) loop
    select value into v_person from jsonb_array_elements(v_inputs->'staff')
    where value->>'staffId' = v_slip->>'staffId';
    if v_person is null or jsonb_typeof(v_slip->'lines') is distinct from 'array'
       or (v_slip->>'staffId')::uuid = any (v_ids) then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    v_staff_id := (v_slip->>'staffId')::uuid;
    v_ids := v_ids || v_staff_id;
    v_gross := 0;
    v_deductions := 0;
    v_advance := 0;
    for v_line in select value from jsonb_array_elements(v_slip->'lines') loop
      v_code := v_line->>'code';
      if jsonb_typeof(v_line->'amount') is distinct from 'number' then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      v_amount := (v_line->>'amount')::numeric;
      if v_amount < 0 or v_amount <> round(v_amount, 2) then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      if v_code in ('base', 'overtime', 'bonus', 'commission') then
        v_gross := v_gross + v_amount;
      elsif v_code in ('fine', 'deduction', 'advance') then
        v_deductions := v_deductions + v_amount;
        if v_code = 'advance' then
          v_advance := v_advance + v_amount;
        end if;
      else
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
    end loop;
    if v_advance > coalesce((select sum((a->>'outstanding')::numeric) from jsonb_array_elements(v_person->'advances') a), 0) then
      raise exception 'ADVANCE_RECOVERY_TOO_HIGH' using errcode = 'P0001';
    end if;
    if v_gross - v_deductions < 0 then
      raise exception 'PAYSLIP_NEGATIVE' using errcode = 'P0001';
    end if;
    insert into public.payslips (run_id, business_id, staff_id, month, gross, deductions, net, breakdown)
    values (v_run.id, p_business_id, v_staff_id, p_month, v_gross, v_deductions, v_gross - v_deductions,
            jsonb_build_object('lines', v_slip->'lines', 'days', coalesce(v_slip->'days', '{}'::jsonb)))
    on conflict (run_id, staff_id) do update
      set gross = excluded.gross, deductions = excluded.deductions, net = excluded.net,
          breakdown = excluded.breakdown;
  end loop;
  delete from public.payslips where run_id = v_run.id and staff_id <> all (v_ids);

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'payroll.draft_saved', 'payroll_run', v_run.id,
          jsonb_build_object('month', p_month, 'payslips', cardinality(v_ids)));
  return v_run.id;
end;
$$;

-- ---------------------------------------------------------------- finalize / unlock

create function public.finalize_payroll(p_run_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_run public.payroll_runs%rowtype;
  v_slip record;
  v_adv record;
  v_left numeric;
  v_take numeric;
  v_month_end date;
begin
  select * into v_run from public.payroll_runs where id = p_run_id for update;
  if v_run.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_run.business_id);
  if v_run.status = 'finalized' then
    raise exception 'PAYROLL_FINALIZED' using errcode = 'P0001';
  end if;
  perform 1 from public.staff_advances where business_id = v_run.business_id and status = 'active' for update;
  if public.payroll_fingerprint(v_run.business_id, v_run.month) is distinct from v_run.fingerprint then
    raise exception 'PAYROLL_STALE' using errcode = 'P0001';
  end if;
  v_month_end := (v_run.month + interval '1 month' - interval '1 day')::date;

  for v_slip in
    select p.id, p.staff_id,
           (select coalesce(sum((l->>'amount')::numeric), 0) from jsonb_array_elements(p.breakdown->'lines') l
            where l->>'code' = 'advance') as recover
    from public.payslips p where p.run_id = p_run_id
  loop
    v_left := v_slip.recover;
    for v_adv in
      select id, public.advance_outstanding(id) as owed from public.staff_advances
      where staff_id = v_slip.staff_id and status = 'active' and given_on <= v_month_end
      order by given_on, created_at, id
    loop
      exit when v_left <= 0;
      v_take := least(v_left, v_adv.owed);
      continue when v_take <= 0;
      insert into public.advance_transactions (business_id, advance_id, kind, amount, payslip_id, on_date, by_user)
      values (v_run.business_id, v_adv.id, 'recovery', v_take, v_slip.id, v_month_end, auth.uid());
      if v_take = v_adv.owed then
        update public.staff_advances set status = 'settled' where id = v_adv.id;
      end if;
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then
      raise exception 'ADVANCE_RECOVERY_TOO_HIGH' using errcode = 'P0001';
    end if;
  end loop;

  update public.payroll_runs set status = 'finalized', finalized_at = now(), finalized_by = auth.uid()
  where id = p_run_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_run.business_id, auth.uid(), 'payroll.finalized', 'payroll_run', p_run_id,
          jsonb_build_object('month', v_run.month,
                             'net_total', (select sum(net) from public.payslips where run_id = p_run_id)));
end;
$$;

-- Owner only. Undoes the run's net advance recoveries and reopens it as a draft.
create function public.unlock_payroll(p_run_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_run public.payroll_runs%rowtype;
  v_reason text;
  v_tx record;
begin
  select * into v_run from public.payroll_runs where id = p_run_id for update;
  if v_run.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_run.business_id, '{owner}', 'payroll');
  v_reason := public.require_note(p_reason);
  if v_run.status <> 'finalized' then
    raise exception 'PAYROLL_NOT_FINALIZED' using errcode = 'P0001';
  end if;

  for v_tx in
    select t.advance_id, t.payslip_id,
           sum(case when t.kind = 'recovery' then t.amount else -t.amount end) as net
    from public.advance_transactions t
    join public.payslips p on p.id = t.payslip_id
    where p.run_id = p_run_id and t.kind in ('recovery', 'reversal')
    group by t.advance_id, t.payslip_id
    having sum(case when t.kind = 'recovery' then t.amount else -t.amount end) > 0
  loop
    insert into public.advance_transactions (business_id, advance_id, kind, amount, payslip_id, on_date, by_user, note)
    values (v_run.business_id, v_tx.advance_id, 'reversal', v_tx.net, v_tx.payslip_id,
            public.local_today(v_run.business_id), auth.uid(), v_reason);
    update public.staff_advances set status = 'active' where id = v_tx.advance_id and status = 'settled';
  end loop;

  update public.payroll_runs set status = 'draft', finalized_at = null, finalized_by = null where id = p_run_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_run.business_id, auth.uid(), 'payroll.unlocked', 'payroll_run', p_run_id,
          jsonb_build_object('status', 'finalized'), jsonb_build_object('status', 'draft', 'reason', v_reason));
end;
$$;

create function public.mark_payslip_paid(p_payslip_id uuid, p_paid_on date, p_paid_via public.advance_paid_via) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_slip public.payslips%rowtype;
  v_status text;
begin
  select * into v_slip from public.payslips where id = p_payslip_id;
  if v_slip.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_slip.business_id);
  select status into v_status from public.payroll_runs where id = v_slip.run_id;
  if v_status <> 'finalized' then
    raise exception 'PAYROLL_NOT_FINALIZED' using errcode = 'P0001';
  end if;
  update public.payslips
  set paid_at = p_paid_on, paid_via = case when p_paid_on is null then null else coalesce(p_paid_via, 'cash') end
  where id = p_payslip_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_slip.business_id, auth.uid(), 'payslip.paid', 'payslip', p_payslip_id,
          jsonb_build_object('paid_at', v_slip.paid_at, 'paid_via', v_slip.paid_via),
          jsonb_build_object('paid_at', p_paid_on, 'paid_via', p_paid_via));
end;
$$;

create function public.payroll_months(p_business_id uuid)
returns table (month date, status text, staff_count int, net_total numeric, paid_count int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_payroll(p_business_id);
  return query
    select r.month, r.status, count(p.id)::int, coalesce(sum(p.net), 0), count(p.paid_at)::int
    from public.payroll_runs r
    left join public.payslips p on p.run_id = r.id
    where r.business_id = p_business_id
    group by r.id
    order by r.month desc;
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.payroll_runs enable row level security;
alter table public.payslips enable row level security;

create policy payroll_runs_read on public.payroll_runs for select to authenticated
  using (public.can_payroll(business_id));
-- Policies run as the caller, who may not see payroll_runs.
create function public.payroll_run_finalized(p_run_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payroll_runs where id = p_run_id and status = 'finalized')
$$;

-- Workers see their own payslips once the month is finalized.
create policy payslips_read on public.payslips for select to authenticated
  using (
    public.can_payroll(business_id)
    or (
      exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
      and public.payroll_run_finalized(run_id)
    )
  );

revoke all on public.payroll_runs, public.payslips from anon, authenticated;
grant select on public.payroll_runs, public.payslips to authenticated;

revoke execute on function public.assert_month_over(uuid, date) from public, anon, authenticated;
revoke execute on function public.payroll_inputs_raw(uuid, date) from public, anon, authenticated;
revoke execute on function public.payroll_fingerprint(uuid, date) from public, anon, authenticated;

revoke execute on function public.payroll_run_finalized(uuid) from public, anon;
grant execute on function public.payroll_run_finalized(uuid) to authenticated;
revoke execute on function public.payroll_inputs(uuid, date) from public, anon;
revoke execute on function public.save_payroll_draft(uuid, date, jsonb, text) from public, anon;
revoke execute on function public.finalize_payroll(uuid) from public, anon;
revoke execute on function public.unlock_payroll(uuid, text) from public, anon;
revoke execute on function public.mark_payslip_paid(uuid, date, public.advance_paid_via) from public, anon;
revoke execute on function public.payroll_months(uuid) from public, anon;
grant execute on function public.payroll_inputs(uuid, date) to authenticated;
grant execute on function public.save_payroll_draft(uuid, date, jsonb, text) to authenticated;
grant execute on function public.finalize_payroll(uuid) to authenticated;
grant execute on function public.unlock_payroll(uuid, text) to authenticated;
grant execute on function public.mark_payslip_paid(uuid, date, public.advance_paid_via) to authenticated;
grant execute on function public.payroll_months(uuid) to authenticated;
