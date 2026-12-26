-- Phase 4b (3/3): batch attendance, the teacher's view and the tuition dashboard numbers.

create table public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  batch_id uuid not null references public.batches (id),
  on_date date not null,
  marked_by uuid references public.profiles (id) on delete set null,
  marked_at timestamptz not null default now(),
  unique (batch_id, on_date)
);
create index class_sessions_business_idx on public.class_sessions (business_id, on_date);

create table public.student_attendance (
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id),
  business_id uuid not null references public.businesses (id) on delete cascade,
  present boolean not null,
  primary key (session_id, student_id)
);
create index student_attendance_student_idx on public.student_attendance (student_id);

-- Owners and managers may open any batch; a teacher only their own. Returns the batch.
create function public.tu_batch_for(p_batch_id uuid) returns public.batches
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.batches%rowtype;
begin
  select * into v from public.batches where id = p_batch_id;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if not public.module_enabled(v.business_id, 'tuition') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
  if not public.has_role(v.business_id, '{owner,manager}')
     and (v.teacher_staff_id is null or v.teacher_staff_id is distinct from public.my_staff_id(v.business_id)) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Students in a batch on a date (enrolled then), with that day's mark if any. No money.
create function public.batch_roster(p_batch_id uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.batches%rowtype := public.tu_batch_for(p_batch_id);
  v_date date := coalesce(p_date, public.local_today(v.business_id));
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'student_id', s.id, 'name', s.name, 'class_label', s.class_label, 'guardian_name', s.guardian_name,
      'guardian_phone', s.guardian_phone,
      'present', (select a.present from public.student_attendance a join public.class_sessions cs on cs.id = a.session_id
                  where cs.batch_id = v.id and cs.on_date = v_date and a.student_id = s.id))
      order by s.name)
    from public.enrollments e join public.students s on s.id = e.student_id
    where e.batch_id = v.id and e.starts_on <= v_date and (e.ends_on is null or e.ends_on >= v_date)
  ), '[]'::jsonb);
end;
$$;

-- Everyone enrolled on that date is present except p_absent_ids. Re-marking replaces the day's marks.
create function public.mark_batch_attendance(p_batch_id uuid, p_date date, p_absent_ids uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.batches%rowtype := public.tu_batch_for(p_batch_id);
  v_today date := public.local_today(v.business_id);
  v_date date := coalesce(p_date, v_today);
  v_absent uuid[] := coalesce(p_absent_ids, '{}');
  v_roster uuid[];
  v_session uuid;
begin
  if v_date > v_today then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  if not public.has_role(v.business_id, '{owner,manager}') and v_date < v_today - 1 then
    raise exception 'DATE_TOO_OLD' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(e.student_id), '{}') into v_roster from public.enrollments e
  where e.batch_id = v.id and e.starts_on <= v_date and (e.ends_on is null or e.ends_on >= v_date);
  if cardinality(v_roster) = 0 then
    raise exception 'NO_STUDENTS' using errcode = 'P0001';
  end if;
  if not v_absent <@ v_roster then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  insert into public.class_sessions (business_id, batch_id, on_date, marked_by)
  values (v.business_id, v.id, v_date, auth.uid())
  on conflict (batch_id, on_date) do update set marked_by = excluded.marked_by, marked_at = now()
  returning id into v_session;
  delete from public.student_attendance where session_id = v_session;
  insert into public.student_attendance (session_id, student_id, business_id, present)
  select v_session, r, v.business_id, not (r = any (v_absent)) from unnest(v_roster) r;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v.business_id, auth.uid(), 'batch.attendance_marked', 'class_session', v_session,
          jsonb_build_object('batch_id', v.id, 'on_date', v_date, 'absent', cardinality(v_absent)));
  return v_session;
end;
$$;

-- Batches meeting on a date (optionally only one teacher's) with roster size and marking state.
create function public.tu_batches_on(p_business_id uuid, p_date date, p_teacher uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'subject', b.subject, 'start_time', b.start_time, 'end_time', b.end_time,
    'teacher_name', st.name,
    'students', (select count(*) from public.enrollments e where e.batch_id = b.id and e.starts_on <= p_date
                 and (e.ends_on is null or e.ends_on >= p_date)),
    'marked', cs.id is not null,
    'absent', (select count(*) from public.student_attendance a where a.session_id = cs.id and not a.present))
    order by b.start_time, b.name), '[]'::jsonb)
  from public.batches b
  left join public.staff st on st.id = b.teacher_staff_id
  left join public.class_sessions cs on cs.batch_id = b.id and cs.on_date = p_date
  where b.business_id = p_business_id and b.active and extract(dow from p_date)::smallint = any (b.days)
    and (p_teacher is null or b.teacher_staff_id = p_teacher)
$$;

-- A teacher's batches for a date.
create function public.my_batches(p_business_id uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff uuid := public.my_staff_id(p_business_id);
begin
  if not public.module_enabled(p_business_id, 'tuition') then
    raise exception 'MODULE_DISABLED' using errcode = 'P0001';
  end if;
  if v_staff is null then
    return '[]'::jsonb;
  end if;
  return public.tu_batches_on(p_business_id, coalesce(p_date, public.local_today(p_business_id)), v_staff);
end;
$$;

-- The owner's tuition dashboard for a date.
create function public.tuition_today(p_business_id uuid, p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_date date;
  v_batches jsonb;
  v_holiday text;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  perform public.tu_sync_dues(p_business_id);
  v_date := coalesce(p_date, public.local_today(p_business_id));
  v_batches := public.tu_batches_on(p_business_id, v_date, null);
  select name into v_holiday from public.holidays where business_id = p_business_id and on_date = v_date;
  return jsonb_build_object(
    'date', v_date,
    'holiday', v_holiday,
    'batches', v_batches,
    'unmarked', case when v_holiday is not null then 0 else (
      select count(*) from jsonb_array_elements(v_batches) x
      where not (x ->> 'marked')::boolean and (x ->> 'students')::int > 0) end,
    'due_total', (select coalesce(sum(amount - paid), 0) from public.fee_dues
                  where business_id = p_business_id and paid < amount and due_on <= v_date),
    'due_students', (select count(distinct student_id) from public.fee_dues
                     where business_id = p_business_id and paid < amount and due_on <= v_date),
    'collected_month', (select coalesce(sum(amount), 0) from public.fee_receipts
                        where business_id = p_business_id and status = 'active'
                          and paid_on >= date_trunc('month', v_date) and paid_on <= v_date),
    'students', (select count(*) from public.students where business_id = p_business_id and active));
end;
$$;

alter table public.class_sessions enable row level security;
alter table public.student_attendance enable row level security;
create policy class_sessions_read on public.class_sessions for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy student_attendance_read on public.student_attendance for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

revoke all on public.class_sessions, public.student_attendance from anon, authenticated;
grant select on public.class_sessions, public.student_attendance to authenticated;

revoke execute on function public.tu_batch_for(uuid) from public, anon, authenticated;
revoke execute on function public.tu_batches_on(uuid, date, uuid) from public, anon, authenticated;
revoke execute on function public.batch_roster(uuid, date) from public, anon;
revoke execute on function public.mark_batch_attendance(uuid, date, uuid[]) from public, anon;
revoke execute on function public.my_batches(uuid, date) from public, anon;
revoke execute on function public.tuition_today(uuid, date) from public, anon;
grant execute on function public.batch_roster(uuid, date) to authenticated;
grant execute on function public.mark_batch_attendance(uuid, date, uuid[]) to authenticated;
grant execute on function public.my_batches(uuid, date) to authenticated;
grant execute on function public.tuition_today(uuid, date) to authenticated;
