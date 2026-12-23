-- Make create_business safe to retry: the app sends a request id it generated; if the business
-- from that request already exists (e.g. the first response was lost), its id is returned again.

alter table public.businesses add column creation_request_id uuid unique;

drop function public.create_business(text, public.business_type, text, numeric, numeric, int);

create function public.create_business(
  p_name text,
  p_type public.business_type,
  p_address text default null,
  p_lat numeric default null,
  p_lng numeric default null,
  p_geofence_radius_m int default 150,
  p_request_id uuid default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_org public.organizations%rowtype;
  v_max int;
  v_count int;
  v_existing uuid;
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

  -- A retry of a request that already succeeded returns the same business.
  if p_request_id is not null then
    select id into v_existing from public.businesses
    where creation_request_id = p_request_id and org_id = v_org.id;
    if v_existing is not null then
      return v_existing;
    end if;
  end if;

  select max_businesses into v_max from public.plans where key = v_org.plan;
  select count(*) into v_count from public.businesses where org_id = v_org.id;
  if v_count >= v_max then
    raise exception 'PLAN_LIMIT_BUSINESSES' using errcode = 'P0001';
  end if;

  -- A request id already used by another organization fails on the unique constraint.
  insert into public.businesses (org_id, name, type, address, lat, lng, geofence_radius_m, creation_request_id)
  values (v_org.id, btrim(p_name), p_type, nullif(btrim(p_address), ''), p_lat, p_lng, p_geofence_radius_m, p_request_id)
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

revoke execute on function public.create_business(text, public.business_type, text, numeric, numeric, int, uuid) from public, anon;
grant execute on function public.create_business(text, public.business_type, text, numeric, numeric, int, uuid) to authenticated;
