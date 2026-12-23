-- Phase 2a fix: advance recoveries follow each advance's own plan.
-- The draft's advance line now names which advance every part comes from ("allocations"), worked out
-- by the app from each advance's recovery mode and start month. Saving checks the split; finalize
-- records exactly that split instead of taking the total oldest-first (which recovered manual and
-- not-yet-started advances against what was agreed). Grants are kept by create or replace.

create or replace function public.save_payroll_draft(
  p_business_id uuid, p_month date, p_payslips jsonb, p_fingerprint text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_inputs jsonb;
  v_fingerprint text;
  v_run public.payroll_runs%rowtype;
  v_slip jsonb;
  v_line jsonb;
  v_person jsonb;
  v_code text;
  v_amount numeric;
  v_gross numeric;
  v_deductions numeric;
  v_advance numeric;
  v_ids uuid[] := '{}';
  v_staff_id uuid;
  v_adv_line jsonb;
  v_alloc jsonb;
  v_alloc_ids text[];
  v_alloc_sum numeric;
  v_alloc_amount numeric;
  v_open jsonb;
begin
  perform public.assert_payroll(p_business_id);
  perform public.assert_month_over(p_business_id, p_month);
  select * into v_run from public.payroll_runs where business_id = p_business_id and month = p_month for update;
  if v_run.status = 'finalized' then
    raise exception 'PAYROLL_FINALIZED' using errcode = 'P0001';
  end if;
  v_inputs := public.payroll_inputs_raw(p_business_id, p_month);
  v_fingerprint := md5(v_inputs::text);
  if p_fingerprint is distinct from v_fingerprint then
    raise exception 'PAYROLL_STALE' using errcode = 'P0001';
  end if;
  if p_payslips is null or jsonb_typeof(p_payslips) <> 'array' then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;

  if v_run.id is null then
    insert into public.payroll_runs (business_id, month, fingerprint, computed_by)
    values (p_business_id, p_month, v_fingerprint, auth.uid())
    returning * into v_run;
  else
    update public.payroll_runs set fingerprint = v_fingerprint, computed_at = now(), computed_by = auth.uid()
    where id = v_run.id returning * into v_run;
  end if;

  for v_slip in select value from jsonb_array_elements(p_payslips) loop
    select value into v_person from jsonb_array_elements(v_inputs->'staff')
    where value->>'staffId' = v_slip->>'staffId';
    if v_person is null or jsonb_typeof(v_slip->'lines') is distinct from 'array'
       or (v_slip->>'staffId')::uuid = any (v_ids) then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    v_staff_id := (v_slip->>'staffId')::uuid;
    v_ids := v_ids || v_staff_id;
    v_gross := 0;
    v_deductions := 0;
    v_advance := 0;
    v_adv_line := null;
    for v_line in select value from jsonb_array_elements(v_slip->'lines') loop
      v_code := v_line->>'code';
      if jsonb_typeof(v_line->'amount') is distinct from 'number' then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      v_amount := (v_line->>'amount')::numeric;
      if v_amount < 0 or v_amount <> round(v_amount, 2) then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      if v_code in ('base', 'overtime', 'bonus', 'commission') then
        v_gross := v_gross + v_amount;
      elsif v_code in ('fine', 'deduction', 'advance') then
        v_deductions := v_deductions + v_amount;
        if v_code = 'advance' then
          if v_adv_line is not null then
            raise exception 'NOT_ALLOWED' using errcode = 'P0001';
          end if;
          v_adv_line := v_line;
          v_advance := v_amount;
        end if;
      else
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
    end loop;
    if v_advance > coalesce((select sum((a->>'outstanding')::numeric) from jsonb_array_elements(v_person->'advances') a), 0) then
      raise exception 'ADVANCE_RECOVERY_TOO_HIGH' using errcode = 'P0001';
    end if;
    -- Every rupee recovered names the advance it comes from: one of this person's open advances,
    -- each part within that advance's balance, all parts adding up to the advance line.
    if v_adv_line is not null and (v_advance > 0 or v_adv_line ? 'allocations') then
      if v_advance > 0 and jsonb_typeof(v_adv_line->'allocations') is distinct from 'array' then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      if v_advance = 0 and jsonb_typeof(v_adv_line->'allocations') = 'array'
         and jsonb_array_length(v_adv_line->'allocations') > 0 then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      v_alloc_ids := '{}';
      v_alloc_sum := 0;
      for v_alloc in select value from jsonb_array_elements(coalesce(v_adv_line->'allocations', '[]'::jsonb)) loop
        if jsonb_typeof(v_alloc->'amount') is distinct from 'number'
           or jsonb_typeof(v_alloc->'advanceId') is distinct from 'string'
           or (v_alloc->>'advanceId') = any (v_alloc_ids) then
          raise exception 'NOT_ALLOWED' using errcode = 'P0001';
        end if;
        v_alloc_amount := (v_alloc->>'amount')::numeric;
        if v_alloc_amount <= 0 or v_alloc_amount <> round(v_alloc_amount, 2) then
          raise exception 'NOT_ALLOWED' using errcode = 'P0001';
        end if;
        select value into v_open from jsonb_array_elements(v_person->'advances')
        where value->>'id' = v_alloc->>'advanceId';
        if v_open is null then
          raise exception 'NOT_ALLOWED' using errcode = 'P0001';
        end if;
        if v_alloc_amount > (v_open->>'outstanding')::numeric then
          raise exception 'ADVANCE_RECOVERY_TOO_HIGH' using errcode = 'P0001';
        end if;
        v_alloc_ids := v_alloc_ids || (v_alloc->>'advanceId');
        v_alloc_sum := v_alloc_sum + v_alloc_amount;
      end loop;
      if v_alloc_sum <> v_advance then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
    end if;
    if v_gross - v_deductions < 0 then
      raise exception 'PAYSLIP_NEGATIVE' using errcode = 'P0001';
    end if;
    insert into public.payslips (run_id, business_id, staff_id, month, gross, deductions, net, breakdown)
    values (v_run.id, p_business_id, v_staff_id, p_month, v_gross, v_deductions, v_gross - v_deductions,
            jsonb_build_object('lines', v_slip->'lines', 'days', coalesce(v_slip->'days', '{}'::jsonb)))
    on conflict (run_id, staff_id) do update
      set gross = excluded.gross, deductions = excluded.deductions, net = excluded.net,
          breakdown = excluded.breakdown;
  end loop;
  delete from public.payslips where run_id = v_run.id and staff_id <> all (v_ids);

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'payroll.draft_saved', 'payroll_run', v_run.id,
          jsonb_build_object('month', p_month, 'payslips', cardinality(v_ids)));
  return v_run.id;
end;
$$;

create or replace function public.finalize_payroll(p_run_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_run public.payroll_runs%rowtype;
  v_slip record;
  v_adv record;
  v_left numeric;
  v_take numeric;
  v_month_end date;
  v_alloc jsonb;
begin
  select * into v_run from public.payroll_runs where id = p_run_id for update;
  if v_run.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_payroll(v_run.business_id);
  if v_run.status = 'finalized' then
    raise exception 'PAYROLL_FINALIZED' using errcode = 'P0001';
  end if;
  perform 1 from public.staff_advances where business_id = v_run.business_id and status = 'active' for update;
  if public.payroll_fingerprint(v_run.business_id, v_run.month) is distinct from v_run.fingerprint then
    raise exception 'PAYROLL_STALE' using errcode = 'P0001';
  end if;
  v_month_end := (v_run.month + interval '1 month' - interval '1 day')::date;

  for v_slip in
    select p.id, p.staff_id,
           (select coalesce(sum((l->>'amount')::numeric), 0) from jsonb_array_elements(p.breakdown->'lines') l
            where l->>'code' = 'advance') as recover,
           (select l->'allocations' from jsonb_array_elements(p.breakdown->'lines') l
            where l->>'code' = 'advance' and jsonb_typeof(l->'allocations') = 'array' limit 1) as allocations
    from public.payslips p where p.run_id = p_run_id
  loop
    -- The draft says which advance each part comes from: recover exactly that.
    if v_slip.allocations is not null then
      for v_alloc in select value from jsonb_array_elements(v_slip.allocations) loop
        select id, public.advance_outstanding(id) as owed into v_adv from public.staff_advances
        where id = (v_alloc->>'advanceId')::uuid and staff_id = v_slip.staff_id and status = 'active'
          and given_on <= v_month_end;
        v_take := (v_alloc->>'amount')::numeric;
        if v_adv.id is null or v_take > v_adv.owed then
          raise exception 'ADVANCE_RECOVERY_TOO_HIGH' using errcode = 'P0001';
        end if;
        insert into public.advance_transactions (business_id, advance_id, kind, amount, payslip_id, on_date, by_user)
        values (v_run.business_id, v_adv.id, 'recovery', v_take, v_slip.id, v_month_end, auth.uid());
        if v_take = v_adv.owed then
          update public.staff_advances set status = 'settled' where id = v_adv.id;
        end if;
      end loop;
      continue;
    end if;
    -- Drafts saved before allocations existed: oldest first, as before.
    v_left := v_slip.recover;
    for v_adv in
      select id, public.advance_outstanding(id) as owed from public.staff_advances
      where staff_id = v_slip.staff_id and status = 'active' and given_on <= v_month_end
      order by given_on, created_at, id
    loop
      exit when v_left <= 0;
      v_take := least(v_left, v_adv.owed);
      continue when v_take <= 0;
      insert into public.advance_transactions (business_id, advance_id, kind, amount, payslip_id, on_date, by_user)
      values (v_run.business_id, v_adv.id, 'recovery', v_take, v_slip.id, v_month_end, auth.uid());
      if v_take = v_adv.owed then
        update public.staff_advances set status = 'settled' where id = v_adv.id;
      end if;
      v_left := v_left - v_take;
    end loop;
    if v_left > 0 then
      raise exception 'ADVANCE_RECOVERY_TOO_HIGH' using errcode = 'P0001';
    end if;
  end loop;

  update public.payroll_runs set status = 'finalized', finalized_at = now(), finalized_by = auth.uid()
  where id = p_run_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v_run.business_id, auth.uid(), 'payroll.finalized', 'payroll_run', p_run_id,
          jsonb_build_object('month', v_run.month,
                             'net_total', (select sum(net) from public.payslips where run_id = p_run_id)));
end;
$$;
