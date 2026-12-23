-- Phase 2a: who may run payroll, the salary advances ledger and monthly adjustments. Spec §2, §8.4, §8.4a, §9.

-- ---------------------------------------------------------------- payroll access

-- Managers see no salary data unless the owner allows it.
alter table public.memberships add column payroll_access boolean not null default false;

create function public.can_payroll(p_business_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships
    where business_id = p_business_id and user_id = auth.uid() and status = 'active'
      and (role = 'owner' or (role = 'manager' and payroll_access))
  )
$$;

-- Raises NOT_ALLOWED / MODULE_DISABLED unless the caller may run payroll here and the module is on.
create function public.assert_payroll(p_business_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_payroll(p_business_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not public.module_enabled(p_business_id, 'payroll') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
end;
$$;

create function public.set_payroll_access(p_membership_id uuid, p_allow boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_member public.memberships%rowtype;
begin
  select * into v_member from public.memberships where id = p_membership_id;
  if v_member.id is null or not public.has_role(v_member.business_id, '{owner}') or v_member.role <> 'manager' then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  update public.memberships set payroll_access = coalesce(p_allow, false) where id = p_membership_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_member.business_id, auth.uid(), 'member.payroll_access', 'membership', p_membership_id,
          jsonb_build_object('payroll_access', v_member.payroll_access),
          jsonb_build_object('payroll_access', coalesce(p_allow, false)));
end;
$$;

-- Pay rates: owners and managers with payroll access, plus each worker's own row.
drop policy staff_pay_read on public.staff_pay;
create policy staff_pay_read on public.staff_pay for select to authenticated
  using (
    public.can_payroll(business_id)
    or exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------- tables

create type public.advance_paid_via as enum ('cash', 'upi', 'bank');
create type public.recovery_mode as enum ('full', 'instalment', 'manual');
create type public.advance_status as enum ('active', 'settled', 'void');
create type public.advance_tx_kind as enum ('recovery', 'repayment', 'reversal');
create type public.adjustment_kind as enum ('bonus', 'commission', 'fine', 'deduction');

create table public.staff_advances (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  given_on date not null,
  paid_via public.advance_paid_via not null,
  given_by uuid references public.profiles (id) on delete set null,
  note text check (note is null or char_length(note) <= 200),
  slip_path text,
  recovery_mode public.recovery_mode not null default 'full',
  instalment_amount numeric(12, 2) check (instalment_amount is null or instalment_amount > 0),
  -- First month whose salary recovers it.
  start_month date not null check (extract(day from start_month) = 1),
  status public.advance_status not null default 'active',
  void_reason text check (void_reason is null or char_length(void_reason) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((recovery_mode = 'instalment') = (instalment_amount is not null))
);
create index staff_advances_staff_idx on public.staff_advances (business_id, staff_id, status);
create trigger set_updated_at before update on public.staff_advances for each row execute function public.set_updated_at();

create table public.advance_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  advance_id uuid not null references public.staff_advances (id) on delete cascade,
  kind public.advance_tx_kind not null,
  amount numeric(12, 2) not null check (amount > 0),
  payslip_id uuid, -- FK to payslips added with the payroll tables
  on_date date not null,
  by_user uuid references public.profiles (id) on delete set null,
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index advance_transactions_advance_idx on public.advance_transactions (advance_id);
create index advance_transactions_business_idx on public.advance_transactions (business_id);

create table public.staff_adjustments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  kind public.adjustment_kind not null,
  amount numeric(12, 2) not null check (amount > 0),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index staff_adjustments_month_idx on public.staff_adjustments (business_id, month);

-- ---------------------------------------------------------------- balances

-- Runs as the caller, so RLS decides whose advances it can see.
create function public.advance_outstanding(p_advance_id uuid) returns numeric
language sql stable set search_path = '' as $$
  select a.amount
    - coalesce((select sum(t.amount) from public.advance_transactions t
                where t.advance_id = a.id and t.kind in ('recovery', 'repayment')), 0)
    + coalesce((select sum(t.amount) from public.advance_transactions t
                where t.advance_id = a.id and t.kind = 'reversal'), 0)
  from public.staff_advances a where a.id = p_advance_id
$$;

-- Payroll users get everyone with an open advance; a worker gets only their own row.
create function public.staff_advance_balances(p_business_id uuid)
returns table (staff_id uuid, outstanding numeric, open_count int)
language sql stable security definer set search_path = '' as $$
  select a.staff_id, sum(public.advance_outstanding(a.id)), count(*)::int
  from public.staff_advances a
  join public.staff s on s.id = a.staff_id
  where a.business_id = p_business_id and a.status = 'active'
    and (public.can_payroll(p_business_id) or s.user_id = auth.uid())
  group by a.staff_id
$$;

-- ---------------------------------------------------------------- advances

create function public.record_advance(
  p_staff_id uuid, p_amount numeric, p_given_on date, p_paid_via public.advance_paid_via, p_note text,
  p_recovery_mode public.recovery_mode, p_instalment_amount numeric, p_start_month date
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_mode public.recovery_mode := coalesce(p_recovery_mode, 'full');
  v_given date;
  v_row public.staff_advances%rowtype;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_staff.business_id);
  if v_mode = 'instalment' and p_instalment_amount is null then
    raise exception 'INSTALMENT_REQUIRED' using errcode = 'P0001';
  end if;
  v_given := coalesce(p_given_on, public.local_today(v_staff.business_id));
  insert into public.staff_advances (
    business_id, staff_id, amount, given_on, paid_via, given_by, note,
    recovery_mode, instalment_amount, start_month)
  values (
    v_staff.business_id, p_staff_id, p_amount, v_given, coalesce(p_paid_via, 'cash'), auth.uid(),
    nullif(btrim(coalesce(p_note, '')), ''), v_mode,
    case when v_mode = 'instalment' then p_instalment_amount end,
    date_trunc('month', coalesce(p_start_month, v_given))::date)
  returning * into v_row;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_staff.business_id, auth.uid(), 'advance.recorded', 'staff_advance', v_row.id, to_jsonb(v_row));
  return v_row.id;
end;
$$;

create function public.set_advance_slip(p_advance_id uuid, p_slip_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_adv public.staff_advances%rowtype;
begin
  select * into v_adv from public.staff_advances where id = p_advance_id;
  if v_adv.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_adv.business_id);
  if p_slip_path is distinct from v_adv.business_id::text || '/' || v_adv.staff_id::text || '/' || v_adv.id::text || '.jpg' then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  update public.staff_advances set slip_path = p_slip_path where id = p_advance_id;
end;
$$;

create function public.void_advance(p_advance_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := public.require_note(p_reason);
  v_adv public.staff_advances%rowtype;
begin
  select * into v_adv from public.staff_advances where id = p_advance_id for update;
  if v_adv.id is null or v_adv.status = 'void' then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_adv.business_id);
  if exists (select 1 from public.advance_transactions
             where advance_id = p_advance_id and kind in ('recovery', 'repayment')) then
    raise exception 'ADVANCE_HAS_RECOVERIES' using errcode = 'P0001';
  end if;
  update public.staff_advances set status = 'void', void_reason = v_reason where id = p_advance_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_adv.business_id, auth.uid(), 'advance.voided', 'staff_advance', p_advance_id,
          jsonb_build_object('status', v_adv.status), jsonb_build_object('status', 'void', 'reason', v_reason));
end;
$$;

-- A cash repayment outside payroll, applied to the oldest open advance first.
create function public.record_repayment(p_staff_id uuid, p_amount numeric, p_on_date date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_left numeric := p_amount;
  v_total numeric;
  v_adv record;
  v_take numeric;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null or p_amount is null or p_amount <= 0 then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_staff.business_id);
  perform 1 from public.staff_advances where staff_id = p_staff_id and status = 'active' for update;
  select coalesce(sum(public.advance_outstanding(id)), 0) into v_total
  from public.staff_advances where staff_id = p_staff_id and status = 'active';
  if p_amount > v_total then
    raise exception 'REPAYMENT_TOO_HIGH' using errcode = 'P0001';
  end if;
  for v_adv in
    select id, public.advance_outstanding(id) as owed from public.staff_advances
    where staff_id = p_staff_id and status = 'active' order by given_on, created_at
  loop
    exit when v_left <= 0;
    v_take := least(v_left, v_adv.owed);
    continue when v_take <= 0;
    insert into public.advance_transactions (business_id, advance_id, kind, amount, on_date, by_user, note)
    values (v_staff.business_id, v_adv.id, 'repayment', v_take,
            coalesce(p_on_date, public.local_today(v_staff.business_id)), auth.uid(), nullif(btrim(coalesce(p_note, '')), ''));
    if v_take = v_adv.owed then
      update public.staff_advances set status = 'settled' where id = v_adv.id;
    end if;
    v_left := v_left - v_take;
  end loop;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_staff.business_id, auth.uid(), 'advance.repaid', 'staff', p_staff_id,
          jsonb_build_object('amount', p_amount, 'on_date', p_on_date, 'note', p_note));
end;
$$;

-- ---------------------------------------------------------------- adjustments and settings

create function public.add_adjustment(
  p_staff_id uuid, p_month date, p_kind public.adjustment_kind, p_amount numeric, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_row public.staff_adjustments%rowtype;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_staff.business_id);
  insert into public.staff_adjustments (business_id, staff_id, month, kind, amount, note, created_by)
  values (v_staff.business_id, p_staff_id, p_month, p_kind, p_amount, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning * into v_row;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_staff.business_id, auth.uid(), 'adjustment.added', 'staff_adjustment', v_row.id, to_jsonb(v_row));
  return v_row.id;
end;
$$;

create function public.delete_adjustment(p_adjustment_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.staff_adjustments%rowtype;
begin
  select * into v_row from public.staff_adjustments where id = p_adjustment_id;
  if v_row.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_row.business_id);
  delete from public.staff_adjustments where id = p_adjustment_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before)
  values (v_row.business_id, auth.uid(), 'adjustment.deleted', 'staff_adjustment', p_adjustment_id, to_jsonb(v_row));
end;
$$;

-- How monthly pay is prorated: null = calendar days of the month, or a fixed 26 / 30. Owner only.
create function public.set_payroll_settings(p_business_id uuid, p_period_days int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
begin
  perform public.assert_access(p_business_id, '{owner}', 'payroll');
  if p_period_days is not null and p_period_days not in (26, 30) then
    raise exception 'PERIOD_DAYS_INVALID' using errcode = 'P0001';
  end if;
  select settings->'payroll_period_days' into v_before from public.businesses where id = p_business_id;
  update public.businesses
  set settings = case when p_period_days is null then settings - 'payroll_period_days'
                      else settings || jsonb_build_object('payroll_period_days', p_period_days) end
  where id = p_business_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'payroll.settings', 'business', p_business_id,
          jsonb_build_object('payroll_period_days', v_before), jsonb_build_object('payroll_period_days', p_period_days));
end;
$$;

-- ---------------------------------------------------------------- slip photos

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('advance-slips', 'advance-slips', false, 1048576, '{image/jpeg}')
on conflict (id) do nothing;

create function public.payroll_folder(p_business text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships
    where user_id = auth.uid() and status = 'active' and business_id::text = p_business
      and (role = 'owner' or (role = 'manager' and payroll_access))
  )
$$;

create policy advance_slips_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'advance-slips' and public.payroll_folder((storage.foldername(name))[1]));

create policy advance_slips_read on storage.objects for select to authenticated
  using (
    bucket_id = 'advance-slips'
    and (
      public.payroll_folder((storage.foldername(name))[1])
      or public.is_own_staff_folder((storage.foldername(name))[1], (storage.foldername(name))[2])
    )
  );

-- ---------------------------------------------------------------- access

alter table public.staff_advances enable row level security;
alter table public.advance_transactions enable row level security;
alter table public.staff_adjustments enable row level security;

create policy staff_advances_read on public.staff_advances for select to authenticated
  using (
    public.can_payroll(business_id)
    or exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
  );
create policy advance_transactions_read on public.advance_transactions for select to authenticated
  using (
    public.can_payroll(business_id)
    or exists (
      select 1 from public.staff_advances a join public.staff s on s.id = a.staff_id
      where a.id = advance_id and s.user_id = (select auth.uid())
    )
  );
-- Workers see adjustments only as lines on their finalized payslips.
create policy staff_adjustments_read on public.staff_adjustments for select to authenticated
  using (public.can_payroll(business_id));

-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.staff_advances, public.advance_transactions, public.staff_adjustments from anon, authenticated;
grant select on public.staff_advances, public.advance_transactions, public.staff_adjustments to authenticated;

-- Internal helpers.
revoke execute on function public.assert_payroll(uuid) from public, anon, authenticated;

-- Policy helpers and client RPCs.
revoke execute on function public.can_payroll(uuid) from public, anon;
revoke execute on function public.payroll_folder(text) from public, anon;
revoke execute on function public.advance_outstanding(uuid) from public, anon;
revoke execute on function public.staff_advance_balances(uuid) from public, anon;
revoke execute on function public.set_payroll_access(uuid, boolean) from public, anon;
revoke execute on function public.record_advance(uuid, numeric, date, public.advance_paid_via, text, public.recovery_mode, numeric, date) from public, anon;
revoke execute on function public.set_advance_slip(uuid, text) from public, anon;
revoke execute on function public.void_advance(uuid, text) from public, anon;
revoke execute on function public.record_repayment(uuid, numeric, date, text) from public, anon;
revoke execute on function public.add_adjustment(uuid, date, public.adjustment_kind, numeric, text) from public, anon;
revoke execute on function public.delete_adjustment(uuid) from public, anon;
revoke execute on function public.set_payroll_settings(uuid, int) from public, anon;
grant execute on function public.can_payroll(uuid) to authenticated;
grant execute on function public.payroll_folder(text) to authenticated;
grant execute on function public.advance_outstanding(uuid) to authenticated;
grant execute on function public.staff_advance_balances(uuid) to authenticated;
grant execute on function public.set_payroll_access(uuid, boolean) to authenticated;
grant execute on function public.record_advance(uuid, numeric, date, public.advance_paid_via, text, public.recovery_mode, numeric, date) to authenticated;
grant execute on function public.set_advance_slip(uuid, text) to authenticated;
grant execute on function public.void_advance(uuid, text) to authenticated;
grant execute on function public.record_repayment(uuid, numeric, date, text) to authenticated;
grant execute on function public.add_adjustment(uuid, date, public.adjustment_kind, numeric, text) to authenticated;
grant execute on function public.delete_adjustment(uuid) to authenticated;
grant execute on function public.set_payroll_settings(uuid, int) to authenticated;
