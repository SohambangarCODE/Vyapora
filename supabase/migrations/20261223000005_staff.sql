-- Phase 1: staff, pay and shifts. Spec §8.1, §9 "Staff & attendance".
-- Staff management is owner-only (v1); managers read the list, staff read their own rows.

create type public.pay_type as enum ('monthly', 'daily', 'hourly');

-- ---------------------------------------------------------------- helpers

-- Today's date where the business is (all dates in attendance are local, never UTC).
create function public.local_today(p_business_id uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone b.timezone)::date from public.businesses b where b.id = p_business_id
$$;

-- Raises NOT_ALLOWED / MODULE_DISABLED unless the caller has one of the roles and the module is on.
create function public.assert_access(p_business_id uuid, p_roles public.member_role[], p_module text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_role(p_business_id, p_roles) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not public.module_enabled(p_business_id, p_module) then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------- shifts

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  start_time time not null,
  end_time time not null,
  grace_minutes int not null default 10 check (grace_minutes between 0 and 120),
  break_minutes int not null default 60 check (break_minutes between 0 and 240),
  min_full_day_minutes int not null default 360 check (min_full_day_minutes between 1 and 1440),
  min_half_day_minutes int not null default 180 check (min_half_day_minutes >= 0),
  weekly_off smallint[] not null default '{0}' check (weekly_off <@ '{0,1,2,3,4,5,6}'::smallint[]),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shifts_end_after_start check (end_time > start_time),
  constraint shifts_half_below_full check (min_half_day_minutes < min_full_day_minutes)
);
create index shifts_business_idx on public.shifts (business_id);
create unique index shifts_one_default on public.shifts (business_id) where is_default;
create trigger set_updated_at before update on public.shifts for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- staff

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  phone text check (phone is null or phone ~ '^[0-9+ -]{6,20}$'),
  designation text check (designation is null or char_length(designation) <= 40),
  join_date date not null default current_date,
  shift_id uuid references public.shifts (id) on delete set null,
  user_id uuid references public.profiles (id) on delete set null,
  active boolean not null default true,
  left_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index staff_business_active_idx on public.staff (business_id, active);
-- One active staff record per user per business; deactivated records keep their link as history.
create unique index staff_business_user_idx on public.staff (business_id, user_id) where user_id is not null and active;
create index staff_user_idx on public.staff (user_id) where user_id is not null;
create trigger set_updated_at before update on public.staff for each row execute function public.set_updated_at();

create table public.staff_pay (
  staff_id uuid primary key references public.staff (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  pay_type public.pay_type not null,
  base_rate numeric(12, 2) not null check (base_rate >= 0),
  ot_rate numeric(10, 2) check (ot_rate is null or ot_rate >= 0),
  commission_pct numeric(5, 2) check (commission_pct is null or commission_pct between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.staff_pay for each row execute function public.set_updated_at();

alter table public.memberships
  add constraint memberships_staff_id_fkey foreign key (staff_id) references public.staff (id) on delete set null;

-- ---------------------------------------------------------------- defaults for every business

create function public.business_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shifts (business_id, name, start_time, end_time, is_default)
  values (new.id, 'General', '09:00', '18:00', true);
  return new;
end;
$$;
create trigger business_defaults after insert on public.businesses
  for each row execute function public.business_defaults();

insert into public.shifts (business_id, name, start_time, end_time, is_default)
select id, 'General', '09:00', '18:00', true from public.businesses;

-- ---------------------------------------------------------------- staff limit

-- Locks the business's organization and raises PLAN_LIMIT_STAFF if it already has max_staff active staff.
create function public.assert_staff_capacity(p_business_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org_id uuid;
  v_max int;
  v_count int;
begin
  select o.id, p.max_staff into v_org_id, v_max
  from public.businesses b
  join public.organizations o on o.id = b.org_id
  join public.plans p on p.key = o.plan
  where b.id = p_business_id;
  perform 1 from public.organizations where id = v_org_id for update;
  select count(*) into v_count
  from public.staff s join public.businesses b on b.id = s.business_id
  where b.org_id = v_org_id and s.active;
  if v_count >= v_max then
    raise exception 'PLAN_LIMIT_STAFF' using errcode = 'P0001';
  end if;
end;
$$;

-- The staff row plus its pay, as one JSON object (for audit before/after).
create function public.staff_snapshot(p_staff_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(s) || coalesce(jsonb_build_object(
    'pay_type', p.pay_type, 'base_rate', p.base_rate, 'ot_rate', p.ot_rate, 'commission_pct', p.commission_pct), '{}'::jsonb)
  from public.staff s left join public.staff_pay p on p.staff_id = s.id
  where s.id = p_staff_id
$$;

-- A shift of this business, or its default shift when p_shift_id is null or belongs elsewhere.
create function public.resolve_shift(p_business_id uuid, p_shift_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select id from public.shifts where id = p_shift_id and business_id = p_business_id),
    (select id from public.shifts where business_id = p_business_id and is_default)
  )
$$;

-- ---------------------------------------------------------------- RPCs

create function public.create_staff(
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
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'staff.created', 'staff', v_id, public.staff_snapshot(v_id));
  return v_id;
end;
$$;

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
  p_commission_pct numeric default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid;
  v_before jsonb;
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
  update public.staff_pay set
    pay_type = p_pay_type, base_rate = p_base_rate, ot_rate = p_ot_rate, commission_pct = p_commission_pct
  where staff_id = p_staff_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_business, auth.uid(), 'staff.updated', 'staff', p_staff_id, v_before, public.staff_snapshot(p_staff_id));
end;
$$;

create function public.set_staff_active(p_staff_id uuid, p_active boolean, p_left_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_staff.business_id, '{owner}', 'staff');
  if p_active = v_staff.active then
    return;
  end if;
  if p_active then
    perform public.assert_staff_capacity(v_staff.business_id);
    update public.staff set active = true, left_on = null where id = p_staff_id;
  else
    update public.staff
    set active = false, left_on = coalesce(p_left_on, public.local_today(v_staff.business_id))
    where id = p_staff_id;
    update public.memberships set status = 'removed'
    where business_id = v_staff.business_id and staff_id = p_staff_id and role <> 'owner';
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_staff.business_id, auth.uid(), case when p_active then 'staff.reactivated' else 'staff.deactivated' end,
          'staff', p_staff_id, to_jsonb(v_staff), public.staff_snapshot(p_staff_id));
end;
$$;

-- ---------------------------------------------------------------- RLS and grants

alter table public.shifts enable row level security;
alter table public.staff enable row level security;
alter table public.staff_pay enable row level security;

-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.shifts, public.staff, public.staff_pay from anon, authenticated;
grant select on public.shifts, public.staff, public.staff_pay to authenticated;
grant insert (business_id, name, start_time, end_time, grace_minutes, break_minutes, min_full_day_minutes, min_half_day_minutes, weekly_off)
  on public.shifts to authenticated;
grant update (name, start_time, end_time, grace_minutes, break_minutes, min_full_day_minutes, min_half_day_minutes, weekly_off)
  on public.shifts to authenticated;

create policy shifts_read on public.shifts for select to authenticated using (public.has_role(business_id));
create policy shifts_insert_owner on public.shifts for insert to authenticated with check (public.has_role(business_id, '{owner}'));
create policy shifts_update_owner on public.shifts for update to authenticated
  using (public.has_role(business_id, '{owner}')) with check (public.has_role(business_id, '{owner}'));

create policy staff_read on public.staff for select to authenticated
  using (public.has_role(business_id, '{owner,manager}') or user_id = (select auth.uid()));

create policy staff_pay_read on public.staff_pay for select to authenticated
  using (
    public.has_role(business_id, '{owner}')
    or exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
  );

-- Internal helpers: never callable by clients.
revoke execute on function public.local_today(uuid) from public, anon, authenticated;
revoke execute on function public.assert_access(uuid, public.member_role[], text) from public, anon, authenticated;
revoke execute on function public.business_defaults() from public, anon, authenticated;
revoke execute on function public.assert_staff_capacity(uuid) from public, anon, authenticated;
revoke execute on function public.staff_snapshot(uuid) from public, anon, authenticated;
revoke execute on function public.resolve_shift(uuid, uuid) from public, anon, authenticated;

-- Client RPCs.
revoke execute on function public.create_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric) from public, anon;
revoke execute on function public.update_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric) from public, anon;
revoke execute on function public.set_staff_active(uuid, boolean, date) from public, anon;
grant execute on function public.create_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric) to authenticated;
grant execute on function public.update_staff(uuid, text, text, text, date, uuid, public.pay_type, numeric, numeric, numeric) to authenticated;
grant execute on function public.set_staff_active(uuid, boolean, date) to authenticated;
