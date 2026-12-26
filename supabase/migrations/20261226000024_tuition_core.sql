-- Phase 4b (1/3): tuition students, batches, enrolments and fee dues.
-- Spec: docs/superpowers/specs/2026-12-26-phase-4b-dashboards-tuition-design.md (parent spec §8.7).

-- ---------------------------------------------------------------- settings

create table public.tuition_settings (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- Monthly fees fall due on this day of each month (or on the joining date in the first month, if later).
  fee_due_day int not null default 10 check (fee_due_day between 1 and 28),
  updated_at timestamptz not null default now()
);

create function public.tu_due_day(p_business_id uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select fee_due_day from public.tuition_settings where business_id = p_business_id), 10)
$$;

create function public.save_tuition_settings(p_business_id uuid, p_fee_due_day int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  if p_fee_due_day is null or p_fee_due_day not between 1 and 28 then
    raise exception 'INVALID_DUE_DAY' using errcode = 'P0001';
  end if;
  insert into public.tuition_settings (business_id, fee_due_day) values (p_business_id, p_fee_due_day)
  on conflict (business_id) do update set fee_due_day = excluded.fee_due_day, updated_at = now();
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'tuition.settings_saved', 'business', p_business_id,
          jsonb_build_object('fee_due_day', p_fee_due_day));
end;
$$;

-- ---------------------------------------------------------------- students

create table public.students (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  class_label text check (class_label is null or char_length(class_label) <= 30),
  guardian_name text check (guardian_name is null or char_length(guardian_name) <= 80),
  guardian_phone text check (guardian_phone is null or guardian_phone ~ '^[0-9]{10}$'),
  student_phone text check (student_phone is null or student_phone ~ '^[0-9]{10}$'),
  joined_on date not null,
  note text check (note is null or char_length(note) <= 200),
  fee_reminded_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index students_business_idx on public.students (business_id, active, name);
create index students_guardian_phone_idx on public.students (business_id, guardian_phone);
create trigger set_updated_at before update on public.students for each row execute function public.set_updated_at();

-- '98765 43210' → '9876543210'; empty → null; anything else not 10 digits → PHONE_INVALID.
create function public.tu_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(regexp_replace(coalesce(p, ''), '[[:space:]-]', '', 'g'), '');
begin
  if v is not null and v !~ '^[0-9]{10}$' then
    raise exception 'PHONE_INVALID' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create function public.save_student(
  p_business_id uuid, p_student_id uuid, p_name text, p_class_label text, p_guardian_name text,
  p_guardian_phone text, p_student_phone text, p_joined_on date, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.students%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if p_student_id is not null then
    select * into v_old from public.students where id = p_student_id for update;
    if v_old.id is null or v_old.business_id is distinct from p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end if;
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  if p_joined_on is not null and p_joined_on > public.local_today(p_business_id) + 31 then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  if v_old.id is null then
    insert into public.students (business_id, name, class_label, guardian_name, guardian_phone, student_phone,
                                 joined_on, note)
    values (p_business_id, v_name, public.bill_text(p_class_label, 30), public.bill_text(p_guardian_name, 80),
            public.tu_phone(p_guardian_phone), public.tu_phone(p_student_phone),
            coalesce(p_joined_on, public.local_today(p_business_id)), public.bill_text(p_note, 200))
    returning id into v_id;
  else
    update public.students
    set name = v_name, class_label = public.bill_text(p_class_label, 30),
        guardian_name = public.bill_text(p_guardian_name, 80), guardian_phone = public.tu_phone(p_guardian_phone),
        student_phone = public.tu_phone(p_student_phone), joined_on = coalesce(p_joined_on, v_old.joined_on),
        note = public.bill_text(p_note, 200)
    where id = v_old.id;
    v_id := v_old.id;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'student.saved', 'student', v_id,
          case when v_old.id is null then null else to_jsonb(v_old) end, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- batches

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  subject text check (subject is null or char_length(subject) <= 40),
  teacher_staff_id uuid references public.staff (id),
  -- Weekdays the batch meets, Sunday = 0.
  days smallint[] not null check (cardinality(days) between 1 and 7 and days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  start_time time not null,
  end_time time not null,
  capacity int check (capacity is null or capacity between 1 and 500),
  monthly_fee numeric(14, 2) check (monthly_fee is null or monthly_fee between 0 and 1000000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batches_end_after_start check (end_time > start_time)
);
create index batches_business_idx on public.batches (business_id, active, start_time);
create index batches_teacher_idx on public.batches (teacher_staff_id);
create trigger set_updated_at before update on public.batches for each row execute function public.set_updated_at();

create function public.save_batch(
  p_business_id uuid, p_batch_id uuid, p_name text, p_subject text, p_teacher_staff_id uuid, p_days smallint[],
  p_start_time time, p_end_time time, p_capacity int, p_monthly_fee numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.batches%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_days smallint[] := coalesce((select array_agg(distinct d order by d) from unnest(coalesce(p_days, '{}')) d
                                 where d is not null), '{}');
  v_id uuid;
begin
  if p_batch_id is not null then
    select * into v_old from public.batches where id = p_batch_id for update;
    if v_old.id is null or v_old.business_id is distinct from p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end if;
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  if char_length(v_name) not between 1 and 60 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  if cardinality(v_days) = 0 or not v_days <@ '{0,1,2,3,4,5,6}'::smallint[] then
    raise exception 'DAYS_REQUIRED' using errcode = 'P0001';
  end if;
  if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then
    raise exception 'INVALID_RANGE' using errcode = 'P0001';
  end if;
  if p_capacity is not null and p_capacity not between 1 and 500 then
    raise exception 'INVALID_CAPACITY' using errcode = 'P0001';
  end if;
  if p_monthly_fee is not null and p_monthly_fee not between 0 and 1000000 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_teacher_staff_id is not null and not exists (
      select 1 from public.staff where id = p_teacher_staff_id and business_id = p_business_id and active) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if v_old.id is null then
    insert into public.batches (business_id, name, subject, teacher_staff_id, days, start_time, end_time, capacity,
                                monthly_fee)
    values (p_business_id, v_name, public.bill_text(p_subject, 40), p_teacher_staff_id, v_days, p_start_time,
            p_end_time, p_capacity, round(p_monthly_fee, 2))
    returning id into v_id;
  else
    update public.batches
    set name = v_name, subject = public.bill_text(p_subject, 40), teacher_staff_id = p_teacher_staff_id,
        days = v_days, start_time = p_start_time, end_time = p_end_time, capacity = p_capacity,
        monthly_fee = round(p_monthly_fee, 2)
    where id = v_old.id;
    v_id := v_old.id;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'batch.saved', 'batch', v_id,
          case when v_old.id is null then null else to_jsonb(v_old) end, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- enrolments and dues

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  student_id uuid not null references public.students (id),
  batch_id uuid not null references public.batches (id),
  starts_on date not null,
  ends_on date,
  fee_plan text not null check (fee_plan in ('monthly', 'course', 'free')),
  -- Monthly plan: the monthly fee. Course plan: the whole course fee, split into instalments.
  fee_amount numeric(14, 2) not null check (fee_amount between 0 and 1000000),
  instalments int check (instalments is null or instalments between 1 and 24),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint enrollments_end_after_start check (ends_on is null or ends_on >= starts_on),
  constraint enrollments_plan_shape check (
    (fee_plan = 'monthly' and instalments is null)
    or (fee_plan = 'course' and instalments is not null and fee_amount > 0)
    or (fee_plan = 'free' and instalments is null and fee_amount = 0))
);
create unique index enrollments_open_key on public.enrollments (student_id, batch_id) where ends_on is null;
create index enrollments_batch_idx on public.enrollments (batch_id);
create index enrollments_business_idx on public.enrollments (business_id, fee_plan);

create table public.fee_dues (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  enrollment_id uuid not null references public.enrollments (id) on delete cascade,
  student_id uuid not null references public.students (id),
  -- First day of the month the fee is for.
  period date not null check (extract(day from period) = 1),
  due_on date not null,
  amount numeric(14, 2) not null check (amount between 0 and 1000000),
  paid numeric(14, 2) not null default 0 check (paid >= 0),
  adjust_reason text check (adjust_reason is null or char_length(adjust_reason) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (enrollment_id, period),
  constraint fee_dues_paid_within check (paid <= amount)
);
create index fee_dues_student_idx on public.fee_dues (student_id, period);
create index fee_dues_open_idx on public.fee_dues (business_id, due_on) where paid < amount;
create trigger set_updated_at before update on public.fee_dues for each row execute function public.set_updated_at();

-- Due date for a month: that month's due day, or the start date if the student joined later in the month.
create function public.tu_due_on(p_period date, p_due_day int, p_starts_on date) returns date
language sql immutable set search_path = '' as $$
  select greatest(p_starts_on, p_period + (p_due_day - 1))
$$;

-- Creates the monthly-plan dues up to the current month. Idempotent; called before dues are read.
create function public.tu_sync_dues(p_business_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := public.local_today(p_business_id);
  v_day int := public.tu_due_day(p_business_id);
begin
  insert into public.fee_dues (business_id, enrollment_id, student_id, period, due_on, amount)
  select e.business_id, e.id, e.student_id, m::date, public.tu_due_on(m::date, v_day, e.starts_on), e.fee_amount
  from public.enrollments e
  cross join lateral generate_series(date_trunc('month', e.starts_on),
                                     date_trunc('month', least(coalesce(e.ends_on, v_today), v_today)),
                                     interval '1 month') m
  where e.business_id = p_business_id and e.fee_plan = 'monthly' and e.fee_amount > 0
  on conflict (enrollment_id, period) do nothing;
end;
$$;

create function public.sync_fee_dues(p_business_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  perform public.tu_sync_dues(p_business_id);
end;
$$;

create function public.enroll_student(
  p_student_id uuid, p_batch_id uuid, p_starts_on date, p_fee_plan text, p_fee_amount numeric, p_instalments int
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_student public.students%rowtype;
  v_batch public.batches%rowtype;
  v_today date;
  v_start date;
  v_amount numeric(14, 2) := round(coalesce(p_fee_amount, 0), 2);
  v_each numeric(14, 2);
  v_day int;
  v_id uuid;
  i int;
begin
  select * into v_student from public.students where id = p_student_id;
  select * into v_batch from public.batches where id = p_batch_id for update;
  if v_student.id is null or v_batch.id is null or v_student.business_id <> v_batch.business_id then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v_batch.business_id, '{owner,manager}', 'tuition');
  if not v_student.active then
    raise exception 'STUDENT_ARCHIVED' using errcode = 'P0001';
  end if;
  if not v_batch.active then
    raise exception 'BATCH_ARCHIVED' using errcode = 'P0001';
  end if;
  v_today := public.local_today(v_batch.business_id);
  v_start := coalesce(p_starts_on, v_today);
  if v_start > v_today + 62 then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  if p_fee_plan is null or p_fee_plan not in ('monthly', 'course', 'free') then
    raise exception 'INVALID_FEE_PLAN' using errcode = 'P0001';
  end if;
  if p_fee_plan = 'free' then
    v_amount := 0;
  elsif v_amount not between 0 and 1000000 or (p_fee_plan = 'course' and v_amount <= 0) then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_fee_plan = 'course' and (p_instalments is null or p_instalments not between 1 and 24) then
    raise exception 'INVALID_INSTALMENTS' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.enrollments where student_id = p_student_id and batch_id = p_batch_id
             and (ends_on is null or ends_on >= v_start)) then
    raise exception 'ALREADY_ENROLLED' using errcode = 'P0001';
  end if;
  if v_batch.capacity is not null and (
      select count(*) from public.enrollments
      where batch_id = p_batch_id and (ends_on is null or ends_on >= v_today)) >= v_batch.capacity then
    raise exception 'BATCH_FULL' using errcode = 'P0001';
  end if;

  insert into public.enrollments (business_id, student_id, batch_id, starts_on, fee_plan, fee_amount, instalments,
                                  created_by)
  values (v_batch.business_id, p_student_id, p_batch_id, v_start, p_fee_plan, v_amount,
          case when p_fee_plan = 'course' then p_instalments end, auth.uid())
  returning id into v_id;

  if p_fee_plan = 'course' then
    -- Equal instalments rounded down to the paisa; the last one takes the remainder.
    v_day := public.tu_due_day(v_batch.business_id);
    v_each := floor(v_amount * 100 / p_instalments) / 100;
    for i in 0 .. p_instalments - 1 loop
      insert into public.fee_dues (business_id, enrollment_id, student_id, period, due_on, amount)
      values (v_batch.business_id, v_id, p_student_id,
              (date_trunc('month', v_start) + make_interval(months => i))::date,
              public.tu_due_on((date_trunc('month', v_start) + make_interval(months => i))::date, v_day, v_start),
              case when i = p_instalments - 1 then v_amount - v_each * (p_instalments - 1) else v_each end);
    end loop;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_batch.business_id, auth.uid(), 'student.enrolled', 'enrollment', v_id,
          jsonb_build_object('student_id', p_student_id, 'batch_id', p_batch_id, 'starts_on', v_start,
                             'fee_plan', p_fee_plan, 'fee_amount', v_amount, 'instalments', p_instalments));
  return v_id;
end;
$$;

-- Ends an enrolment (no new monthly dues after that month) and drops untouched dues for later months.
create function public.tu_end_enrollment(p_enrollment public.enrollments, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_enrollment.ends_on is not null then
    raise exception 'ALREADY_ENDED' using errcode = 'P0001';
  end if;
  if p_on is null or p_on < p_enrollment.starts_on then
    raise exception 'INVALID_RANGE' using errcode = 'P0001';
  end if;
  -- Bill months up to the leaving date first, so a leaver can't skip a month the sync hadn't reached yet.
  perform public.tu_sync_dues(p_enrollment.business_id);
  update public.enrollments set ends_on = p_on where id = p_enrollment.id;
  delete from public.fee_dues
  where enrollment_id = p_enrollment.id and period > date_trunc('month', p_on) and paid = 0;
end;
$$;

create function public.end_enrollment(p_enrollment_id uuid, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.enrollments%rowtype;
begin
  select * into v from public.enrollments where id = p_enrollment_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'tuition');
  if p_on > public.local_today(v.business_id) + 62 then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  perform public.tu_end_enrollment(v, p_on);
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v.business_id, auth.uid(), 'student.left_batch', 'enrollment', v.id, jsonb_build_object('ends_on', p_on));
end;
$$;

-- Archiving a student ends their open enrolments today; restoring does not re-enrol them.
create function public.set_student_active(p_student_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.students%rowtype;
  e public.enrollments%rowtype;
  v_today date;
begin
  select * into v from public.students where id = p_student_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'tuition');
  v_today := public.local_today(v.business_id);
  if not coalesce(p_active, true) then
    for e in select * from public.enrollments where student_id = v.id and ends_on is null for update loop
      perform public.tu_end_enrollment(e, greatest(v_today, e.starts_on));
    end loop;
  end if;
  update public.students set active = coalesce(p_active, true) where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id)
  values (v.business_id, auth.uid(), case when p_active then 'student.restored' else 'student.archived' end,
          'student', v.id);
end;
$$;

create function public.set_batch_active(p_batch_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.batches%rowtype;
begin
  select * into v from public.batches where id = p_batch_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'tuition');
  if not coalesce(p_active, true) and exists (
      select 1 from public.enrollments
      where batch_id = v.id and (ends_on is null or ends_on >= public.local_today(v.business_id))) then
    raise exception 'BATCH_HAS_STUDENTS' using errcode = 'P0001';
  end if;
  update public.batches set active = coalesce(p_active, true) where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id)
  values (v.business_id, auth.uid(), case when p_active then 'batch.restored' else 'batch.archived' end, 'batch', v.id);
end;
$$;

-- A discount, a waiver (0) or a correction to one due. Never below what is already paid.
create function public.adjust_fee_due(p_due_id uuid, p_amount numeric, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.fee_dues%rowtype;
  v_amount numeric(14, 2) := round(p_amount, 2);
  v_reason text;
begin
  select * into v from public.fee_dues where id = p_due_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'tuition');
  v_reason := public.require_note(p_reason);
  if char_length(v_reason) > 200 then
    raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount not between 0 and 1000000 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if v_amount < v.paid then
    raise exception 'BELOW_PAID' using errcode = 'P0001';
  end if;
  update public.fee_dues set amount = v_amount, adjust_reason = v_reason where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'fee_due.adjusted', 'fee_due', v.id, jsonb_build_object('amount', v.amount),
          jsonb_build_object('amount', v_amount, 'reason', v_reason));
end;
$$;

-- ---------------------------------------------------------------- lists

-- Batches with their teacher and how many students are enrolled now.
create view public.batch_list with (security_invoker = true) as
select b.*, s.name as teacher_name,
       (select count(*) from public.enrollments e
        where e.batch_id = b.id and (e.ends_on is null or e.ends_on >= (now() at time zone biz.timezone)::date))::int
         as enrolled
from public.batches b
join public.businesses biz on biz.id = b.business_id
left join public.staff s on s.id = b.teacher_staff_id;

-- Students with the batches they are in now and what they owe today.
-- (local_today is not callable by app users, so the views work the business's date out themselves.)
create view public.student_list with (security_invoker = true) as
select st.*,
       coalesce((select array_agg(b.name order by b.start_time) from public.enrollments e
                 join public.batches b on b.id = e.batch_id
                 where e.student_id = st.id
                   and (e.ends_on is null or e.ends_on >= (now() at time zone biz.timezone)::date)), '{}') as batch_names,
       coalesce((select sum(d.amount - d.paid) from public.fee_dues d
                 where d.student_id = st.id and d.due_on <= (now() at time zone biz.timezone)::date), 0)::numeric(14, 2)
         as balance_due
from public.students st
join public.businesses biz on biz.id = st.business_id;

-- ---------------------------------------------------------------- access

alter table public.tuition_settings enable row level security;
alter table public.students enable row level security;
alter table public.batches enable row level security;
alter table public.enrollments enable row level security;
alter table public.fee_dues enable row level security;
create policy tuition_settings_read on public.tuition_settings for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy students_read on public.students for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy batches_read on public.batches for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy enrollments_read on public.enrollments for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy fee_dues_read on public.fee_dues for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

revoke all on public.tuition_settings, public.students, public.batches, public.enrollments, public.fee_dues,
  public.batch_list, public.student_list from anon, authenticated;
grant select on public.tuition_settings, public.students, public.batches, public.enrollments, public.fee_dues,
  public.batch_list, public.student_list to authenticated;

revoke execute on function public.tu_due_day(uuid) from public, anon, authenticated;
revoke execute on function public.tu_phone(text) from public, anon, authenticated;
revoke execute on function public.tu_due_on(date, int, date) from public, anon, authenticated;
revoke execute on function public.tu_sync_dues(uuid) from public, anon, authenticated;
revoke execute on function public.tu_end_enrollment(public.enrollments, date) from public, anon, authenticated;
revoke execute on function public.save_tuition_settings(uuid, int) from public, anon;
revoke execute on function public.save_student(uuid, uuid, text, text, text, text, text, date, text) from public, anon;
revoke execute on function public.save_batch(uuid, uuid, text, text, uuid, smallint[], time, time, int, numeric) from public, anon;
revoke execute on function public.sync_fee_dues(uuid) from public, anon;
revoke execute on function public.enroll_student(uuid, uuid, date, text, numeric, int) from public, anon;
revoke execute on function public.end_enrollment(uuid, date) from public, anon;
revoke execute on function public.set_student_active(uuid, boolean) from public, anon;
revoke execute on function public.set_batch_active(uuid, boolean) from public, anon;
revoke execute on function public.adjust_fee_due(uuid, numeric, text) from public, anon;
grant execute on function public.save_tuition_settings(uuid, int) to authenticated;
grant execute on function public.save_student(uuid, uuid, text, text, text, text, text, date, text) to authenticated;
grant execute on function public.save_batch(uuid, uuid, text, text, uuid, smallint[], time, time, int, numeric) to authenticated;
grant execute on function public.sync_fee_dues(uuid) to authenticated;
grant execute on function public.enroll_student(uuid, uuid, date, text, numeric, int) to authenticated;
grant execute on function public.end_enrollment(uuid, date) to authenticated;
grant execute on function public.set_student_active(uuid, boolean) to authenticated;
grant execute on function public.set_batch_active(uuid, boolean) to authenticated;
grant execute on function public.adjust_fee_due(uuid, numeric, text) to authenticated;
