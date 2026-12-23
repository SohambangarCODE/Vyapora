-- Phase 1: daily attendance roll-up, live board, worker history and punch review. Spec §8.2, §8.3, §9.
-- All day maths lives here so the board, the nightly roll-up and the worker's history agree.
-- Days are local to the business's timezone.

create type public.day_status as enum ('present', 'half_day', 'absent', 'leave', 'holiday', 'weekly_off');

create table public.attendance_days (
  staff_id uuid not null references public.staff (id) on delete cascade,
  on_date date not null,
  business_id uuid not null references public.businesses (id) on delete cascade,
  status public.day_status not null,
  first_in timestamptz,
  last_out timestamptz,
  worked_minutes int not null default 0,
  late_minutes int not null default 0,
  ot_minutes int not null default 0,
  flags text[] not null default '{}',
  computed_at timestamptz not null default now(),
  override_status public.day_status,
  override_note text check (override_note is null or char_length(override_note) <= 200),
  overridden_by uuid references public.profiles (id) on delete set null,
  overridden_at timestamptz,
  primary key (staff_id, on_date)
);
create index attendance_days_business_date_idx on public.attendance_days (business_id, on_date);

-- ---------------------------------------------------------------- computing one day

create function public.compute_attendance_day(p_staff_id uuid, p_date date, p_now timestamptz default now())
returns public.attendance_days
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_shift public.shifts%rowtype;
  v_tz text;
  v_today date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_shift_start timestamptz;
  v_shift_end timestamptz;
  v_required int;
  v_ev record;
  v_open timestamptz;
  v_worked numeric := 0;
  v_any boolean := false;
  v_flagged boolean := false;
  v_on_leave boolean;
  v_holiday boolean;
  v_weekly_off boolean;
  v_off_day boolean;
  r public.attendance_days;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  select * into v_shift from public.shifts where id = public.resolve_shift(v_staff.business_id, v_staff.shift_id);
  select timezone into v_tz from public.businesses where id = v_staff.business_id;
  v_today := (p_now at time zone v_tz)::date;
  v_day_start := p_date::timestamp at time zone v_tz;
  v_day_end := (p_date + 1)::timestamp at time zone v_tz;
  v_shift_start := (p_date + v_shift.start_time) at time zone v_tz;
  v_shift_end := (p_date + v_shift.end_time) at time zone v_tz;
  v_required := extract(epoch from (v_shift.end_time - v_shift.start_time))::int / 60 - v_shift.break_minutes;

  r.staff_id := p_staff_id;
  r.on_date := p_date;
  r.business_id := v_staff.business_id;
  r.flags := '{}';
  r.computed_at := now();

  -- Pair punches: an in opens a pair (a second in is ignored); an out closes the open pair.
  for v_ev in
    select kind, punched_at, status from public.attendance_events
    where staff_id = p_staff_id and status <> 'rejected'
      and punched_at >= v_day_start and punched_at < v_day_end
    order by punched_at
  loop
    v_any := true;
    if v_ev.status = 'flagged' then
      v_flagged := true;
    end if;
    if v_ev.kind = 'in' then
      if v_open is null then
        v_open := v_ev.punched_at;
        r.first_in := coalesce(r.first_in, v_ev.punched_at);
      end if;
    elsif v_open is null then
      if not ('unmatched_out' = any (r.flags)) then
        r.flags := array_append(r.flags, 'unmatched_out');
      end if;
    else
      v_worked := v_worked + extract(epoch from (v_ev.punched_at - v_open));
      v_open := null;
      r.last_out := v_ev.punched_at;
    end if;
  end loop;

  if v_open is not null then
    if p_date < v_today then
      v_worked := v_worked + greatest(0, extract(epoch from (v_shift_end - v_open)));
      r.flags := array_append(r.flags, 'missing_out');
    elsif p_date = v_today then
      v_worked := v_worked + greatest(0, extract(epoch from (p_now - v_open)));
    end if;
  end if;
  r.worked_minutes := floor(v_worked / 60)::int;

  v_on_leave := exists (select 1 from public.leave_requests
                        where staff_id = p_staff_id and status = 'approved' and p_date between from_date and to_date);
  v_holiday := exists (select 1 from public.holidays where business_id = v_staff.business_id and on_date = p_date);
  v_weekly_off := extract(dow from p_date)::smallint = any (v_shift.weekly_off);
  v_off_day := v_holiday or v_weekly_off;

  if not v_any then
    r.status := case when v_on_leave then 'leave' when v_holiday then 'holiday' when v_weekly_off then 'weekly_off' else 'absent' end;
  elsif r.worked_minutes >= v_shift.min_full_day_minutes then
    r.status := 'present';
  elsif r.worked_minutes >= v_shift.min_half_day_minutes then
    r.status := 'half_day';
  elsif v_off_day then
    r.status := case when v_holiday then 'holiday' else 'weekly_off' end;
  else
    r.status := 'absent';
    r.flags := array_append(r.flags, 'short_hours');
  end if;
  if v_any and v_on_leave then
    r.flags := array_append(r.flags, 'worked_on_leave');
  end if;

  r.late_minutes := case
    when not v_off_day and not v_on_leave and r.first_in > v_shift_start + make_interval(mins => v_shift.grace_minutes)
      then floor(extract(epoch from (r.first_in - v_shift_start)) / 60)::int
    else 0 end;
  r.ot_minutes := case when v_off_day then r.worked_minutes else greatest(0, r.worked_minutes - v_required) end;
  if v_flagged then
    r.flags := array_append(r.flags, 'has_flagged_punches');
  end if;
  return r;
end;
$$;

-- Upserts the computed columns of a stored day; an override is kept.
create function public.refresh_attendance_day(p_staff_id uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.attendance_days := public.compute_attendance_day(p_staff_id, p_date);
begin
  insert into public.attendance_days (staff_id, on_date, business_id, status, first_in, last_out,
                                      worked_minutes, late_minutes, ot_minutes, flags, computed_at)
  values (r.staff_id, r.on_date, r.business_id, r.status, r.first_in, r.last_out,
          r.worked_minutes, r.late_minutes, r.ot_minutes, r.flags, now())
  on conflict (staff_id, on_date) do update set
    status = excluded.status, first_in = excluded.first_in, last_out = excluded.last_out,
    worked_minutes = excluded.worked_minutes, late_minutes = excluded.late_minutes,
    ot_minutes = excluded.ot_minutes, flags = excluded.flags, computed_at = excluded.computed_at;
end;
$$;

-- The day as people should see it: the stored row for finished days, a fresh computation for today
-- (or a missing stored row), with any override carried over.
create function public.effective_day(p_staff_id uuid, p_date date, p_now timestamptz default now())
returns public.attendance_days
language plpgsql stable security definer set search_path = '' as $$
declare
  v_stored public.attendance_days;
  r public.attendance_days;
  v_today date;
begin
  select * into v_stored from public.attendance_days where staff_id = p_staff_id and on_date = p_date;
  select (p_now at time zone b.timezone)::date into v_today
  from public.staff s join public.businesses b on b.id = s.business_id where s.id = p_staff_id;
  if v_stored.staff_id is not null and p_date < v_today then
    return v_stored;
  end if;
  r := public.compute_attendance_day(p_staff_id, p_date, p_now);
  r.override_status := v_stored.override_status;
  r.override_note := v_stored.override_note;
  r.overridden_by := v_stored.overridden_by;
  r.overridden_at := v_stored.overridden_at;
  return r;
end;
$$;

-- Status text for display: the override, else the computed status; today, anyone with punches is
-- 'in' or 'out' (the day isn't over); today, no punches yet before shift start + grace is 'not_in_yet'.
create function public.display_status(d public.attendance_days, p_now timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_shift public.shifts%rowtype;
  v_tz text;
  v_last public.punch_kind;
begin
  if d.override_status is not null then
    return d.override_status::text;
  end if;
  select b.timezone into v_tz from public.businesses b where b.id = d.business_id;
  if d.on_date <> (p_now at time zone v_tz)::date then
    return d.status::text;
  end if;
  select kind into v_last from public.attendance_events
  where staff_id = d.staff_id and status <> 'rejected'
    and punched_at >= d.on_date::timestamp at time zone v_tz and punched_at <= p_now
  order by punched_at desc limit 1;
  if v_last is not null then
    return v_last::text;
  end if;
  if d.status = 'absent' then
    select sh.* into v_shift from public.staff s
    join public.shifts sh on sh.id = public.resolve_shift(s.business_id, s.shift_id)
    where s.id = d.staff_id;
    if p_now < ((d.on_date + v_shift.start_time) at time zone v_tz) + make_interval(mins => v_shift.grace_minutes) then
      return 'not_in_yet';
    end if;
  end if;
  return d.status::text;
end;
$$;

-- ---------------------------------------------------------------- roll-up

create function public.rollup_business(p_business_id uuid, p_date date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_staff_id uuid;
  v_count int := 0;
begin
  for v_staff_id in
    select id from public.staff
    where business_id = p_business_id and join_date <= p_date and (left_on is null or left_on >= p_date)
      and (active or left_on is not null)
  loop
    perform public.refresh_attendance_day(v_staff_id, p_date);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function public.rollup_attendance(p_business_id uuid, p_date date) returns int
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'attendance');
  return public.rollup_business(p_business_id, p_date);
end;
$$;

-- Nightly job: each business's local yesterday.
create function public.rollup_all_yesterday() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_biz uuid;
  v_total int := 0;
begin
  for v_biz in select business_id from public.business_modules where module_key = 'attendance' and enabled loop
    v_total := v_total + public.rollup_business(v_biz, public.local_today(v_biz) - 1);
  end loop;
  return v_total;
end;
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('vyapora-attendance-rollup', '30 19 * * *', 'select public.rollup_all_yesterday()');
  end if;
end;
$$;

-- ---------------------------------------------------------------- board and history

create function public.attendance_board(p_business_id uuid, p_date date, p_now timestamptz default now())
returns table (staff_id uuid, name text, designation text, status text, first_in timestamptz, last_out timestamptz,
               worked_minutes int, late_minutes int, flagged_count int, overridden boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'attendance');
  select timezone into v_tz from public.businesses where id = p_business_id;
  return query
  select s.id, s.name, s.designation, public.display_status(d, p_now), d.first_in, d.last_out,
         d.worked_minutes, d.late_minutes,
         (select count(*)::int from public.attendance_events e
          where e.staff_id = s.id and e.status = 'flagged'
            and e.punched_at >= p_date::timestamp at time zone v_tz
            and e.punched_at < (p_date + 1)::timestamp at time zone v_tz),
         d.override_status is not null
  from public.staff s
  cross join lateral public.effective_day(s.id, p_date, p_now) d
  where s.business_id = p_business_id and s.join_date <= p_date
    and (s.left_on is null or s.left_on >= p_date) and (s.active or s.left_on is not null)
  order by s.name;
end;
$$;

create function public.my_attendance(p_business_id uuid, p_month date)
returns table (on_date date, status text, first_in timestamptz, last_out timestamptz,
               worked_minutes int, late_minutes int, flags text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_from date;
  v_to date;
begin
  select * into v_staff from public.staff where id = public.my_staff_id(p_business_id);
  v_from := greatest(date_trunc('month', p_month)::date, v_staff.join_date);
  v_to := least((date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date, public.local_today(p_business_id));
  return query
  select d.on_date, public.display_status(d, now()), d.first_in, d.last_out, d.worked_minutes, d.late_minutes, d.flags
  from generate_series(v_from, v_to, interval '1 day') as g(day)
  cross join lateral public.effective_day(v_staff.id, g.day::date) d
  order by d.on_date desc;
end;
$$;

-- ---------------------------------------------------------------- review

-- The staff row a reviewer may act on: owner/manager of its business, attendance on, not themselves.
create function public.reviewable_staff(p_staff_id uuid) returns public.staff
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_staff.business_id, '{owner,manager}', 'attendance');
  if v_staff.user_id = auth.uid() then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  return v_staff;
end;
$$;

create function public.require_note(p_note text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'NOTE_REQUIRED' using errcode = 'P0001';
  end if;
  return btrim(p_note);
end;
$$;

create function public.review_punch(p_event_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ev public.attendance_events%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_ev from public.attendance_events where id = p_event_id;
  if v_ev.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.reviewable_staff(v_ev.staff_id);
  if not p_approve then
    v_note := public.require_note(p_note);
  end if;
  update public.attendance_events
  set status = case when p_approve then 'approved' else 'rejected' end,
      note = coalesce(v_note, note), reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_event_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_ev.business_id, auth.uid(), case when p_approve then 'punch.approved' else 'punch.rejected' end,
          'attendance_event', p_event_id, jsonb_build_object('status', v_ev.status),
          jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end, 'note', v_note));
end;
$$;

create function public.correct_punch(p_event_id uuid, p_punched_at timestamptz, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_ev public.attendance_events%rowtype;
  v_note text;
  v_id uuid;
begin
  select * into v_ev from public.attendance_events where id = p_event_id;
  if v_ev.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.reviewable_staff(v_ev.staff_id);
  v_note := public.require_note(p_note);
  update public.attendance_events
  set status = 'rejected', note = v_note, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_event_id;
  insert into public.attendance_events (business_id, staff_id, kind, punched_at, source, status, note,
                                        reviewed_by, reviewed_at, created_by)
  values (v_ev.business_id, v_ev.staff_id, v_ev.kind, p_punched_at, 'manager', 'approved', v_note,
          auth.uid(), now(), auth.uid())
  returning id into v_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_ev.business_id, auth.uid(), 'punch.corrected', 'attendance_event', v_id,
          jsonb_build_object('event_id', p_event_id, 'punched_at', v_ev.punched_at),
          jsonb_build_object('punched_at', p_punched_at, 'note', v_note));
  return v_id;
end;
$$;

create function public.add_manual_punch(p_staff_id uuid, p_kind public.punch_kind, p_punched_at timestamptz, p_note text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype := public.reviewable_staff(p_staff_id);
  v_note text := public.require_note(p_note);
  v_id uuid;
begin
  insert into public.attendance_events (business_id, staff_id, kind, punched_at, source, status, note,
                                        reviewed_by, reviewed_at, created_by)
  values (v_staff.business_id, p_staff_id, p_kind, p_punched_at, 'manager', 'approved', v_note,
          auth.uid(), now(), auth.uid())
  returning id into v_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_staff.business_id, auth.uid(), 'punch.added', 'attendance_event', v_id,
          jsonb_build_object('kind', p_kind, 'punched_at', p_punched_at, 'note', v_note));
  return v_id;
end;
$$;

create function public.override_attendance_day(p_staff_id uuid, p_date date, p_status public.day_status, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype := public.reviewable_staff(p_staff_id);
  v_note text := public.require_note(p_note);
  v_before public.day_status;
begin
  select override_status into v_before from public.attendance_days where staff_id = p_staff_id and on_date = p_date;
  perform public.refresh_attendance_day(p_staff_id, p_date);
  update public.attendance_days
  set override_status = p_status, override_note = v_note, overridden_by = auth.uid(), overridden_at = now()
  where staff_id = p_staff_id and on_date = p_date;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_staff.business_id, auth.uid(), 'attendance.overridden', 'staff', p_staff_id,
          jsonb_build_object('date', p_date, 'override_status', v_before),
          jsonb_build_object('date', p_date, 'override_status', p_status, 'note', v_note));
end;
$$;

create function public.clear_attendance_override(p_staff_id uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype := public.reviewable_staff(p_staff_id);
  v_before public.day_status;
begin
  select override_status into v_before from public.attendance_days where staff_id = p_staff_id and on_date = p_date;
  update public.attendance_days
  set override_status = null, override_note = null, overridden_by = null, overridden_at = null
  where staff_id = p_staff_id and on_date = p_date;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v_staff.business_id, auth.uid(), 'attendance.override_cleared', 'staff', p_staff_id,
          jsonb_build_object('date', p_date, 'override_status', v_before), jsonb_build_object('date', p_date));
end;
$$;

-- ---------------------------------------------------------------- keeping stored days current

-- A punch added or changed on a finished day (late offline sync, review, correction) refreshes that day.
create function public.attendance_events_refresh() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_tz text;
  v_date date;
begin
  select timezone into v_tz from public.businesses where id = new.business_id;
  v_date := (new.punched_at at time zone v_tz)::date;
  if v_date < public.local_today(new.business_id) then
    perform public.refresh_attendance_day(new.staff_id, v_date);
  end if;
  return null;
end;
$$;
create trigger attendance_events_refresh after insert or update of status, punched_at on public.attendance_events
  for each row execute function public.attendance_events_refresh();

-- Approving, rejecting or cancelling approved leave refreshes the finished days it covers.
create function public.leave_requests_refresh() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
  v_last date;
begin
  if (new.status = 'approved') = (old.status = 'approved') then
    return null;
  end if;
  v_last := least(new.to_date, public.local_today(new.business_id) - 1);
  v_day := new.from_date;
  while v_day <= v_last loop
    perform public.refresh_attendance_day(new.staff_id, v_day);
    v_day := v_day + 1;
  end loop;
  return null;
end;
$$;
create trigger leave_requests_refresh after update of status on public.leave_requests
  for each row execute function public.leave_requests_refresh();

-- Adding or removing a past holiday refreshes that day for everyone active then.
create function public.holidays_refresh() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  h public.holidays := coalesce(new, old);
begin
  if h.on_date < public.local_today(h.business_id) then
    perform public.rollup_business(h.business_id, h.on_date);
  end if;
  return null;
end;
$$;
create trigger holidays_refresh after insert or delete on public.holidays
  for each row execute function public.holidays_refresh();

-- ---------------------------------------------------------------- RLS and grants

alter table public.attendance_days enable row level security;
-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.attendance_days from anon, authenticated;
grant select on public.attendance_days to authenticated;
create policy attendance_days_read on public.attendance_days for select to authenticated
  using (
    public.has_role(business_id, '{owner,manager}')
    or exists (select 1 from public.staff s where s.id = staff_id and s.user_id = (select auth.uid()))
  );

revoke execute on function public.compute_attendance_day(uuid, date, timestamptz) from public, anon, authenticated;
revoke execute on function public.refresh_attendance_day(uuid, date) from public, anon, authenticated;
revoke execute on function public.effective_day(uuid, date, timestamptz) from public, anon, authenticated;
revoke execute on function public.display_status(public.attendance_days, timestamptz) from public, anon, authenticated;
revoke execute on function public.rollup_business(uuid, date) from public, anon, authenticated;
revoke execute on function public.rollup_all_yesterday() from public, anon, authenticated;
revoke execute on function public.reviewable_staff(uuid) from public, anon, authenticated;
revoke execute on function public.require_note(text) from public, anon, authenticated;
revoke execute on function public.attendance_events_refresh() from public, anon, authenticated;
revoke execute on function public.leave_requests_refresh() from public, anon, authenticated;
revoke execute on function public.holidays_refresh() from public, anon, authenticated;

revoke execute on function public.rollup_attendance(uuid, date) from public, anon;
revoke execute on function public.attendance_board(uuid, date, timestamptz) from public, anon;
revoke execute on function public.my_attendance(uuid, date) from public, anon;
revoke execute on function public.review_punch(uuid, boolean, text) from public, anon;
revoke execute on function public.correct_punch(uuid, timestamptz, text) from public, anon;
revoke execute on function public.add_manual_punch(uuid, public.punch_kind, timestamptz, text) from public, anon;
revoke execute on function public.override_attendance_day(uuid, date, public.day_status, text) from public, anon;
revoke execute on function public.clear_attendance_override(uuid, date) from public, anon;
grant execute on function public.rollup_attendance(uuid, date) to authenticated;
grant execute on function public.attendance_board(uuid, date, timestamptz) to authenticated;
grant execute on function public.my_attendance(uuid, date) to authenticated;
grant execute on function public.review_punch(uuid, boolean, text) to authenticated;
grant execute on function public.correct_punch(uuid, timestamptz, text) to authenticated;
grant execute on function public.add_manual_punch(uuid, public.punch_kind, timestamptz, text) to authenticated;
grant execute on function public.override_attendance_day(uuid, date, public.day_status, text) to authenticated;
grant execute on function public.clear_attendance_override(uuid, date) to authenticated;
