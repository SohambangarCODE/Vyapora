-- Phase 1: clock-in/out punches with server-side flags, and private selfie storage. Spec §8.2, §10.
-- Flags are for review only: a punch is never rejected because of them.

create type public.punch_kind as enum ('in', 'out');
create type public.punch_source as enum ('self', 'manager', 'kiosk');

create table public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  staff_id uuid not null references public.staff (id) on delete cascade,
  kind public.punch_kind not null,
  punched_at timestamptz not null,
  device_time timestamptz,
  server_time timestamptz not null default now(),
  lat numeric(9, 6),
  lng numeric(9, 6),
  accuracy_m numeric(7, 1),
  selfie_path text,
  source public.punch_source not null default 'self',
  client_uuid uuid unique,
  flags text[] not null default '{}',
  status text not null default 'ok' check (status in ('ok', 'flagged', 'approved', 'rejected')),
  note text check (note is null or char_length(note) <= 200),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index attendance_events_staff_time_idx on public.attendance_events (business_id, staff_id, punched_at);
-- Per-person day queries (roll-up, live status, board flags, staff-day screen) filter on staff and time only.
create index attendance_events_staff_punched_idx on public.attendance_events (staff_id, punched_at);

-- Great-circle distance in metres (haversine).
create function public.distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8
language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

create function public.record_punch(
  p_client_uuid uuid,
  p_business_id uuid,
  p_kind public.punch_kind,
  p_device_time timestamptz,
  p_lat numeric,
  p_lng numeric,
  p_accuracy_m numeric,
  p_mocked boolean,
  p_offline boolean,
  p_selfie_path text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.attendance_events%rowtype;
  v_staff_id uuid;
  v_biz public.businesses%rowtype;
  v_device timestamptz := coalesce(p_device_time, now());
  v_flags text[] := '{}';
  v_selfie text;
  v_id uuid;
begin
  -- A retry of a punch that already reached us returns the same row.
  select * into v_existing from public.attendance_events where client_uuid = p_client_uuid;
  if v_existing.id is not null then
    if v_existing.created_by is distinct from v_uid then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    return v_existing.id;
  end if;

  select m.staff_id into v_staff_id
  from public.memberships m join public.staff s on s.id = m.staff_id
  where m.business_id = p_business_id and m.user_id = v_uid and m.status = 'active' and s.active;
  if v_staff_id is null then
    raise exception 'NOT_A_STAFF_MEMBER' using errcode = 'P0001';
  end if;
  if not public.module_enabled(p_business_id, 'attendance') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;

  select * into v_biz from public.businesses where id = p_business_id;
  if v_biz.lat is null then
    v_flags := array_append(v_flags, 'no_shop_location');
  end if;
  if p_lat is null or p_lng is null then
    v_flags := array_append(v_flags, 'no_location');
  elsif v_biz.lat is not null
        and public.distance_m(p_lat, p_lng, v_biz.lat, v_biz.lng) > v_biz.geofence_radius_m then
    v_flags := array_append(v_flags, 'outside_geofence');
  end if;
  if p_accuracy_m > 100 then
    v_flags := array_append(v_flags, 'low_accuracy');
  end if;
  if coalesce(p_mocked, false) then
    v_flags := array_append(v_flags, 'mock_location');
  end if;
  if not coalesce(p_offline, false) and abs(extract(epoch from (v_device - now()))) > 600 then
    v_flags := array_append(v_flags, 'clock_mismatch');
  end if;
  if coalesce(p_offline, false) and now() - v_device > interval '10 minutes' then
    v_flags := array_append(v_flags, 'synced_late');
  end if;
  -- A punch may only carry its own photo: <business>/<staff>/<client uuid>.jpg (the app's upload path).
  v_selfie := case when p_selfie_path = p_business_id::text || '/' || v_staff_id::text || '/' || p_client_uuid::text || '.jpg'
                   then p_selfie_path end;
  if v_selfie is null then
    v_flags := array_append(v_flags, 'no_selfie');
  end if;

  insert into public.attendance_events (
    business_id, staff_id, kind, punched_at, device_time, lat, lng, accuracy_m, selfie_path,
    source, client_uuid, flags, status, created_by)
  values (
    p_business_id, v_staff_id, p_kind,
    case when coalesce(p_offline, false) then least(v_device, now()) else now() end,
    p_device_time, p_lat, p_lng, p_accuracy_m, v_selfie,
    'self', p_client_uuid, v_flags, case when cardinality(v_flags) > 0 then 'flagged' else 'ok' end, v_uid)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- RLS and grants

alter table public.attendance_events enable row level security;
-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.attendance_events from anon, authenticated;
grant select on public.attendance_events to authenticated;
create policy attendance_events_read on public.attendance_events for select to authenticated
  using (
    public.has_role(business_id, '{owner,manager}')
    or exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
  );

revoke execute on function public.record_punch(uuid, uuid, public.punch_kind, timestamptz, numeric, numeric, numeric, boolean, boolean, text) from public, anon;
grant execute on function public.record_punch(uuid, uuid, public.punch_kind, timestamptz, numeric, numeric, numeric, boolean, boolean, text) to authenticated;
grant execute on function public.distance_m(float8, float8, float8, float8) to authenticated;
revoke execute on function public.distance_m(float8, float8, float8, float8) from anon;

-- ---------------------------------------------------------------- selfie storage
-- Private bucket; path {business_id}/{staff_id}/{client_uuid}.jpg. Read through signed URLs.

insert into storage.buckets (id, name, public) values ('selfies', 'selfies', false) on conflict (id) do nothing;

-- Folder checks compare ids as text, so a malformed path never raises.
create function public.is_own_staff_folder(p_business text, p_staff text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m join public.staff s on s.id = m.staff_id
    where m.user_id = auth.uid() and m.status = 'active' and s.active
      and m.business_id::text = p_business and m.staff_id::text = p_staff
  )
$$;

create function public.manages_business_folder(p_business text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = auth.uid() and m.status = 'active' and m.role in ('owner', 'manager')
      and m.business_id::text = p_business
  )
$$;

revoke execute on function public.is_own_staff_folder(text, text) from public, anon;
revoke execute on function public.manages_business_folder(text) from public, anon;
grant execute on function public.is_own_staff_folder(text, text) to authenticated;
grant execute on function public.manages_business_folder(text) to authenticated;

create policy selfies_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'selfies'
    and public.is_own_staff_folder((storage.foldername(name))[1], (storage.foldername(name))[2])
  );

create policy selfies_read on storage.objects for select to authenticated
  using (
    bucket_id = 'selfies'
    and (
      public.is_own_staff_folder((storage.foldername(name))[1], (storage.foldername(name))[2])
      or public.manages_business_folder((storage.foldername(name))[1])
    )
  );
