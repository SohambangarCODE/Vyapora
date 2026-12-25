-- Phase 4a (2/3): job lines, customer approvals of the estimate, and delivery into a Phase 3b invoice.
-- Spec: docs/superpowers/specs/2026-12-25-phase-4a-workshop-design.md. Lines follow invoice-line rules; the
-- estimate uses the same tax math as create_invoice (checked against packages/shared/src/billing-vectors.ts).

-- ---------------------------------------------------------------- tables

create table public.job_card_approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_card_id uuid not null references public.job_cards (id) on delete cascade,
  method text not null check (method in ('in_person', 'phone', 'whatsapp')),
  approved_by text not null check (char_length(approved_by) between 1 and 80),
  total numeric(14, 2) not null,
  note text check (note is null or char_length(note) <= 200),
  recorded_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz not null default now()
);
create index job_card_approvals_job_idx on public.job_card_approvals (job_card_id, approved_at);

create table public.job_card_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  job_card_id uuid not null references public.job_cards (id) on delete cascade,
  position int not null,
  kind text not null check (kind in ('part', 'labour')),
  item_id uuid references public.items (id),
  description text not null check (char_length(description) between 1 and 120),
  unit public.stock_unit,
  hsn text,
  qty numeric(12, 3) not null check (qty > 0),
  rate numeric(12, 2) not null check (rate >= 0),
  discount numeric(14, 2) not null default 0 check (discount >= 0),
  gst_rate numeric(5, 2) not null,
  -- Null until the customer approves the estimate containing this line.
  approval_id uuid references public.job_card_approvals (id),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind = 'part' or item_id is null)
);
create index job_card_lines_job_idx on public.job_card_lines (job_card_id, position);

-- ---------------------------------------------------------------- estimate math

-- One line's taxable value, CGST (= SGST) and total, exactly as create_invoice computes them.
create function public.ws_line_amounts(
  p_qty numeric, p_rate numeric, p_discount numeric, p_gst_rate numeric, p_charge_gst boolean, p_include boolean
) returns table (taxable numeric, cgst numeric, total numeric)
language sql immutable set search_path = '' as $$
  with g as (
    select round(p_qty * p_rate, 2) - p_discount as gross,
           case when p_charge_gst then p_gst_rate else 0 end as r
  )
  select case when r = 0 then gross when p_include then gross - 2 * round(gross * r / (2 * (100 + r)), 2) else gross end,
         case when r = 0 then 0 when p_include then round(gross * r / (2 * (100 + r)), 2) else round(gross * r / 200, 2) end,
         case when r = 0 then gross when p_include then gross else gross + 2 * round(gross * r / 200, 2) end
  from g
$$;

-- The job's estimate totals. Runs with the caller's rights: lines are only readable by owner/manager, so
-- anyone else gets zeros.
create function public.job_estimate(p_job_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  with l as (
    select a.taxable, a.cgst, a.total, jl.approval_id
    from public.job_card_lines jl
    join public.job_cards j on j.id = jl.job_card_id
    join public.businesses b on b.id = j.business_id
    cross join lateral public.ws_line_amounts(jl.qty, jl.rate, jl.discount, jl.gst_rate, b.charge_gst,
                                              j.prices_include_gst) a
    where jl.job_card_id = p_job_id
  )
  select jsonb_build_object(
    'subtotal', coalesce(sum(taxable), 0),
    'cgst', coalesce(sum(cgst), 0),
    'sgst', coalesce(sum(cgst), 0),
    'round_off', coalesce(round(sum(total)) - sum(total), 0),
    'grand_total', coalesce(round(sum(total)), 0),
    'unapproved_total', coalesce(sum(total) filter (where approval_id is null), 0),
    'lines', count(*),
    'unapproved_lines', count(*) filter (where approval_id is null))
  from l
$$;

-- ---------------------------------------------------------------- lines

create function public.save_job_line(
  p_job_id uuid, p_line_id uuid, p_kind text, p_item_id uuid, p_description text, p_unit text, p_hsn text,
  p_qty numeric, p_rate numeric, p_discount numeric, p_gst_rate numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
  v_old public.job_card_lines%rowtype;
  v_item public.items%rowtype;
  v_kind text := coalesce(p_kind, '');
  v_desc text;
  v_unit text;
  v_hsn text;
  v_qty numeric;
  v_disc numeric := coalesce(p_discount, 0);
  v_id uuid;
begin
  v := public.ws_job_for_change(p_job_id);
  if p_line_id is not null then
    select * into v_old from public.job_card_lines where id = p_line_id for update;
    if v_old.id is null or v_old.job_card_id <> v.id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    if v_old.approval_id is not null then
      raise exception 'LINE_APPROVED' using errcode = 'P0001';
    end if;
  elsif (select count(*) from public.job_card_lines where job_card_id = v.id) >= 100 then
    raise exception 'TOO_MANY_LINES' using errcode = 'P0001';
  end if;
  if v_kind not in ('part', 'labour') then
    raise exception 'INVALID_LINE' using errcode = 'P0001';
  end if;

  if p_item_id is not null then
    if v_kind <> 'part' then
      raise exception 'INVALID_LINE' using errcode = 'P0001';
    end if;
    select * into v_item from public.items where id = p_item_id;
    if v_item.id is null or v_item.business_id <> v.business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    if not v_item.active then
      raise exception 'ITEM_ARCHIVED' using errcode = 'P0001';
    end if;
    v_desc := v_item.name;
    v_unit := v_item.unit::text;
    v_hsn := public.bill_hsn(coalesce(nullif(btrim(coalesce(p_hsn, '')), ''), v_item.hsn));
  else
    v_desc := btrim(coalesce(p_description, ''));
    if v_desc = '' then
      raise exception 'INVALID_LINE' using errcode = 'P0001';
    end if;
    if char_length(v_desc) > 120 then
      raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
    end if;
    v_unit := nullif(btrim(coalesce(p_unit, '')), '');
    if v_unit is not null and not exists (
      select 1 from unnest(enum_range(null::public.stock_unit)) u where u::text = v_unit) then
      raise exception 'INVALID_LINE' using errcode = 'P0001';
    end if;
    v_hsn := public.bill_hsn(p_hsn);
  end if;
  v_qty := public.inv_qty(p_qty);
  if p_rate is null then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  perform public.inv_money(p_rate);
  if v_disc < 0 or v_disc <> round(v_disc, 2) or v_disc > round(v_qty * p_rate, 2) then
    raise exception 'INVALID_DISCOUNT' using errcode = 'P0001';
  end if;
  perform public.bill_gst_rate(p_gst_rate);

  if v_old.id is null then
    insert into public.job_card_lines (
      business_id, job_card_id, position, kind, item_id, description, unit, hsn, qty, rate, discount, gst_rate,
      created_by)
    values (
      v.business_id, v.id,
      coalesce((select max(position) from public.job_card_lines where job_card_id = v.id), 0) + 1,
      v_kind, p_item_id, v_desc, v_unit::public.stock_unit, v_hsn, v_qty, p_rate, v_disc, p_gst_rate, auth.uid())
    returning id into v_id;
  else
    update public.job_card_lines
    set kind = v_kind, item_id = p_item_id, description = v_desc, unit = v_unit::public.stock_unit, hsn = v_hsn,
        qty = v_qty, rate = p_rate, discount = v_disc, gst_rate = p_gst_rate
    where id = v_old.id;
    v_id := v_old.id;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'job.line_saved', 'job_card_line', v_id,
          case when v_old.id is null then null else to_jsonb(v_old) end,
          jsonb_build_object('job_card_id', v.id, 'kind', v_kind, 'item_id', p_item_id, 'description', v_desc,
                             'qty', v_qty, 'rate', p_rate, 'discount', v_disc, 'gst_rate', p_gst_rate));
  return v_id;
end;
$$;

-- Removing a line only lowers the bill, so approved lines may go too (audited).
create function public.remove_job_line(p_line_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.job_card_lines%rowtype;
  v public.job_cards%rowtype;
begin
  select * into l from public.job_card_lines where id = p_line_id;
  if l.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  v := public.ws_job_for_change(l.job_card_id);
  delete from public.job_card_lines where id = l.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before)
  values (v.business_id, auth.uid(), 'job.line_removed', 'job_card_line', l.id, to_jsonb(l));
end;
$$;

-- ---------------------------------------------------------------- approvals

-- Records the customer's OK of every line still waiting for it, with the estimate total at that moment.
create function public.approve_job_estimate(p_job_id uuid, p_method text, p_approved_by text, p_note text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
  v_by text := btrim(coalesce(p_approved_by, ''));
  v_total numeric;
  v_id uuid;
begin
  v := public.ws_job_for_change(p_job_id);
  if coalesce(p_method, '') not in ('in_person', 'phone', 'whatsapp') then
    raise exception 'INVALID_APPROVAL_METHOD' using errcode = 'P0001';
  end if;
  if v_by = '' then
    raise exception 'NOTE_REQUIRED' using errcode = 'P0001';
  end if;
  if char_length(v_by) > 80 then
    raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.job_card_lines where job_card_id = v.id and approval_id is null) then
    raise exception 'NOTHING_TO_APPROVE' using errcode = 'P0001';
  end if;
  v_total := (public.job_estimate(v.id)->>'grand_total')::numeric;
  insert into public.job_card_approvals (business_id, job_card_id, method, approved_by, total, note, recorded_by)
  values (v.business_id, v.id, p_method, v_by, v_total, public.bill_text(p_note, 200), auth.uid())
  returning id into v_id;
  update public.job_card_lines set approval_id = v_id where job_card_id = v.id and approval_id is null;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v.business_id, auth.uid(), 'job.approved', 'job_card', v.id,
          jsonb_build_object('approval_id', v_id, 'method', p_method, 'approved_by', v_by, 'total', v_total));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- delivery

-- Turns the job into a Phase 3b invoice (which takes item parts out of stock and records the payment), then
-- closes the job and saves the vehicle's next service. Every line must be approved by the customer.
create function public.deliver_job_card(
  p_job_id uuid, p_payment_mode text, p_payment_amount numeric, p_payment_method text, p_parts_returned boolean,
  p_next_service_on date, p_next_service_km int
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.job_cards%rowtype;
  v_reg text;
  v_lines jsonb;
  v_invoice uuid;
begin
  v := public.ws_job_for_change(p_job_id);
  if not exists (select 1 from public.job_card_lines where job_card_id = v.id) then
    raise exception 'NO_LINES' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.job_card_lines where job_card_id = v.id and approval_id is null) then
    raise exception 'UNAPPROVED_LINES' using errcode = 'P0001';
  end if;
  if p_next_service_km is not null and p_next_service_km not between 0 and 9999999 then
    raise exception 'INVALID_KM' using errcode = 'P0001';
  end if;
  select reg_no into v_reg from public.vehicles where id = v.vehicle_id;
  select jsonb_agg(jsonb_build_object(
           'item_id', l.item_id, 'description', l.description, 'unit', l.unit::text, 'hsn', l.hsn, 'qty', l.qty,
           'rate', l.rate, 'discount', l.discount, 'gst_rate', l.gst_rate) order by l.position)
  into v_lines from public.job_card_lines l where l.job_card_id = v.id;

  v_invoice := public.create_invoice(v.business_id, v.customer_id, null, v.prices_include_gst,
                                     v.number || ' · ' || v_reg, v_lines, p_payment_mode, p_payment_amount,
                                     p_payment_method);

  update public.job_cards
  set status = 'delivered', delivered_at = now(), invoice_id = v_invoice, parts_returned = coalesce(p_parts_returned, false)
  where id = v.id;
  update public.vehicles
  set next_service_on = coalesce(p_next_service_on, next_service_on),
      next_service_km = coalesce(p_next_service_km, next_service_km),
      reminded_on = case when p_next_service_on is not null then null else reminded_on end
  where id = v.vehicle_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v.business_id, auth.uid(), 'job.delivered', 'job_card', v.id,
          jsonb_build_object('invoice_id', v_invoice, 'parts_returned', coalesce(p_parts_returned, false),
                             'next_service_on', p_next_service_on, 'next_service_km', p_next_service_km));
  return v_invoice;
end;
$$;

-- ---------------------------------------------------------------- board

create or replace view public.job_board with (security_invoker = true) as
select j.*, v.reg_no, v.make, v.model, c.name as customer_name, c.phone as customer_phone,
       coalesce((select array_agg(s.name order by s.name) from public.job_card_staff js
                 join public.staff s on s.id = js.staff_id where js.job_card_id = j.id), '{}') as mechanic_names,
       coalesce((select array_agg(js.staff_id) from public.job_card_staff js where js.job_card_id = j.id), '{}')
         as mechanic_ids,
       (select count(*) from public.job_card_lines l where l.job_card_id = j.id and l.approval_id is null)::int
         as needs_ok,
       (public.job_estimate(j.id)->>'grand_total')::numeric(14, 2) as estimate_total,
       (select r.number from public.job_cards r where r.id = j.rework_of) as rework_number
from public.job_cards j
join public.vehicles v on v.id = j.vehicle_id
join public.customers c on c.id = j.customer_id;

-- ---------------------------------------------------------------- access

alter table public.job_card_approvals enable row level security;
alter table public.job_card_lines enable row level security;
create policy job_card_approvals_read on public.job_card_approvals for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy job_card_lines_read on public.job_card_lines for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

revoke all on public.job_card_approvals, public.job_card_lines from anon, authenticated;
grant select on public.job_card_approvals, public.job_card_lines, public.job_board to authenticated;

revoke execute on function public.ws_line_amounts(numeric, numeric, numeric, numeric, boolean, boolean) from public, anon;
revoke execute on function public.job_estimate(uuid) from public, anon;
revoke execute on function public.save_job_line(uuid, uuid, text, uuid, text, text, text, numeric, numeric, numeric, numeric) from public, anon;
revoke execute on function public.remove_job_line(uuid) from public, anon;
revoke execute on function public.approve_job_estimate(uuid, text, text, text) from public, anon;
revoke execute on function public.deliver_job_card(uuid, text, numeric, text, boolean, date, int) from public, anon;
-- job_estimate runs with the caller's rights (RLS on lines), so it is safe to call directly.
grant execute on function public.ws_line_amounts(numeric, numeric, numeric, numeric, boolean, boolean) to authenticated;
grant execute on function public.job_estimate(uuid) to authenticated;
grant execute on function public.save_job_line(uuid, uuid, text, uuid, text, text, text, numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.remove_job_line(uuid) to authenticated;
grant execute on function public.approve_job_estimate(uuid, text, text, text) to authenticated;
grant execute on function public.deliver_job_card(uuid, text, numeric, text, boolean, date, int) to authenticated;
