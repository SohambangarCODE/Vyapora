-- Phase 2b: nightly cleanup. Selfies older than 90 days are deleted (the punches stay), and invite-code
-- attempts older than 30 days are deleted. Design: docs/superpowers/specs/2026-12-24-phase-2b-cleanup-design.md
--
-- Selfie files are deleted by the cleanup-selfies Edge Function through the Storage API, not here: Supabase
-- refuses direct deletes from storage.objects (protect_delete), and deleting that row would leave the file
-- itself in storage, still using quota. This migration only picks which files have expired and, once the
-- function has deleted them, marks their punches.
--
-- The payroll lock (20261223000012_payroll_lock.sql) only fires when punched_at, kind, status or staff_id
-- change, so clearing selfie_path is allowed in finalized months.

alter table public.attendance_events add column selfie_deleted_at timestamptz;

-- When each maintenance job last started (so it can refuse to run twice within a short gap) and last
-- finished without error (so "is the cleanup working?" is one query: see README).
create table public.maintenance_runs (
  job text primary key,
  last_run_at timestamptz not null,
  last_ok_at timestamptz
);
alter table public.maintenance_runs enable row level security;
revoke all on public.maintenance_runs from anon, authenticated;

-- True (and records now()) when the job's last run is older than p_min_gap or it never ran.
create function public.claim_maintenance_run(p_job text, p_min_gap interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_job text;
begin
  insert into public.maintenance_runs as r (job, last_run_at) values (p_job, now())
  on conflict (job) do update set last_run_at = excluded.last_run_at
    where r.last_run_at < now() - p_min_gap
  returning r.job into v_job;
  return v_job is not null;
end;
$$;

-- Called by a job after a run that finished without error.
create function public.finish_maintenance_run(p_job text) returns void
language sql security definer set search_path = '' as $$
  update public.maintenance_runs set last_ok_at = now() where job = p_job
$$;

-- What the nightly cron job runs: calls the cleanup-selfies Edge Function through pg_net. Raises when the
-- Vault secret 'project_url' is missing, so cron.job_run_details shows a failure instead of a silent no-op.
create function public.trigger_selfie_cleanup() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  if v_url is null or btrim(v_url) = '' then
    raise exception 'MISSING_PROJECT_URL' using errcode = 'P0001',
      hint = 'Store it once: select vault.create_secret(''https://<project-ref>.supabase.co'', ''project_url'');';
  end if;
  return net.http_post(
    url := rtrim(btrim(v_url), '/') || '/functions/v1/cleanup-selfies',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  );
end;
$$;

-- Up to p_limit selfie paths to delete, oldest first: photos of punches more than 90 days old, and
-- photo files more than 90 days old that no punch points to (an upload whose punch never arrived).
create function public.expired_selfie_paths(p_limit int default 1000) returns setof text
language sql stable security definer set search_path = '' as $$
  select path from (
    select e.selfie_path as path, e.punched_at as at
    from public.attendance_events e
    where e.selfie_path is not null and e.punched_at < now() - interval '90 days'
    union all
    select o.name, o.created_at
    from storage.objects o
    where o.bucket_id = 'selfies' and o.created_at < now() - interval '90 days'
      and not exists (select 1 from public.attendance_events e where e.selfie_path = o.name)
  ) expired
  order by at, path
  limit greatest(p_limit, 0)
$$;

-- After the files are deleted: the punches keep their row, lose the path and record when.
create function public.mark_selfies_deleted(p_paths text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  update public.attendance_events
  set selfie_path = null, selfie_deleted_at = now()
  where selfie_path = any(p_paths) and punched_at < now() - interval '90 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Wrong-code attempts only matter for the last hour's rate limit; keep 30 days.
create function public.cleanup_invite_attempts() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  delete from public.invite_attempts where attempted_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.claim_maintenance_run(text, interval) from public, anon, authenticated;
revoke execute on function public.expired_selfie_paths(int) from public, anon, authenticated;
revoke execute on function public.mark_selfies_deleted(text[]) from public, anon, authenticated;
revoke execute on function public.cleanup_invite_attempts() from public, anon, authenticated;
revoke execute on function public.finish_maintenance_run(text) from public, anon, authenticated;
revoke execute on function public.trigger_selfie_cleanup() from public, anon, authenticated, service_role;
grant execute on function public.claim_maintenance_run(text, interval) to service_role;
grant execute on function public.expired_selfie_paths(int) to service_role;
grant execute on function public.mark_selfies_deleted(text[]) to service_role;
grant execute on function public.cleanup_invite_attempts() to service_role;
grant execute on function public.finish_maintenance_run(text) to service_role;

-- Nightly at 21:00 UTC (02:30 IST), after the attendance roll-up (19:30 UTC). Only where pg_cron exists
-- (not in local PGlite tests). The selfie job is trigger_selfie_cleanup() above.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('vyapora-invite-attempts-cleanup', '0 21 * * *',
      'select public.cleanup_invite_attempts()');
    perform cron.schedule('vyapora-selfie-cleanup', '0 21 * * *', 'select public.trigger_selfie_cleanup()');
  end if;
end;
$$;
