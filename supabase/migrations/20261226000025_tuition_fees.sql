-- Phase 4b (2/3): fee collection with numbered receipts, and the dues list.

create table public.fee_receipt_counters (
  business_id uuid not null references public.businesses (id) on delete cascade,
  fy text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  next_no int not null default 1 check (next_no between 1 and 1000000000),
  primary key (business_id, fy)
);

create table public.fee_receipts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  number text not null,
  fy text not null,
  seq int not null,
  student_id uuid not null references public.students (id),
  -- Snapshots taken at save, so later edits never change a receipt or its PDF.
  student_name text not null,
  class_label text,
  guardian_name text,
  guardian_phone text,
  biz_name text not null,
  biz_address text,
  biz_phone text,
  paid_on date not null,
  amount numeric(14, 2) not null check (amount > 0 and amount <= 10000000),
  method text not null check (method in ('cash', 'upi', 'bank')),
  note text check (note is null or char_length(note) <= 200),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  cancelled_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index fee_receipts_number_key on public.fee_receipts (business_id, number);
create index fee_receipts_business_idx on public.fee_receipts (business_id, paid_on desc);
create index fee_receipts_student_idx on public.fee_receipts (student_id, paid_on desc);

create table public.fee_receipt_lines (
  receipt_id uuid not null references public.fee_receipts (id) on delete cascade,
  due_id uuid not null references public.fee_dues (id),
  business_id uuid not null references public.businesses (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  primary key (receipt_id, due_id)
);
create index fee_receipt_lines_due_idx on public.fee_receipt_lines (due_id);

-- Leaving keeps any due a receipt ever touched (even a cancelled one), so receipts always point at their dues.
create or replace function public.tu_end_enrollment(p_enrollment public.enrollments, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_enrollment.ends_on is not null then
    raise exception 'ALREADY_ENDED' using errcode = 'P0001';
  end if;
  if p_on is null or p_on < p_enrollment.starts_on then
    raise exception 'INVALID_RANGE' using errcode = 'P0001';
  end if;
  perform public.tu_sync_dues(p_enrollment.business_id);
  update public.enrollments set ends_on = p_on where id = p_enrollment.id;
  delete from public.fee_dues f
  where f.enrollment_id = p_enrollment.id and f.period > date_trunc('month', p_on) and f.paid = 0
    and not exists (select 1 from public.fee_receipt_lines l where l.due_id = f.id);
end;
$$;

-- Pays the chosen dues (or all open ones) oldest first, and returns the new receipt's id.
create function public.collect_fee(
  p_business_id uuid, p_student_id uuid, p_amount numeric, p_method text, p_paid_on date, p_note text,
  p_due_ids uuid[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_student public.students%rowtype;
  v_biz public.businesses%rowtype;
  v_amount numeric(14, 2) := round(p_amount, 2);
  v_left numeric(14, 2);
  v_today date;
  v_date date;
  v_fy text;
  v_seq int;
  v_number text;
  v_id uuid;
  v_total numeric(14, 2);
  v_take numeric(14, 2);
  d public.fee_dues%rowtype;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  select * into v_student from public.students where id = p_student_id;
  if v_student.id is null or v_student.business_id <> p_business_id then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_due_ids is not null and exists (
      select 1 from unnest(p_due_ids) x
      where not exists (select 1 from public.fee_dues f where f.id = x and f.student_id = p_student_id)) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount > 10000000 then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('cash', 'upi', 'bank') then
    raise exception 'INVALID_PAYMENT_MODE' using errcode = 'P0001';
  end if;
  v_today := public.local_today(p_business_id);
  v_date := coalesce(p_paid_on, v_today);
  if v_date > v_today then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  perform public.tu_sync_dues(p_business_id);

  select coalesce(sum(amount - paid), 0) into v_total from public.fee_dues
  where student_id = p_student_id and paid < amount and (p_due_ids is null or id = any (p_due_ids));
  if v_total = 0 then
    raise exception 'NOTHING_DUE' using errcode = 'P0001';
  end if;
  if v_amount > v_total then
    raise exception 'PAYMENT_TOO_LARGE' using errcode = 'P0001';
  end if;

  select * into v_biz from public.businesses where id = p_business_id;
  v_fy := public.fy_label(v_date);
  insert into public.fee_receipt_counters (business_id, fy) values (p_business_id, v_fy) on conflict do nothing;
  select next_no into v_seq from public.fee_receipt_counters
  where business_id = p_business_id and fy = v_fy for update;
  update public.fee_receipt_counters set next_no = v_seq + 1 where business_id = p_business_id and fy = v_fy;
  v_number := 'REC/' || v_fy || '/' || case when v_seq < 1000 then lpad(v_seq::text, 4, '0') else v_seq::text end;

  insert into public.fee_receipts (
    business_id, number, fy, seq, student_id, student_name, class_label, guardian_name, guardian_phone,
    biz_name, biz_address, biz_phone, paid_on, amount, method, note, created_by
  ) values (
    p_business_id, v_number, v_fy, v_seq, v_student.id, v_student.name, v_student.class_label,
    v_student.guardian_name, v_student.guardian_phone, v_biz.name, v_biz.address, v_biz.invoice_phone, v_date,
    v_amount, p_method, public.bill_text(p_note, 200), auth.uid()
  ) returning id into v_id;

  v_left := v_amount;
  for d in select * from public.fee_dues
           where student_id = p_student_id and paid < amount and (p_due_ids is null or id = any (p_due_ids))
           order by period, due_on, created_at for update loop
    exit when v_left <= 0;
    v_take := least(v_left, d.amount - d.paid);
    update public.fee_dues set paid = paid + v_take where id = d.id;
    insert into public.fee_receipt_lines (receipt_id, due_id, business_id, amount) values (v_id, d.id, p_business_id, v_take);
    v_left := v_left - v_take;
  end loop;

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'fee.collected', 'fee_receipt', v_id,
          jsonb_build_object('number', v_number, 'student_id', p_student_id, 'amount', v_amount, 'method', p_method));
  return v_id;
end;
$$;

create function public.cancel_fee_receipt(p_receipt_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.fee_receipts%rowtype;
  v_reason text;
begin
  select * into v from public.fee_receipts where id = p_receipt_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'tuition');
  v_reason := public.require_note(p_reason);
  if char_length(v_reason) > 200 then
    raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
  end if;
  if v.status = 'cancelled' then
    raise exception 'ALREADY_CANCELLED' using errcode = 'P0001';
  end if;
  update public.fee_dues f set paid = f.paid - l.amount
  from public.fee_receipt_lines l where l.receipt_id = v.id and l.due_id = f.id;
  update public.fee_receipts set status = 'cancelled', cancel_reason = v_reason, cancelled_at = now() where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'fee.receipt_cancelled', 'fee_receipt', v.id,
          jsonb_build_object('status', v.status), jsonb_build_object('reason', v_reason));
end;
$$;

-- Students who owe money today: total, how many dues, the oldest due date, and when they were last reminded.
create function public.fee_dues_list(p_business_id uuid)
returns table (
  student_id uuid, name text, class_label text, guardian_name text, guardian_phone text, balance numeric,
  dues int, oldest_due_on date, reminded_on date, periods date[]
)
language plpgsql security definer set search_path = '' as $$
declare
  v_today date;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'tuition');
  perform public.tu_sync_dues(p_business_id);
  v_today := public.local_today(p_business_id);
  return query
  select s.id, s.name, s.class_label, s.guardian_name, s.guardian_phone, sum(d.amount - d.paid)::numeric,
         count(*)::int, min(d.due_on), s.fee_reminded_on, array_agg(distinct d.period order by d.period)
  from public.fee_dues d
  join public.students s on s.id = d.student_id
  where d.business_id = p_business_id and d.paid < d.amount and d.due_on <= v_today
  group by s.id
  order by min(d.due_on), s.name;
end;
$$;

create function public.mark_fee_reminded(p_student_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.students%rowtype;
begin
  select * into v from public.students where id = p_student_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'tuition');
  update public.students set fee_reminded_on = public.local_today(v.business_id) where id = v.id;
end;
$$;

alter table public.fee_receipt_counters enable row level security;
alter table public.fee_receipts enable row level security;
alter table public.fee_receipt_lines enable row level security;
create policy fee_receipts_read on public.fee_receipts for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy fee_receipt_lines_read on public.fee_receipt_lines for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

revoke all on public.fee_receipt_counters, public.fee_receipts, public.fee_receipt_lines from anon, authenticated;
grant select on public.fee_receipts, public.fee_receipt_lines to authenticated;

revoke execute on function public.collect_fee(uuid, uuid, numeric, text, date, text, uuid[]) from public, anon;
revoke execute on function public.cancel_fee_receipt(uuid, text) from public, anon;
revoke execute on function public.fee_dues_list(uuid) from public, anon;
revoke execute on function public.mark_fee_reminded(uuid) from public, anon;
grant execute on function public.collect_fee(uuid, uuid, numeric, text, date, text, uuid[]) to authenticated;
grant execute on function public.cancel_fee_receipt(uuid, text) to authenticated;
grant execute on function public.fee_dues_list(uuid) to authenticated;
grant execute on function public.mark_fee_reminded(uuid) to authenticated;
