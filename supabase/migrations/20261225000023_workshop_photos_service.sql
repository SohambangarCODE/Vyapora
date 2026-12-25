-- Phase 4a (3/3): the mechanic's own job list, job photos (kept 90 days after the job closes) and
-- service-due reminders. Spec: docs/superpowers/specs/2026-12-25-phase-4a-workshop-design.md.

-- ---------------------------------------------------------------- helpers

-- True when the caller is an owner/manager of the job's business, or an active staff member assigned to it.
create function public.ws_can_see_job(p_job_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.job_cards j
    where j.id = p_job_id
      and (public.has_role(j.business_id, '{owner,manager}') or exists (
        select 1 from public.job_card_staff js
        join public.memberships m on m.staff_id = js.staff_id and m.business_id = j.business_id
        where js.job_card_id = j.id and m.user_id = auth.uid() and m.status = 'active'))
  )
$$;

-- ---------------------------------------------------------------- photos

create table public.job_photos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_card_id uuid not null references public.job_cards (id) on delete cascade,
  path text not null unique,
  stage text not null check (stage in ('check_in', 'work')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index job_photos_job_idx on public.job_photos (job_card_id, created_at);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-photos', 'job-photos', false, 1048576, '{image/jpeg}')
on conflict (id) do nothing;

-- Storage folder rule: files live at {business}/{job}/{name}.jpg; allowed when the job is of that business and
-- the caller may see it.
create function public.job_photo_folder(p_business text, p_job text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.job_cards j
    where j.id::text = p_job and j.business_id::text = p_business and public.ws_can_see_job(j.id)
  )
$$;

create policy job_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'job-photos'
              and public.job_photo_folder((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy job_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'job-photos'
         and public.job_photo_folder((storage.foldername(name))[1], (storage.foldername(name))[2]));

create function public.add_job_photo(p_job_id uuid, p_path text, p_stage text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
  v_id uuid;
begin
  select * into v from public.job_cards where id = p_job_id for update;
  if v.id is null or not public.ws_can_see_job(v.id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not public.module_enabled(v.business_id, 'workshop') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
  if v.status in ('delivered', 'cancelled') then
    raise exception 'JOB_CLOSED' using errcode = 'P0001';
  end if;
  if p_path is null or p_path !~ ('^' || v.business_id::text || '/' || v.id::text || '/[A-Za-z0-9_-]{1,64}\.jpg$') then
    raise exception 'INVALID_PHOTO_PATH' using errcode = 'P0001';
  end if;
  if coalesce(p_stage, '') not in ('check_in', 'work') then
    raise exception 'INVALID_PHOTO_STAGE' using errcode = 'P0001';
  end if;
  if (select count(*) from public.job_photos where job_card_id = v.id) >= 10 then
    raise exception 'TOO_MANY_PHOTOS' using errcode = 'P0001';
  end if;
  insert into public.job_photos (business_id, job_card_id, path, stage, created_by)
  values (v.business_id, v.id, p_path, p_stage, auth.uid())
  returning id into v_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v.business_id, auth.uid(), 'job.photo_added', 'job_card', v.id,
          jsonb_build_object('photo_id', v_id, 'stage', p_stage));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- the mechanic's view

-- Open jobs assigned to the calling staff member: what to work on, never prices or totals.
create function public.my_jobs(p_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff uuid := public.my_staff_id(p_business_id);
begin
  if not public.module_enabled(p_business_id, 'workshop') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', j.id, 'number', j.number, 'status', j.status, 'reg_no', v.reg_no, 'make', v.make, 'model', v.model,
      'complaint', j.complaint, 'condition_note', j.condition_note, 'belongings', j.belongings,
      'odometer_km', j.odometer_km, 'fuel_level', j.fuel_level, 'promised_at', j.promised_at, 'note', j.note,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('description', l.description, 'qty', l.qty,
                                                             'unit', l.unit, 'kind', l.kind) order by l.position)
                         from public.job_card_lines l where l.job_card_id = j.id), '[]'::jsonb),
      'photos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'path', p.path, 'stage', p.stage)
                                           order by p.created_at)
                          from public.job_photos p where p.job_card_id = j.id and p.deleted_at is null), '[]'::jsonb))
      order by j.promised_at nulls last, j.created_at)
    from public.job_cards j
    join public.job_card_staff js on js.job_card_id = j.id and js.staff_id = v_staff
    join public.vehicles v on v.id = j.vehicle_id
    where j.business_id = p_business_id and j.status in ('open', 'in_progress', 'ready')
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------- service due

-- Cars whose next service falls within the next 7 days or up to 60 days ago, not reminded in the last 7 days.
create function public.service_due(p_business_id uuid)
returns table (
  id uuid, reg_no text, make text, model text, customer_id uuid, customer_name text, customer_phone text,
  next_service_on date, next_service_km int, last_km int, reminded_on date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'workshop');
  v_today := public.local_today(p_business_id);
  return query
  select v.id, v.reg_no, v.make, v.model, c.id, c.name, c.phone, v.next_service_on, v.next_service_km, v.last_km,
         v.reminded_on
  from public.vehicles v join public.customers c on c.id = v.customer_id
  where v.business_id = p_business_id and v.active
    and v.next_service_on between v_today - 60 and v_today + 7
    and (v.reminded_on is null or v.reminded_on < v_today - 7)
  order by v.next_service_on, v.reg_no;
end;
$$;

create function public.mark_vehicle_reminded(p_vehicle_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.vehicles%rowtype;
begin
  select * into v from public.vehicles where id = p_vehicle_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'workshop');
  update public.vehicles set reminded_on = public.local_today(v.business_id) where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id)
  values (v.business_id, auth.uid(), 'vehicle.reminded', 'vehicle', v.id);
end;
$$;

-- ---------------------------------------------------------------- photo expiry (nightly cleanup)

-- Photos of jobs closed more than 90 days ago, and files in the bucket with no photo row older than 90 days.
create function public.expired_job_photo_paths(p_limit int default 1000) returns setof text
language sql stable security definer set search_path = '' as $$
  select path from (
    select p.path, coalesce(j.delivered_at, j.cancelled_at) as at
    from public.job_photos p join public.job_cards j on j.id = p.job_card_id
    where p.deleted_at is null and j.status in ('delivered', 'cancelled')
      and coalesce(j.delivered_at, j.cancelled_at) < now() - interval '90 days'
    union all
    select o.name, o.created_at
    from storage.objects o
    where o.bucket_id = 'job-photos' and o.created_at < now() - interval '90 days'
      and not exists (select 1 from public.job_photos p where p.path = o.name)
  ) expired
  order by at, path
  limit greatest(p_limit, 0)
$$;

create function public.mark_job_photos_deleted(p_paths text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  update public.job_photos set deleted_at = now() where path = any(p_paths) and deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.job_photos enable row level security;
create policy job_photos_read on public.job_photos for select to authenticated
  using (public.ws_can_see_job(job_card_id));
revoke all on public.job_photos from anon, authenticated;
grant select on public.job_photos to authenticated;

revoke execute on function public.ws_can_see_job(uuid) from public, anon;
revoke execute on function public.job_photo_folder(text, text) from public, anon;
revoke execute on function public.add_job_photo(uuid, text, text) from public, anon;
revoke execute on function public.my_jobs(uuid) from public, anon;
revoke execute on function public.service_due(uuid) from public, anon;
revoke execute on function public.mark_vehicle_reminded(uuid) from public, anon;
revoke execute on function public.expired_job_photo_paths(int) from public, anon, authenticated;
revoke execute on function public.mark_job_photos_deleted(text[]) from public, anon, authenticated;
-- ws_can_see_job and job_photo_folder are used by policies, so signed-in users must be able to run them.
grant execute on function public.ws_can_see_job(uuid) to authenticated;
grant execute on function public.job_photo_folder(text, text) to authenticated;
grant execute on function public.add_job_photo(uuid, text, text) to authenticated;
grant execute on function public.my_jobs(uuid) to authenticated;
grant execute on function public.service_due(uuid) to authenticated;
grant execute on function public.mark_vehicle_reminded(uuid) to authenticated;
grant execute on function public.expired_job_photo_paths(int) to service_role;
grant execute on function public.mark_job_photos_deleted(text[]) to service_role;
