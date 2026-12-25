-- Phase 4a (1/3): vehicles and job cards with a fixed check-in record, mechanics and status.
-- Spec: docs/superpowers/specs/2026-12-25-phase-4a-workshop-design.md (parent spec §8.7).

-- ---------------------------------------------------------------- vehicles

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  customer_id uuid not null references public.customers (id),
  -- Upper-case letters and digits only (spaces, dashes and dots removed), so "MH 12-AB 1234" finds MH12AB1234.
  reg_no text not null check (reg_no ~ '^[A-Z0-9]{4,12}$'),
  make text check (make is null or char_length(make) <= 40),
  model text check (model is null or char_length(model) <= 40),
  fuel text check (fuel is null or fuel in ('petrol', 'diesel', 'cng', 'electric', 'other')),
  year int,
  last_km int check (last_km is null or last_km between 0 and 9999999),
  next_service_on date,
  next_service_km int check (next_service_km is null or next_service_km between 0 and 9999999),
  reminded_on date,
  note text check (note is null or char_length(note) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index vehicles_reg_key on public.vehicles (business_id, reg_no) where active;
create index vehicles_customer_idx on public.vehicles (customer_id);
create index vehicles_service_idx on public.vehicles (business_id, next_service_on) where active;
create trigger set_updated_at before update on public.vehicles for each row execute function public.set_updated_at();

-- "mh 12-ab 1234" → 'MH12AB1234', or REG_NO_INVALID. Mirrors normalizeRegNo in packages/shared.
create function public.ws_reg_no(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := upper(regexp_replace(coalesce(p, ''), '[[:space:].-]', '', 'g'));
begin
  if v !~ '^[A-Z0-9]{4,12}$' then
    raise exception 'REG_NO_INVALID' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create function public.save_vehicle(
  p_business_id uuid, p_vehicle_id uuid, p_customer_id uuid, p_reg_no text, p_make text, p_model text,
  p_fuel text, p_year int, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.vehicles%rowtype;
  v_cust public.customers%rowtype;
  v_reg text;
  v_fuel text := nullif(btrim(coalesce(p_fuel, '')), '');
  v_id uuid;
begin
  if p_vehicle_id is not null then
    select * into v_old from public.vehicles where id = p_vehicle_id for update;
    if v_old.id is null or v_old.business_id is distinct from p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end if;
  perform public.assert_access(p_business_id, '{owner,manager}', 'workshop');
  select * into v_cust from public.customers where id = p_customer_id;
  if v_cust.id is null or v_cust.business_id <> p_business_id then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not v_cust.active and (v_old.id is null or v_old.customer_id <> p_customer_id) then
    raise exception 'CUSTOMER_ARCHIVED' using errcode = 'P0001';
  end if;
  v_reg := public.ws_reg_no(p_reg_no);
  if v_fuel is not null and v_fuel not in ('petrol', 'diesel', 'cng', 'electric', 'other') then
    raise exception 'INVALID_FUEL' using errcode = 'P0001';
  end if;
  if p_year is not null and p_year not between 1950 and extract(year from now())::int + 1 then
    raise exception 'INVALID_YEAR' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.vehicles where business_id = p_business_id and active and reg_no = v_reg
             and id is distinct from p_vehicle_id) then
    raise exception 'REG_NO_TAKEN' using errcode = 'P0001';
  end if;

  if v_old.id is null then
    insert into public.vehicles (business_id, customer_id, reg_no, make, model, fuel, year, note)
    values (p_business_id, p_customer_id, v_reg, public.bill_text(p_make, 40), public.bill_text(p_model, 40), v_fuel,
            p_year, public.bill_text(p_note, 200))
    returning id into v_id;
  else
    update public.vehicles
    set customer_id = p_customer_id, reg_no = v_reg, make = public.bill_text(p_make, 40),
        model = public.bill_text(p_model, 40), fuel = v_fuel, year = p_year, note = public.bill_text(p_note, 200)
    where id = v_old.id;
    v_id := v_old.id;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'vehicle.saved', 'vehicle', v_id,
          case when v_old.id is null then null else to_jsonb(v_old) end,
          jsonb_build_object('reg_no', v_reg, 'customer_id', p_customer_id));
  return v_id;
end;
$$;

create function public.set_vehicle_active(p_vehicle_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.vehicles%rowtype;
begin
  select * into v from public.vehicles where id = p_vehicle_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'workshop');
  if p_active and not v.active and exists (
    select 1 from public.vehicles where business_id = v.business_id and active and reg_no = v.reg_no) then
    raise exception 'REG_NO_TAKEN' using errcode = 'P0001';
  end if;
  update public.vehicles set active = coalesce(p_active, true) where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id)
  values (v.business_id, auth.uid(), case when p_active then 'vehicle.restored' else 'vehicle.archived' end,
          'vehicle', v.id);
end;
$$;

-- ---------------------------------------------------------------- job cards

create table public.job_card_counters (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  next_no int not null default 1 check (next_no between 1 and 1000000000)
);

create table public.job_cards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  number text not null,
  seq int not null,
  vehicle_id uuid not null references public.vehicles (id),
  customer_id uuid not null references public.customers (id),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'ready', 'delivered', 'cancelled')),
  -- The check-in record: written once at creation and never changed, so it holds up in a dispute.
  odometer_km int not null check (odometer_km between 0 and 9999999),
  fuel_level int not null check (fuel_level in (0, 25, 50, 75, 100)),
  complaint text not null check (char_length(complaint) between 1 and 500),
  condition_note text check (condition_note is null or char_length(condition_note) <= 500),
  belongings text check (belongings is null or char_length(belongings) <= 200),
  promised_at timestamptz,
  note text check (note is null or char_length(note) <= 500),
  prices_include_gst boolean not null default true,
  rework_of uuid references public.job_cards (id),
  parts_returned boolean not null default false,
  invoice_id uuid unique references public.invoices (id),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  ready_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200)
);
create unique index job_cards_number_key on public.job_cards (business_id, number);
create index job_cards_board_idx on public.job_cards (business_id, status, created_at desc);
create index job_cards_vehicle_idx on public.job_cards (vehicle_id, created_at desc);
create trigger set_updated_at before update on public.job_cards for each row execute function public.set_updated_at();

create table public.job_card_staff (
  job_card_id uuid not null references public.job_cards (id) on delete cascade,
  staff_id uuid not null references public.staff (id),
  business_id uuid not null references public.businesses (id) on delete cascade,
  primary key (job_card_id, staff_id)
);
create index job_card_staff_staff_idx on public.job_card_staff (staff_id);

-- Replaces a job's mechanics: 0–5 distinct active staff of its business.
create function public.ws_set_mechanics(p_job public.job_cards, p_staff_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[] := coalesce((select array_agg(distinct s) from unnest(coalesce(p_staff_ids, '{}')) s where s is not null), '{}');
begin
  if cardinality(v_ids) > 5 then
    raise exception 'TOO_MANY_MECHANICS' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v_ids) s where not exists (
      select 1 from public.staff st where st.id = s and st.business_id = p_job.business_id and st.active)) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  delete from public.job_card_staff where job_card_id = p_job.id;
  insert into public.job_card_staff (job_card_id, staff_id, business_id)
  select p_job.id, s, p_job.business_id from unnest(v_ids) s;
end;
$$;

create function public.create_job_card(
  p_business_id uuid, p_vehicle_id uuid, p_odometer_km int, p_fuel_level int, p_complaint text,
  p_condition_note text, p_belongings text, p_promised_at timestamptz, p_mechanic_ids uuid[], p_rework_of uuid,
  p_prices_include_gst boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_veh public.vehicles%rowtype;
  v_rework public.job_cards%rowtype;
  v_complaint text := btrim(coalesce(p_complaint, ''));
  v_seq int;
  v_job public.job_cards%rowtype;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'workshop');
  select * into v_veh from public.vehicles where id = p_vehicle_id for update;
  if v_veh.id is null or v_veh.business_id <> p_business_id then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not v_veh.active then
    raise exception 'VEHICLE_ARCHIVED' using errcode = 'P0001';
  end if;
  if p_odometer_km is null or p_odometer_km not between 0 and 9999999 then
    raise exception 'INVALID_KM' using errcode = 'P0001';
  end if;
  if p_fuel_level is null or p_fuel_level not in (0, 25, 50, 75, 100) then
    raise exception 'INVALID_FUEL_LEVEL' using errcode = 'P0001';
  end if;
  if v_complaint = '' then
    raise exception 'COMPLAINT_REQUIRED' using errcode = 'P0001';
  end if;
  if char_length(v_complaint) > 500 then
    raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
  end if;
  if p_rework_of is not null then
    select * into v_rework from public.job_cards where id = p_rework_of;
    if v_rework.id is null or v_rework.vehicle_id <> v_veh.id or v_rework.status <> 'delivered'
       or v_rework.delivered_at < now() - interval '365 days' then
      raise exception 'INVALID_REWORK' using errcode = 'P0001';
    end if;
  end if;

  insert into public.job_card_counters (business_id) values (p_business_id) on conflict do nothing;
  select next_no into v_seq from public.job_card_counters where business_id = p_business_id for update;
  update public.job_card_counters set next_no = v_seq + 1 where business_id = p_business_id;

  insert into public.job_cards (
    business_id, number, seq, vehicle_id, customer_id, odometer_km, fuel_level, complaint, condition_note,
    belongings, promised_at, prices_include_gst, rework_of, created_by)
  values (
    p_business_id, 'JC-' || case when v_seq < 1000 then lpad(v_seq::text, 4, '0') else v_seq::text end, v_seq,
    v_veh.id, v_veh.customer_id, p_odometer_km, p_fuel_level, v_complaint, public.bill_text(p_condition_note, 500),
    public.bill_text(p_belongings, 200), p_promised_at, coalesce(p_prices_include_gst, true), p_rework_of, auth.uid())
  returning * into v_job;
  perform public.ws_set_mechanics(v_job, p_mechanic_ids);
  update public.vehicles set last_km = greatest(coalesce(last_km, 0), p_odometer_km) where id = v_veh.id;

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'job.created', 'job_card', v_job.id,
          jsonb_build_object('number', v_job.number, 'vehicle_id', v_veh.id, 'odometer_km', p_odometer_km,
                             'fuel_level', p_fuel_level, 'complaint', v_complaint, 'mechanics', p_mechanic_ids));
  return v_job.id;
end;
$$;

-- The job a change is for, locked; refuses other businesses, non-managers and closed jobs.
create function public.ws_job_for_change(p_job_id uuid) returns public.job_cards
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
begin
  select * into v from public.job_cards where id = p_job_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'workshop');
  if v.status in ('delivered', 'cancelled') then
    raise exception 'JOB_CLOSED' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create function public.update_job_card(
  p_job_id uuid, p_promised_at timestamptz, p_mechanic_ids uuid[], p_note text, p_prices_include_gst boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
begin
  v := public.ws_job_for_change(p_job_id);
  update public.job_cards
  set promised_at = p_promised_at, note = public.bill_text(p_note, 500),
      prices_include_gst = coalesce(p_prices_include_gst, true)
  where id = v.id;
  perform public.ws_set_mechanics(v, p_mechanic_ids);
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'job.updated', 'job_card', v.id,
          jsonb_build_object('promised_at', v.promised_at, 'note', v.note),
          jsonb_build_object('promised_at', p_promised_at, 'note', p_note, 'mechanics', p_mechanic_ids));
end;
$$;

-- Owner/manager, or a mechanic assigned to the job, moves it among open / in progress / ready.
create function public.set_job_status(p_job_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
begin
  select * into v from public.job_cards where id = p_job_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not public.has_role(v.business_id, '{owner,manager}') and not exists (
    select 1 from public.job_card_staff js join public.memberships m on m.staff_id = js.staff_id
    where js.job_card_id = v.id and m.business_id = v.business_id and m.user_id = auth.uid() and m.status = 'active') then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not public.module_enabled(v.business_id, 'workshop') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
  if v.status in ('delivered', 'cancelled') then
    raise exception 'JOB_CLOSED' using errcode = 'P0001';
  end if;
  if coalesce(p_status, '') not in ('open', 'in_progress', 'ready') then
    raise exception 'INVALID_STATUS' using errcode = 'P0001';
  end if;
  if p_status = v.status then
    return;
  end if;
  update public.job_cards
  set status = p_status,
      started_at = case when p_status = 'in_progress' then coalesce(started_at, now()) else started_at end,
      ready_at = case when p_status = 'ready' then now() else ready_at end
  where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'job.status', 'job_card', v.id,
          jsonb_build_object('status', v.status), jsonb_build_object('status', p_status));
end;
$$;

create function public.cancel_job_card(p_job_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
  v_reason text;
begin
  v := public.ws_job_for_change(p_job_id);
  v_reason := public.require_note(p_reason);
  if char_length(v_reason) > 200 then
    raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
  end if;
  update public.job_cards set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'job.cancelled', 'job_card', v.id,
          jsonb_build_object('status', v.status), jsonb_build_object('reason', v_reason));
end;
$$;

-- ---------------------------------------------------------------- board

-- One row per job with what the board shows. needs_ok and estimate_total arrive with the lines (migration 22).
create view public.job_board with (security_invoker = true) as
select j.*, v.reg_no, v.make, v.model, c.name as customer_name, c.phone as customer_phone,
       coalesce((select array_agg(s.name order by s.name) from public.job_card_staff js
                 join public.staff s on s.id = js.staff_id where js.job_card_id = j.id), '{}') as mechanic_names,
       coalesce((select array_agg(js.staff_id) from public.job_card_staff js where js.job_card_id = j.id), '{}')
         as mechanic_ids,
       0 as needs_ok,
       0::numeric(14, 2) as estimate_total,
       (select r.number from public.job_cards r where r.id = j.rework_of) as rework_number
from public.job_cards j
join public.vehicles v on v.id = j.vehicle_id
join public.customers c on c.id = j.customer_id;

-- ---------------------------------------------------------------- access

alter table public.vehicles enable row level security;
alter table public.job_card_counters enable row level security;
alter table public.job_cards enable row level security;
alter table public.job_card_staff enable row level security;
create policy vehicles_read on public.vehicles for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy job_cards_read on public.job_cards for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy job_card_staff_read on public.job_card_staff for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

revoke all on public.vehicles, public.job_card_counters, public.job_cards, public.job_card_staff, public.job_board
  from anon, authenticated;
grant select on public.vehicles, public.job_cards, public.job_card_staff, public.job_board to authenticated;

revoke execute on function public.ws_reg_no(text) from public, anon, authenticated;
revoke execute on function public.ws_set_mechanics(public.job_cards, uuid[]) from public, anon, authenticated;
revoke execute on function public.ws_job_for_change(uuid) from public, anon, authenticated;
revoke execute on function public.save_vehicle(uuid, uuid, uuid, text, text, text, text, int, text) from public, anon;
revoke execute on function public.set_vehicle_active(uuid, boolean) from public, anon;
revoke execute on function public.create_job_card(uuid, uuid, int, int, text, text, text, timestamptz, uuid[], uuid, boolean) from public, anon;
revoke execute on function public.update_job_card(uuid, timestamptz, uuid[], text, boolean) from public, anon;
revoke execute on function public.set_job_status(uuid, text) from public, anon;
revoke execute on function public.cancel_job_card(uuid, text) from public, anon;
grant execute on function public.save_vehicle(uuid, uuid, uuid, text, text, text, text, int, text) to authenticated;
grant execute on function public.set_vehicle_active(uuid, boolean) to authenticated;
grant execute on function public.create_job_card(uuid, uuid, int, int, text, text, text, timestamptz, uuid[], uuid, boolean) to authenticated;
grant execute on function public.update_job_card(uuid, timestamptz, uuid[], text, boolean) to authenticated;
grant execute on function public.set_job_status(uuid, text) to authenticated;
grant execute on function public.cancel_job_card(uuid, text) to authenticated;
