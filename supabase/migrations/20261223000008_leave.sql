-- Phase 1: holidays, leave types, leave requests and balances. Spec §8.3, §9.
-- Full days only in v1.

-- ---------------------------------------------------------------- holidays

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  on_date date not null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (business_id, on_date)
);

-- ---------------------------------------------------------------- leave types

create table public.leave_types (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  paid boolean not null default true,
  annual_quota numeric(4, 1) check (annual_quota is null or annual_quota >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leave_types_business_idx on public.leave_types (business_id);
create trigger set_updated_at before update on public.leave_types for each row execute function public.set_updated_at();

create or replace function public.business_defaults() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.shifts (business_id, name, start_time, end_time, is_default)
  values (new.id, 'General', '09:00', '18:00', true);
  insert into public.leave_types (business_id, name, paid, annual_quota) values
    (new.id, 'Casual leave', true, 12),
    (new.id, 'Sick leave', true, 6),
    (new.id, 'Unpaid leave', false, null);
  return new;
end;
$$;

insert into public.leave_types (business_id, name, paid, annual_quota)
select b.id, t.name, t.paid, t.quota
from public.businesses b
cross join (values ('Casual leave', true, 12::numeric), ('Sick leave', true, 6::numeric), ('Unpaid leave', false, null::numeric)) as t(name, paid, quota);

-- ---------------------------------------------------------------- leave requests

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  leave_type_id uuid not null references public.leave_types (id),
  from_date date not null,
  to_date date not null,
  reason text check (reason is null or char_length(reason) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leave_requests_range check (to_date >= from_date)
);
create index leave_requests_staff_idx on public.leave_requests (staff_id, from_date);
create index leave_requests_business_status_idx on public.leave_requests (business_id, status);
create trigger set_updated_at before update on public.leave_requests for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- helpers

-- The caller's active staff id in this business, or NOT_A_STAFF_MEMBER.
create function public.my_staff_id(p_business_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff_id uuid;
begin
  select m.staff_id into v_staff_id
  from public.memberships m join public.staff s on s.id = m.staff_id
  where m.business_id = p_business_id and m.user_id = auth.uid() and m.status = 'active' and s.active;
  if v_staff_id is null then
    raise exception 'NOT_A_STAFF_MEMBER' using errcode = 'P0001';
  end if;
  return v_staff_id;
end;
$$;

-- True when the caller is the staff member, or an owner/manager of their business.
create function public.can_view_staff(p_staff_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.id = p_staff_id
      and (s.user_id = auth.uid() or public.has_role(s.business_id, '{owner,manager}'))
  )
$$;

-- Working days in [p_from, p_to] for this staff member: skips their shift's weekly offs and holidays.
create function public.count_leave_days(p_staff_id uuid, p_from date, p_to date) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.staff s
  left join public.shifts sh on sh.id = s.shift_id
  cross join generate_series(p_from, p_to, interval '1 day') as g(d)
  where s.id = p_staff_id
    and not (extract(dow from g.d)::smallint = any (coalesce(sh.weekly_off, '{0}')))
    and not exists (select 1 from public.holidays h where h.business_id = s.business_id and h.on_date = g.d::date)
$$;

-- ---------------------------------------------------------------- RPCs

create function public.leave_days(p_staff_id uuid, p_from date, p_to date) returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_view_staff(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'LEAVE_INVALID_RANGE' using errcode = 'P0001';
  end if;
  return public.count_leave_days(p_staff_id, p_from, p_to);
end;
$$;

create function public.leave_balances(p_staff_id uuid)
returns table (leave_type_id uuid, name text, paid boolean, annual_quota numeric, used numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_business uuid;
  v_year_start date;
  v_year_end date;
begin
  if not public.can_view_staff(p_staff_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  select business_id into v_business from public.staff where id = p_staff_id;
  v_year_start := date_trunc('year', public.local_today(v_business))::date;
  v_year_end := (v_year_start + interval '1 year' - interval '1 day')::date;
  return query
  select t.id, t.name, t.paid, t.annual_quota,
         coalesce((
           select sum(public.count_leave_days(p_staff_id, greatest(r.from_date, v_year_start), least(r.to_date, v_year_end)))
           from public.leave_requests r
           where r.staff_id = p_staff_id and r.leave_type_id = t.id and r.status = 'approved'
             and r.to_date >= v_year_start and r.from_date <= v_year_end
         ), 0)::numeric
  from public.leave_types t
  where t.business_id = v_business and t.active
  order by t.name;
end;
$$;

create function public.request_leave(p_business_id uuid, p_leave_type_id uuid, p_from date, p_to date, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff_id uuid := public.my_staff_id(p_business_id);
  v_id uuid;
begin
  if not public.module_enabled(p_business_id, 'leave') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.leave_types where id = p_leave_type_id and business_id = p_business_id and active) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from + 1 > 60
     or p_from < public.local_today(p_business_id) - 30 then
    raise exception 'LEAVE_INVALID_RANGE' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.leave_requests
             where staff_id = v_staff_id and status in ('pending', 'approved')
               and from_date <= p_to and to_date >= p_from) then
    raise exception 'LEAVE_OVERLAP' using errcode = 'P0001';
  end if;
  insert into public.leave_requests (business_id, staff_id, leave_type_id, from_date, to_date, reason)
  values (p_business_id, v_staff_id, p_leave_type_id, p_from, p_to, nullif(btrim(p_reason), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.decide_leave(p_request_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.leave_requests%rowtype;
begin
  select * into v_req from public.leave_requests where id = p_request_id for update;
  if v_req.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_req.business_id, '{owner,manager}', 'leave');
  -- Nobody decides their own leave (an owner has no staff record unless they added one for themselves).
  if exists (select 1 from public.staff where id = v_req.staff_id and user_id = auth.uid()) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'LEAVE_NOT_PENDING' using errcode = 'P0001';
  end if;
  update public.leave_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '')
  where id = p_request_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_req.business_id, auth.uid(), case when p_approve then 'leave.approved' else 'leave.rejected' end,
          'leave_request', p_request_id, jsonb_build_object('status', v_req.status),
          jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end, 'note', p_note));
end;
$$;

create function public.cancel_leave(p_request_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.leave_requests%rowtype;
begin
  select r.* into v_req from public.leave_requests r join public.staff s on s.id = r.staff_id
  where r.id = p_request_id and s.user_id = auth.uid()
  for update of r;
  if v_req.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not (v_req.status = 'pending'
          or (v_req.status = 'approved' and v_req.from_date > public.local_today(v_req.business_id))) then
    raise exception 'LEAVE_NOT_PENDING' using errcode = 'P0001';
  end if;
  update public.leave_requests set status = 'cancelled' where id = p_request_id;
end;
$$;

-- ---------------------------------------------------------------- RLS and grants

alter table public.holidays enable row level security;
alter table public.leave_types enable row level security;
alter table public.leave_requests enable row level security;

-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.holidays, public.leave_types, public.leave_requests from anon, authenticated;
grant select on public.holidays, public.leave_types, public.leave_requests to authenticated;
grant insert (business_id, on_date, name), delete on public.holidays to authenticated;
grant insert (business_id, name, paid, annual_quota) on public.leave_types to authenticated;
grant update (name, paid, annual_quota, active) on public.leave_types to authenticated;

create policy holidays_read on public.holidays for select to authenticated using (public.has_role(business_id));
create policy holidays_insert on public.holidays for insert to authenticated
  with check (public.has_role(business_id, '{owner,manager}'));
create policy holidays_delete on public.holidays for delete to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

create policy leave_types_read on public.leave_types for select to authenticated using (public.has_role(business_id));
create policy leave_types_insert_owner on public.leave_types for insert to authenticated
  with check (public.has_role(business_id, '{owner}'));
create policy leave_types_update_owner on public.leave_types for update to authenticated
  using (public.has_role(business_id, '{owner}')) with check (public.has_role(business_id, '{owner}'));

create policy leave_requests_read on public.leave_requests for select to authenticated
  using (
    public.has_role(business_id, '{owner,manager}')
    or exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
  );

revoke execute on function public.my_staff_id(uuid) from public, anon, authenticated;
revoke execute on function public.can_view_staff(uuid) from public, anon, authenticated;
revoke execute on function public.count_leave_days(uuid, date, date) from public, anon, authenticated;

revoke execute on function public.leave_days(uuid, date, date) from public, anon;
revoke execute on function public.leave_balances(uuid) from public, anon;
revoke execute on function public.request_leave(uuid, uuid, date, date, text) from public, anon;
revoke execute on function public.decide_leave(uuid, boolean, text) from public, anon;
revoke execute on function public.cancel_leave(uuid) from public, anon;
grant execute on function public.leave_days(uuid, date, date) to authenticated;
grant execute on function public.leave_balances(uuid) to authenticated;
grant execute on function public.request_leave(uuid, uuid, date, date, text) to authenticated;
grant execute on function public.decide_leave(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_leave(uuid) to authenticated;
