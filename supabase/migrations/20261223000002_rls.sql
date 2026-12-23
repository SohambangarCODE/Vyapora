-- Row Level Security for the tenancy schema. Spec §7.1, §10.
-- Every table in public has RLS on; writes that span tables go through security-definer RPCs.

-- ---------------------------------------------------------------- helpers
create function public.has_role(
  p_business_id uuid,
  p_roles public.member_role[] default '{owner,manager,staff}'
) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships
    where business_id = p_business_id
      and user_id = auth.uid()
      and status = 'active'
      and role = any (p_roles)
  )
$$;

create function public.module_enabled(p_business_id uuid, p_module text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.business_modules
    where business_id = p_business_id and module_key = p_module and enabled
  )
$$;

-- True when the caller is an active owner/manager of a business where p_profile_id is an active member.
create function public.manages_member(p_profile_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships me
    join public.memberships them on them.business_id = me.business_id
    where me.user_id = auth.uid()
      and me.status = 'active'
      and me.role in ('owner', 'manager')
      and them.user_id = p_profile_id
      and them.status = 'active'
  )
$$;

-- ---------------------------------------------------------------- plan gating for modules
create function public.enforce_module_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_min public.plan_key;
  v_plan public.plan_key;
begin
  if new.enabled then
    select min_plan into v_min from public.modules where key = new.module_key;
    select o.plan into v_plan
    from public.businesses b join public.organizations o on o.id = b.org_id
    where b.id = new.business_id;
    if public.plan_rank(v_min) > public.plan_rank(v_plan) then
      raise exception 'PLAN_LIMIT_MODULE' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger enforce_module_plan
  before insert or update on public.business_modules
  for each row execute function public.enforce_module_plan();

revoke execute on function public.enforce_module_plan() from public, anon, authenticated;

-- ---------------------------------------------------------------- enable RLS
alter table public.plans enable row level security;
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.businesses enable row level security;
alter table public.memberships enable row level security;
alter table public.modules enable row level security;
alter table public.business_type_templates enable row level security;
alter table public.business_modules enable row level security;
alter table public.audit_log enable row level security;

-- ---------------------------------------------------------------- column-level write limits
-- Clients may only update the columns listed; plan, ownership and org links change only via RPCs.
revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant update (full_name, phone, avatar_url, locale) on public.profiles to authenticated;
grant update (name) on public.organizations to authenticated;
grant update (name, address, lat, lng, geofence_radius_m, timezone, currency, gstin, upi_id, settings)
  on public.businesses to authenticated;
grant update (enabled) on public.business_modules to authenticated;

-- ---------------------------------------------------------------- policies
-- catalogs
create policy plans_read on public.plans for select to authenticated using (true);
create policy modules_read on public.modules for select to authenticated using (true);
create policy templates_read on public.business_type_templates for select to authenticated using (true);

-- profiles: yourself, plus members of businesses you own/manage
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.manages_member(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- organizations: owner only
create policy organizations_read_own on public.organizations for select to authenticated
  using (owner_id = (select auth.uid()));
create policy organizations_update_own on public.organizations for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- businesses: any active member reads; owner updates
create policy businesses_read_members on public.businesses for select to authenticated
  using (public.has_role(id));
create policy businesses_update_owner on public.businesses for update to authenticated
  using (public.has_role(id, '{owner}')) with check (public.has_role(id, '{owner}'));

-- memberships: your own rows, or all rows of businesses you own/manage. Writes come via RPCs (Phase 1 invites).
create policy memberships_read on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or public.has_role(business_id, '{owner,manager}'));

-- business_modules: members read; owner toggles
create policy business_modules_read on public.business_modules for select to authenticated
  using (public.has_role(business_id));
create policy business_modules_update_owner on public.business_modules for update to authenticated
  using (public.has_role(business_id, '{owner}')) with check (public.has_role(business_id, '{owner}'));

-- audit_log: owner reads; written only by security-definer functions
create policy audit_log_read_owner on public.audit_log for select to authenticated
  using (public.has_role(business_id, '{owner}'));
