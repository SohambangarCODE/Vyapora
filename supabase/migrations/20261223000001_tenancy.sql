-- Vyapora tenancy schema: plans, profiles, organizations, businesses, memberships, modules.
-- Spec: docs/superpowers/specs/2026-12-23-vyapora-saas-design.md §7, §9.

-- ---------------------------------------------------------------- enums
create type public.business_type as enum ('workshop', 'tuition', 'salon', 'generic');
create type public.member_role as enum ('owner', 'manager', 'staff');
create type public.plan_key as enum ('free', 'pro', 'business');
create type public.member_status as enum ('active', 'invited', 'removed');

-- ---------------------------------------------------------------- helpers
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.plan_rank(p public.plan_key) returns int
language sql immutable set search_path = '' as $$
  select case p when 'free' then 0 when 'pro' then 1 when 'business' then 2 end
$$;

-- ---------------------------------------------------------------- plans
create table public.plans (
  key public.plan_key primary key,
  name text not null,
  max_businesses int not null check (max_businesses > 0),
  max_staff int not null check (max_staff > 0),
  price_inr_monthly int not null check (price_inr_monthly >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.plans (key, name, max_businesses, max_staff, price_inr_monthly) values
  ('free', 'Free', 1, 5, 0),
  ('pro', 'Pro', 1, 25, 299),
  ('business', 'Business', 5, 100, 799);

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  avatar_url text,
  locale text not null default 'en' check (locale in ('en', 'hi', 'mr')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- organizations
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null unique references public.profiles (id) on delete restrict,
  plan public.plan_key not null default 'free' references public.plans (key),
  plan_status text not null default 'active' check (plan_status in ('active', 'trialing', 'past_due', 'expired')),
  trial_ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- businesses
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  type public.business_type not null,
  address text check (address is null or char_length(address) <= 200),
  lat numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng numeric(9, 6) check (lng is null or lng between -180 and 180),
  geofence_radius_m int not null default 150 check (geofence_radius_m between 50 and 1000),
  timezone text not null default 'Asia/Kolkata',
  currency text not null default 'INR',
  gstin text,
  upi_id text,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint businesses_lat_lng_together check ((lat is null) = (lng is null))
);
create index businesses_org_id_idx on public.businesses (org_id);

-- ---------------------------------------------------------------- memberships
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.member_role not null,
  status public.member_status not null default 'active',
  staff_id uuid, -- FK to staff added in Phase 1
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, user_id)
);
create index memberships_user_business_idx on public.memberships (user_id, business_id);

-- ---------------------------------------------------------------- modules
create table public.modules (
  key text primary key,
  min_plan public.plan_key not null references public.plans (key),
  depends_on text[] not null default '{}',
  created_at timestamptz not null default now()
);

insert into public.modules (key, min_plan, depends_on) values
  ('staff', 'free', '{}'),
  ('attendance', 'free', '{staff}'),
  ('leave', 'free', '{attendance}'),
  ('payroll', 'free', '{attendance}'),
  ('inventory', 'free', '{}'),
  ('customers', 'free', '{}'),
  ('invoices', 'pro', '{customers}'),
  ('reports', 'pro', '{}'),
  ('workshop', 'pro', '{customers,inventory}'),
  ('tuition', 'pro', '{}'),
  ('salon', 'pro', '{customers}');

create table public.business_type_templates (
  type public.business_type not null,
  module_key text not null references public.modules (key),
  primary key (type, module_key)
);

insert into public.business_type_templates (type, module_key)
select t.type::public.business_type, m.key
from (values ('generic'), ('workshop'), ('salon')) as t(type)
cross join unnest(array['staff', 'attendance', 'leave', 'payroll', 'inventory', 'customers', 'invoices', 'reports']) as m(key);

insert into public.business_type_templates (type, module_key) values
  ('workshop', 'workshop'),
  ('salon', 'salon');

insert into public.business_type_templates (type, module_key)
select 'tuition', key
from unnest(array['staff', 'attendance', 'leave', 'payroll', 'customers', 'invoices', 'reports', 'tuition']) as key;

create table public.business_modules (
  business_id uuid not null references public.businesses (id) on delete cascade,
  module_key text not null references public.modules (key),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, module_key)
);

-- ---------------------------------------------------------------- audit log
create table public.audit_log (
  id bigint generated always as identity primary key,
  business_id uuid references public.businesses (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_business_idx on public.audit_log (business_id, created_at desc);

-- ---------------------------------------------------------------- updated_at triggers
create trigger set_updated_at before update on public.plans for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.organizations for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.businesses for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.memberships for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.business_modules for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- create_business RPC
create function public.create_business(
  p_name text,
  p_type public.business_type,
  p_address text default null,
  p_lat numeric default null,
  p_lng numeric default null,
  p_geofence_radius_m int default 150
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_org public.organizations%rowtype;
  v_max int;
  v_count int;
  v_business public.businesses%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;

  -- One organization per owner (v1). New organizations start on a 14-day Pro trial.
  insert into public.organizations (name, owner_id, plan, plan_status, trial_ends_at)
  values (btrim(p_name), v_uid, 'pro', 'trialing', now() + interval '14 days')
  on conflict (owner_id) do nothing;

  -- Lock the organization row so concurrent calls cannot both pass the limit check.
  select * into v_org from public.organizations where owner_id = v_uid for update;

  select max_businesses into v_max from public.plans where key = v_org.plan;
  select count(*) into v_count from public.businesses where org_id = v_org.id;
  if v_count >= v_max then
    raise exception 'PLAN_LIMIT_BUSINESSES' using errcode = 'P0001';
  end if;

  insert into public.businesses (org_id, name, type, address, lat, lng, geofence_radius_m)
  values (v_org.id, btrim(p_name), p_type, nullif(btrim(p_address), ''), p_lat, p_lng, p_geofence_radius_m)
  returning * into v_business;

  insert into public.memberships (business_id, user_id, role, status)
  values (v_business.id, v_uid, 'owner', 'active');

  insert into public.business_modules (business_id, module_key, enabled)
  select v_business.id, t.module_key, public.plan_rank(m.min_plan) <= public.plan_rank(v_org.plan)
  from public.business_type_templates t
  join public.modules m on m.key = t.module_key
  where t.type = p_type;

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_business.id, v_uid, 'business.created', 'business', v_business.id, to_jsonb(v_business));

  return v_business.id;
end;
$$;

revoke execute on function public.create_business(text, public.business_type, text, numeric, numeric, int) from public, anon;
grant execute on function public.create_business(text, public.business_type, text, numeric, numeric, int) to authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
