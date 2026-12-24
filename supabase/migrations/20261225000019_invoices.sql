-- Phase 3b (2/3): invoices with gap-free numbers and simple GST, payments with undo, cancel with stock reversal.
-- Spec: docs/superpowers/specs/2026-12-25-phase-3b-billing-design.md. The tax math mirrors
-- packages/shared/src/billing.ts; both are checked against packages/shared/src/billing-vectors.ts.

-- Indian financial year (April–March) of a date: 2027-03-31 → '2026-27'.
create function public.fy_label(p_date date) returns text
language sql immutable set search_path = '' as $$
  select s::text || '-' || lpad(((s + 1) % 100)::text, 2, '0')
  from (select case when extract(month from p_date) >= 4 then extract(year from p_date)::int
                    else extract(year from p_date)::int - 1 end as s) y
$$;

-- ---------------------------------------------------------------- tables

-- The next number per business and financial year. Locked and bumped inside create_invoice, so numbers are
-- gap-free (a failed save rolls back with it) and never reused. No client access at all.
create table public.invoice_counters (
  business_id uuid not null references public.businesses (id) on delete cascade,
  fy text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  next_no int not null default 1 check (next_no between 1 and 1000000000),
  primary key (business_id, fy)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  number text not null,
  fy text not null,
  seq int not null,
  invoice_date date not null,
  customer_id uuid references public.customers (id),
  -- Snapshots taken at save, so later edits never change a saved invoice or its PDF.
  customer_name text,
  customer_phone text,
  customer_gstin text,
  customer_address text,
  biz_name text not null,
  biz_address text,
  biz_gstin text,
  biz_phone text,
  biz_footer text,
  charge_gst boolean not null,
  prices_include_gst boolean not null,
  subtotal numeric(14, 2) not null,
  cgst numeric(14, 2) not null,
  sgst numeric(14, 2) not null,
  round_off numeric(4, 2) not null check (round_off between -0.5 and 0.5),
  grand_total numeric(14, 2) not null check (grand_total between 0 and 10000000),
  paid_amount numeric(14, 2) not null default 0 check (paid_amount >= 0),
  balance_due numeric(14, 2) not null check (balance_due >= 0),
  note text check (note is null or char_length(note) <= 200),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  cancelled_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index invoices_number_key on public.invoices (business_id, number);
create index invoices_business_idx on public.invoices (business_id, invoice_date desc, created_at desc);
create index invoices_customer_idx on public.invoices (customer_id) where customer_id is not null;

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  position int not null,
  item_id uuid references public.items (id),
  description text not null,
  unit public.stock_unit,
  hsn text,
  qty numeric(12, 3) not null check (qty > 0),
  rate numeric(12, 2) not null check (rate >= 0),
  discount numeric(14, 2) not null default 0 check (discount >= 0),
  gst_rate numeric(5, 2) not null,
  taxable numeric(14, 2) not null,
  cgst numeric(14, 2) not null,
  sgst numeric(14, 2) not null,
  line_total numeric(14, 2) not null,
  movement_id uuid unique references public.stock_movements (id),
  unique (invoice_id, position)
);
create index invoice_lines_item_idx on public.invoice_lines (item_id) where item_id is not null;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  customer_id uuid references public.customers (id),
  amount numeric(14, 2) not null check (amount > 0),
  method text not null check (method in ('cash', 'upi', 'bank')),
  paid_on date not null,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- A payment is never deleted: undoing it fills these three.
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_reason text check (void_reason is null or char_length(void_reason) <= 200)
);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_business_idx on public.payments (business_id, paid_on);
create index payments_customer_idx on public.payments (customer_id) where customer_id is not null;

alter table public.stock_movements add column invoice_id uuid references public.invoices (id);
create index stock_movements_invoice_idx on public.stock_movements (invoice_id) where invoice_id is not null;

-- What each customer owes: the balance of their active invoices. Read with the caller's rights (RLS applies).
create view public.customer_dues with (security_invoker = true) as
select c.*,
       coalesce((select sum(i.balance_due) from public.invoices i
                 where i.customer_id = c.id and i.status = 'active'), 0)::numeric(14, 2) as due
from public.customers c;

-- ---------------------------------------------------------------- create

-- p_lines: [{"item_id": uuid|null, "description": text|null, "unit": text|null, "hsn": text|null,
--            "qty": n, "rate": n, "discount": n, "gst_rate": n}, …], 1 to 100.
-- p_payment_mode: 'full' (grand total), 'part' (p_payment_amount) or 'none'. A walk-in (no customer) must be 'full'.
create function public.create_invoice(
  p_business_id uuid, p_customer_id uuid, p_invoice_date date, p_prices_include_gst boolean, p_note text,
  p_lines jsonb, p_payment_mode text, p_payment_amount numeric, p_payment_method text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_biz public.businesses%rowtype;
  v_cust public.customers%rowtype;
  v_today date;
  v_date date;
  v_last date;
  v_count int;
  v_include boolean := coalesce(p_prices_include_gst, true);
  v_line jsonb;
  v_item public.items%rowtype;
  v_lines jsonb := '[]'::jsonb;
  v_desc text;
  v_unit text;
  v_hsn text;
  v_qty numeric;
  v_rate numeric;
  v_disc numeric;
  v_r numeric;
  v_gross numeric;
  v_taxable numeric;
  v_cgst numeric;
  v_total numeric;
  s_taxable numeric := 0;
  s_cgst numeric := 0;
  s_total numeric := 0;
  v_grand numeric;
  v_mode text := coalesce(p_payment_mode, '');
  v_method text := coalesce(p_payment_method, 'cash');
  v_pay numeric;
  v_note text;
  v_fy text;
  v_seq int;
  v_number text;
  v_id uuid;
  v_move uuid;
  v_pos int := 0;
  l jsonb;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'invoices');
  -- One invoice at a time per business: keeps numbers in date order and the date check honest.
  perform pg_advisory_xact_lock(hashtext('invoice:' || p_business_id::text));
  select * into v_biz from public.businesses where id = p_business_id;

  if p_customer_id is not null then
    select * into v_cust from public.customers where id = p_customer_id;
    if v_cust.id is null or v_cust.business_id <> p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    if not v_cust.active then
      raise exception 'CUSTOMER_ARCHIVED' using errcode = 'P0001';
    end if;
  end if;

  v_today := public.local_today(p_business_id);
  v_date := coalesce(p_invoice_date, v_today);
  if v_date > v_today then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  select max(invoice_date) into v_last from public.invoices where business_id = p_business_id;
  if v_last is not null and v_date < v_last then
    raise exception 'DATE_BEFORE_LAST_INVOICE' using errcode = 'P0001';
  end if;

  v_count := case when jsonb_typeof(p_lines) = 'array' then jsonb_array_length(p_lines) else 0 end;
  if v_count = 0 or v_count > 100 then
    raise exception 'NO_LINES' using errcode = 'P0001';
  end if;

  -- Validate and price every line before a number is taken.
  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_item := null;
    if nullif(v_line->>'item_id', '') is not null then
      select * into v_item from public.items where id = (v_line->>'item_id')::uuid for update;
      if v_item.id is null or v_item.business_id <> p_business_id then
        raise exception 'NOT_ALLOWED' using errcode = 'P0001';
      end if;
      if not v_item.active then
        raise exception 'ITEM_ARCHIVED' using errcode = 'P0001';
      end if;
      v_desc := v_item.name;
      v_unit := v_item.unit::text;
      v_hsn := public.bill_hsn(coalesce(nullif(btrim(coalesce(v_line->>'hsn', '')), ''), v_item.hsn));
    else
      v_desc := btrim(coalesce(v_line->>'description', ''));
      if v_desc = '' then
        raise exception 'INVALID_LINE' using errcode = 'P0001';
      end if;
      if char_length(v_desc) > 120 then
        raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
      end if;
      v_unit := nullif(btrim(coalesce(v_line->>'unit', '')), '');
      if v_unit is not null and not exists (
        select 1 from unnest(enum_range(null::public.stock_unit)) u where u::text = v_unit) then
        raise exception 'INVALID_LINE' using errcode = 'P0001';
      end if;
      v_hsn := public.bill_hsn(v_line->>'hsn');
    end if;

    v_qty := public.inv_qty((v_line->>'qty')::numeric);
    v_rate := (v_line->>'rate')::numeric;
    if v_rate is null then
      raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
    end if;
    perform public.inv_money(v_rate);
    v_disc := coalesce((v_line->>'discount')::numeric, 0);
    v_gross := round(v_qty * v_rate, 2);
    if v_disc < 0 or v_disc <> round(v_disc, 2) or v_disc > v_gross then
      raise exception 'INVALID_DISCOUNT' using errcode = 'P0001';
    end if;
    v_gross := v_gross - v_disc;
    v_r := public.bill_gst_rate(coalesce((v_line->>'gst_rate')::numeric, 0));
    if not v_biz.charge_gst then
      v_r := 0;
    end if;

    if v_r = 0 then
      v_cgst := 0;
      v_taxable := v_gross;
      v_total := v_gross;
    elsif v_include then
      v_cgst := round(v_gross * v_r / (2 * (100 + v_r)), 2);
      v_taxable := v_gross - 2 * v_cgst;
      v_total := v_gross;
    else
      v_cgst := round(v_gross * v_r / 200, 2);
      v_taxable := v_gross;
      v_total := v_gross + 2 * v_cgst;
    end if;
    s_taxable := s_taxable + v_taxable;
    s_cgst := s_cgst + v_cgst;
    s_total := s_total + v_total;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'item_id', v_item.id, 'description', v_desc, 'unit', v_unit, 'hsn', v_hsn, 'qty', v_qty, 'rate', v_rate,
      'discount', v_disc, 'gst_rate', v_r, 'taxable', v_taxable, 'cgst', v_cgst, 'line_total', v_total));
  end loop;

  v_grand := round(s_total);
  if v_grand > 10000000 then
    raise exception 'INVOICE_TOO_LARGE' using errcode = 'P0001';
  end if;

  if v_mode not in ('full', 'part', 'none') or v_method not in ('cash', 'upi', 'bank') then
    raise exception 'INVALID_PAYMENT_MODE' using errcode = 'P0001';
  end if;
  if p_customer_id is null and v_mode <> 'full' then
    raise exception 'WALK_IN_MUST_PAY' using errcode = 'P0001';
  end if;
  if v_mode = 'full' then
    v_pay := v_grand;
  elsif v_mode = 'part' then
    v_pay := p_payment_amount;
    if v_pay is null or v_pay <= 0 or v_pay <> round(v_pay, 2) then
      raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
    end if;
    if v_pay > v_grand then
      raise exception 'PAYMENT_TOO_LARGE' using errcode = 'P0001';
    end if;
  else
    v_pay := 0;
  end if;
  v_note := public.bill_text(p_note, 200);

  -- Take the number.
  v_fy := public.fy_label(v_date);
  insert into public.invoice_counters (business_id, fy) values (p_business_id, v_fy) on conflict do nothing;
  select next_no into v_seq from public.invoice_counters where business_id = p_business_id and fy = v_fy for update;
  update public.invoice_counters set next_no = v_seq + 1 where business_id = p_business_id and fy = v_fy;
  v_number := 'INV/' || v_fy || '/' || case when v_seq < 1000 then lpad(v_seq::text, 4, '0') else v_seq::text end;

  insert into public.invoices (
    business_id, number, fy, seq, invoice_date, customer_id, customer_name, customer_phone, customer_gstin,
    customer_address, biz_name, biz_address, biz_gstin, biz_phone, biz_footer, charge_gst, prices_include_gst,
    subtotal, cgst, sgst, round_off, grand_total, paid_amount, balance_due, note, created_by)
  values (
    p_business_id, v_number, v_fy, v_seq, v_date, v_cust.id, v_cust.name, v_cust.phone, v_cust.gstin,
    v_cust.address, v_biz.name, v_biz.address, v_biz.gstin, v_biz.invoice_phone, v_biz.invoice_footer,
    v_biz.charge_gst, v_include, s_taxable, s_cgst, s_cgst, v_grand - s_total, v_grand, v_pay, v_grand - v_pay,
    v_note, auth.uid())
  returning id into v_id;

  for l in select value from jsonb_array_elements(v_lines) loop
    v_pos := v_pos + 1;
    v_move := null;
    if l->>'item_id' is not null then
      insert into public.stock_movements (business_id, item_id, qty, kind, note, invoice_id, created_by)
      values (p_business_id, (l->>'item_id')::uuid, -(l->>'qty')::numeric, 'invoice', v_number, v_id, auth.uid())
      returning id into v_move;
    end if;
    insert into public.invoice_lines (
      business_id, invoice_id, position, item_id, description, unit, hsn, qty, rate, discount, gst_rate,
      taxable, cgst, sgst, line_total, movement_id)
    values (
      p_business_id, v_id, v_pos, (l->>'item_id')::uuid, l->>'description', (l->>'unit')::public.stock_unit,
      l->>'hsn', (l->>'qty')::numeric, (l->>'rate')::numeric, (l->>'discount')::numeric,
      (l->>'gst_rate')::numeric, (l->>'taxable')::numeric, (l->>'cgst')::numeric, (l->>'cgst')::numeric,
      (l->>'line_total')::numeric, v_move);
  end loop;

  if v_pay > 0 then
    insert into public.payments (business_id, invoice_id, customer_id, amount, method, paid_on, created_by)
    values (p_business_id, v_id, v_cust.id, v_pay, v_method, v_date, auth.uid());
  end if;

  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'invoice.created', 'invoice', v_id,
          jsonb_build_object('number', v_number, 'invoice_date', v_date, 'customer_id', v_cust.id,
                             'grand_total', v_grand, 'paid', v_pay, 'method', v_method, 'lines', v_lines));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- payments

-- The invoice a payment change is for, locked; refuses other businesses and non-managers.
create function public.bill_invoice_for_change(p_invoice_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare
  v public.invoices%rowtype;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'invoices');
  return v;
end;
$$;

create function public.add_payment(
  p_invoice_id uuid, p_amount numeric, p_method text, p_paid_on date, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.invoices%rowtype;
  v_on date;
  v_id uuid;
begin
  v := public.bill_invoice_for_change(p_invoice_id);
  if v.status = 'cancelled' then
    raise exception 'INVOICE_CANCELLED' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  if coalesce(p_method, '') not in ('cash', 'upi', 'bank') then
    raise exception 'INVALID_PAYMENT_MODE' using errcode = 'P0001';
  end if;
  if p_amount > v.balance_due then
    raise exception 'PAYMENT_TOO_LARGE' using errcode = 'P0001';
  end if;
  v_on := coalesce(p_paid_on, public.local_today(v.business_id));
  if v_on > public.local_today(v.business_id) then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  if v_on < v.invoice_date then
    raise exception 'PAYMENT_BEFORE_INVOICE' using errcode = 'P0001';
  end if;
  insert into public.payments (business_id, invoice_id, customer_id, amount, method, paid_on, note, created_by)
  values (v.business_id, v.id, v.customer_id, p_amount, p_method, v_on, public.bill_text(p_note, 200), auth.uid())
  returning id into v_id;
  update public.invoices set paid_amount = paid_amount + p_amount, balance_due = balance_due - p_amount
  where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (v.business_id, auth.uid(), 'payment.added', 'payment', v_id,
          jsonb_build_object('invoice_id', v.id, 'amount', p_amount, 'method', p_method, 'paid_on', v_on));
  return v_id;
end;
$$;

-- Undo a payment (the row stays, marked voided). Walk-in invoices can't: cancel the invoice instead.
create function public.void_payment(p_payment_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments%rowtype;
  v public.invoices%rowtype;
  v_reason text;
begin
  select * into p from public.payments where id = p_payment_id;
  if p.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  v := public.bill_invoice_for_change(p.invoice_id);
  select * into p from public.payments where id = p_payment_id for update;
  v_reason := public.require_note(p_reason);
  if p.voided_at is not null then
    raise exception 'ALREADY_VOIDED' using errcode = 'P0001';
  end if;
  if v.customer_id is null then
    raise exception 'WALK_IN_NO_UNDO' using errcode = 'P0001';
  end if;
  if v.status = 'cancelled' then
    raise exception 'INVOICE_CANCELLED' using errcode = 'P0001';
  end if;
  update public.payments set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason where id = p.id;
  update public.invoices set paid_amount = paid_amount - p.amount, balance_due = balance_due + p.amount
  where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'payment.voided', 'payment', p.id,
          jsonb_build_object('amount', p.amount, 'method', p.method),
          jsonb_build_object('reason', v_reason));
end;
$$;

-- ---------------------------------------------------------------- cancel

-- Cancels an invoice (the number stays used): puts every item line back into stock with one reversal each.
-- An invoice with a customer must have no active payments (refunds are explicit); a walk-in's payments are
-- voided here with the cancel reason, so it never sits with money owed and nobody to collect from.
create function public.cancel_invoice(p_invoice_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.invoices%rowtype;
  v_reason text;
  v_move record;
begin
  v := public.bill_invoice_for_change(p_invoice_id);
  v_reason := public.require_note(p_reason);
  if v.status = 'cancelled' then
    raise exception 'ALREADY_CANCELLED' using errcode = 'P0001';
  end if;
  if v.customer_id is not null then
    if exists (select 1 from public.payments where invoice_id = v.id and voided_at is null) then
      raise exception 'INVOICE_HAS_PAYMENTS' using errcode = 'P0001';
    end if;
  else
    update public.payments set voided_at = now(), voided_by = auth.uid(), void_reason = v_reason
    where invoice_id = v.id and voided_at is null;
  end if;
  for v_move in
    select m.* from public.stock_movements m join public.invoice_lines l on l.movement_id = m.id
    where l.invoice_id = v.id order by l.position
  loop
    insert into public.stock_movements (business_id, item_id, qty, kind, note, reverses_id, created_by)
    values (v.business_id, v_move.item_id, -v_move.qty, 'reversal', v_reason, v_move.id, auth.uid());
  end loop;
  update public.invoices
  set status = 'cancelled', cancel_reason = v_reason, cancelled_at = now(), paid_amount = 0, balance_due = 0
  where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'invoice.cancelled', 'invoice', v.id,
          jsonb_build_object('status', v.status, 'paid_amount', v.paid_amount),
          jsonb_build_object('status', 'cancelled', 'reason', v_reason));
end;
$$;

-- ---------------------------------------------------------------- next number

-- Owner only: where this year's numbering starts, for a shop moving from paper or another app mid-year.
-- Only while the business has no invoice in the current financial year.
create function public.set_next_invoice_number(p_business_id uuid, p_next int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_fy text;
begin
  if not public.has_role(p_business_id, '{owner}') then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_next is null or p_next not between 1 and 999999 then
    raise exception 'INVALID_NUMBER' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('invoice:' || p_business_id::text));
  v_fy := public.fy_label(public.local_today(p_business_id));
  if exists (select 1 from public.invoices where business_id = p_business_id and fy = v_fy) then
    raise exception 'INVOICES_EXIST' using errcode = 'P0001';
  end if;
  insert into public.invoice_counters (business_id, fy, next_no) values (p_business_id, v_fy, p_next)
  on conflict (business_id, fy) do update set next_no = excluded.next_no;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'billing.next_number_set', 'business', p_business_id,
          jsonb_build_object('fy', v_fy, 'next', p_next));
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.invoice_counters enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.payments enable row level security;
create policy invoices_read on public.invoices for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy invoice_lines_read on public.invoice_lines for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy payments_read on public.payments for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

revoke all on public.invoice_counters, public.invoices, public.invoice_lines, public.payments, public.customer_dues
  from anon, authenticated;
grant select on public.invoices, public.invoice_lines, public.payments, public.customer_dues to authenticated;

revoke execute on function public.fy_label(date) from public, anon;
revoke execute on function public.bill_invoice_for_change(uuid) from public, anon, authenticated;
revoke execute on function public.create_invoice(uuid, uuid, date, boolean, text, jsonb, text, numeric, text) from public, anon;
revoke execute on function public.add_payment(uuid, numeric, text, date, text) from public, anon;
revoke execute on function public.void_payment(uuid, text) from public, anon;
revoke execute on function public.cancel_invoice(uuid, text) from public, anon;
revoke execute on function public.set_next_invoice_number(uuid, int) from public, anon;
grant execute on function public.fy_label(date) to authenticated;
grant execute on function public.create_invoice(uuid, uuid, date, boolean, text, jsonb, text, numeric, text) to authenticated;
grant execute on function public.add_payment(uuid, numeric, text, date, text) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.cancel_invoice(uuid, text) to authenticated;
grant execute on function public.set_next_invoice_number(uuid, int) to authenticated;
