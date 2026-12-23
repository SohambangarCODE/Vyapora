-- Phase 2a: a finalized month is locked. Edits that would change its pay are refused with
-- PAYROLL_LOCKED until the owner unlocks it; a worker's own late punch is kept but flagged. Spec §8.4.

create function public.payroll_locked(p_business_id uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.payroll_runs
    where business_id = p_business_id and month = date_trunc('month', p_date)::date and status = 'finalized'
  )
$$;

create function public.assert_payroll_open(p_business_id uuid, p_from date, p_to date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.payroll_runs
    where business_id = p_business_id and status = 'finalized'
      and month between date_trunc('month', p_from)::date and date_trunc('month', coalesce(p_to, p_from))::date
  ) then
    raise exception 'PAYROLL_LOCKED' using errcode = 'P0001';
  end if;
end;
$$;

-- The business-local date of a moment.
create function public.business_date(p_business_id uuid, p_at timestamptz) returns date
language sql stable security definer set search_path = '' as $$
  select (p_at at time zone b.timezone)::date from public.businesses b where b.id = p_business_id
$$;

-- Punches. Only changes that can alter pay are locked (time, kind, status, staff), so housekeeping
-- such as clearing an old selfie path still works.
create function public.payroll_lock_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if public.payroll_locked(new.business_id, public.business_date(new.business_id, new.punched_at)) then
      if new.source = 'self' then
        new.flags := array_append(array_remove(new.flags, 'after_payroll'), 'after_payroll');
        new.status := 'flagged';
      else
        raise exception 'PAYROLL_LOCKED' using errcode = 'P0001';
      end if;
    end if;
    return new;
  end if;
  if (new.punched_at, new.kind, new.status, new.staff_id) is distinct from (old.punched_at, old.kind, old.status, old.staff_id)
     and (public.payroll_locked(old.business_id, public.business_date(old.business_id, old.punched_at))
          or public.payroll_locked(new.business_id, public.business_date(new.business_id, new.punched_at))) then
    raise exception 'PAYROLL_LOCKED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger payroll_lock before insert or update on public.attendance_events
  for each row execute function public.payroll_lock_events();

-- Stored days: overrides are locked; recomputing the day (after a late self punch) is not.
create function public.payroll_lock_days() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.override_status is not null and public.payroll_locked(new.business_id, new.on_date) then
      raise exception 'PAYROLL_LOCKED' using errcode = 'P0001';
    end if;
  elsif (new.override_status, new.override_note) is distinct from (old.override_status, old.override_note)
        and public.payroll_locked(new.business_id, new.on_date) then
    raise exception 'PAYROLL_LOCKED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger payroll_lock before insert or update on public.attendance_days
  for each row execute function public.payroll_lock_days();

create function public.payroll_lock_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    perform public.assert_payroll_open(new.business_id, new.from_date, new.to_date);
  end if;
  return new;
end;
$$;
create trigger payroll_lock before insert or update on public.leave_requests
  for each row execute function public.payroll_lock_leave();

create function public.payroll_lock_holidays() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform public.assert_payroll_open(old.business_id, old.on_date, old.on_date);
    return old;
  end if;
  perform public.assert_payroll_open(new.business_id, new.on_date, new.on_date);
  return new;
end;
$$;
create trigger payroll_lock before insert or delete on public.holidays
  for each row execute function public.payroll_lock_holidays();

-- ---------------------------------------------------------------- adjustments respect the lock

create or replace function public.add_adjustment(
  p_staff_id uuid, p_month date, p_kind public.adjustment_kind, p_amount numeric, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff%rowtype;
  v_row public.staff_adjustments%rowtype;
begin
  select * into v_staff from public.staff where id = p_staff_id;
  if v_staff.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_staff.business_id);
  perform public.assert_payroll_open(v_staff.business_id, p_month, p_month);
  insert into public.staff_adjustments (business_id, staff_id, month, kind, amount, note, created_by)
  values (v_staff.business_id, p_staff_id, p_month, p_kind, p_amount, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning * into v_row;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_staff.business_id, auth.uid(), 'adjustment.added', 'staff_adjustment', v_row.id, to_jsonb(v_row));
  return v_row.id;
end;
$$;

create or replace function public.delete_adjustment(p_adjustment_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.staff_adjustments%rowtype;
begin
  select * into v_row from public.staff_adjustments where id = p_adjustment_id;
  if v_row.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_row.business_id);
  perform public.assert_payroll_open(v_row.business_id, v_row.month, v_row.month);
  delete from public.staff_adjustments where id = p_adjustment_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before)
  values (v_row.business_id, auth.uid(), 'adjustment.deleted', 'staff_adjustment', p_adjustment_id, to_jsonb(v_row));
end;
$$;

-- ---------------------------------------------------------------- access

revoke execute on function public.assert_payroll_open(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.business_date(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.payroll_lock_events() from public, anon, authenticated;
revoke execute on function public.payroll_lock_days() from public, anon, authenticated;
revoke execute on function public.payroll_lock_leave() from public, anon, authenticated;
revoke execute on function public.payroll_lock_holidays() from public, anon, authenticated;
-- Internal: the app reads lock state from payroll_runs (owner and payroll managers) instead.
revoke execute on function public.payroll_locked(uuid, date) from public, anon, authenticated;
