-- Phase 3b (1/3): owner-only billing settings, customers, and GST fields on items.
-- Spec: docs/superpowers/specs/2026-12-25-phase-3b-billing-design.md (parent spec §8.6, §9).

-- ---------------------------------------------------------------- checks shared by the billing RPCs

-- Optional text: trimmed, blank → null, longer than p_max → TEXT_TOO_LONG.
create function public.bill_text(p_text text, p_max int) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v is not null and char_length(v) > p_max then
    raise exception 'TEXT_TOO_LONG' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Optional GSTIN: trimmed and upper-cased, 15-character format.
create function public.bill_gstin(p_gstin text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(upper(btrim(coalesce(p_gstin, ''))), '');
begin
  if v is not null and v !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    raise exception 'GSTIN_INVALID' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Optional Indian mobile/landline: spaces, dashes and a leading +91 stripped, then exactly 10 digits.
create function public.bill_phone(p_phone text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(regexp_replace(coalesce(p_phone, ''), '[[:space:]-]', '', 'g'), '');
begin
  if v is null then
    return null;
  end if;
  if v like '+91%' then
    v := substr(v, 4);
  end if;
  if v !~ '^[0-9]{10}$' then
    raise exception 'PHONE_INVALID' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- GST rate of a line or item: the slabs since September 2025, plus 3% (gold) and 0.25% (rough stones).
create function public.bill_gst_rate(p_rate numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if p_rate is null or p_rate not in (0, 0.25, 3, 5, 18, 40) then
    raise exception 'INVALID_GST_RATE' using errcode = 'P0001';
  end if;
  return p_rate;
end;
$$;

-- Optional HSN/SAC code: 4 to 8 digits.
create function public.bill_hsn(p_hsn text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(btrim(coalesce(p_hsn, '')), '');
begin
  if v is not null and v !~ '^[0-9]{4,8}$' then
    raise exception 'HSN_INVALID' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------- billing settings on the business

-- Tidy any values typed before these checks existed, so the push can't fail on old data.
update public.businesses set gstin = nullif(upper(btrim(coalesce(gstin, ''))), ''),
                             upi_id = nullif(lower(btrim(coalesce(upi_id, ''))), '');
update public.businesses set gstin = null
where gstin is not null and gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$';
update public.businesses set upi_id = null
where upi_id is not null and (char_length(upi_id) not between 3 and 50 or upi_id !~ '^[a-z0-9._-]+@[a-z0-9._-]+$');

alter table public.businesses
  add column charge_gst boolean not null default false,
  add column invoice_phone text check (invoice_phone is null or char_length(invoice_phone) <= 20),
  add column invoice_footer text check (invoice_footer is null or char_length(invoice_footer) <= 200),
  add constraint businesses_gstin_format
    check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  add constraint businesses_upi_id_format
    check (upi_id is null or (char_length(upi_id) between 3 and 50 and upi_id ~ '^[a-z0-9._-]+@[a-z0-9._-]+$')),
  add constraint businesses_charge_gst_needs_gstin check (not charge_gst or gstin is not null);

-- Name, address, GSTIN and UPI ID now change only through save_billing_settings (owner, checked).
-- The shop-location screen keeps its direct update of lat/lng/geofence_radius_m.
revoke update (name, address, gstin, upi_id) on public.businesses from authenticated;

create function public.save_billing_settings(
  p_business_id uuid, p_name text, p_address text, p_gstin text, p_charge_gst boolean, p_upi_id text,
  p_invoice_phone text, p_invoice_footer text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.businesses%rowtype;
  v_row public.businesses%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_gstin text;
  v_upi text := nullif(lower(btrim(coalesce(p_upi_id, ''))), '');
begin
  if not public.has_role(p_business_id, '{owner}') then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  v_gstin := public.bill_gstin(p_gstin);
  if coalesce(p_charge_gst, false) and v_gstin is null then
    raise exception 'GST_NEEDS_GSTIN' using errcode = 'P0001';
  end if;
  if v_upi is not null and (char_length(v_upi) not between 3 and 50 or v_upi !~ '^[a-z0-9._-]+@[a-z0-9._-]+$') then
    raise exception 'UPI_ID_INVALID' using errcode = 'P0001';
  end if;
  select * into v_old from public.businesses where id = p_business_id for update;
  update public.businesses
  set name = v_name, address = public.bill_text(p_address, 200), gstin = v_gstin,
      charge_gst = coalesce(p_charge_gst, false), upi_id = v_upi,
      invoice_phone = public.bill_text(p_invoice_phone, 20), invoice_footer = public.bill_text(p_invoice_footer, 200)
  where id = p_business_id
  returning * into v_row;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'billing.settings_saved', 'business', p_business_id,
          jsonb_build_object('name', v_old.name, 'address', v_old.address, 'gstin', v_old.gstin,
                             'charge_gst', v_old.charge_gst, 'upi_id', v_old.upi_id,
                             'invoice_phone', v_old.invoice_phone, 'invoice_footer', v_old.invoice_footer),
          jsonb_build_object('name', v_row.name, 'address', v_row.address, 'gstin', v_row.gstin,
                             'charge_gst', v_row.charge_gst, 'upi_id', v_row.upi_id,
                             'invoice_phone', v_row.invoice_phone, 'invoice_footer', v_row.invoice_footer));
end;
$$;

-- ---------------------------------------------------------------- customers

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  phone text check (phone is null or phone ~ '^[0-9]{10}$'),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  address text check (address is null or char_length(address) <= 200),
  note text check (note is null or char_length(note) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- The phone tells same-named customers apart, so it is unique among active customers.
create unique index customers_phone_key on public.customers (business_id, phone) where active and phone is not null;
create index customers_business_idx on public.customers (business_id, active, name);
create trigger set_updated_at before update on public.customers for each row execute function public.set_updated_at();

create function public.save_customer(
  p_business_id uuid, p_customer_id uuid, p_name text, p_phone text, p_gstin text, p_address text, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.customers%rowtype;
  v_row public.customers%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text;
begin
  if p_customer_id is not null then
    select * into v_old from public.customers where id = p_customer_id for update;
    if v_old.id is null or v_old.business_id is distinct from p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end if;
  perform public.assert_access(p_business_id, '{owner,manager}', 'customers');
  if char_length(v_name) not between 2 and 80 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  v_phone := public.bill_phone(p_phone);
  if v_phone is not null and (v_old.id is null or v_old.active) and exists (
    select 1 from public.customers where business_id = p_business_id and active and phone = v_phone
      and id is distinct from p_customer_id) then
    raise exception 'PHONE_TAKEN' using errcode = 'P0001';
  end if;
  begin
    if v_old.id is null then
      insert into public.customers (business_id, name, phone, gstin, address, note)
      values (p_business_id, v_name, v_phone, public.bill_gstin(p_gstin), public.bill_text(p_address, 200),
              public.bill_text(p_note, 200))
      returning * into v_row;
    else
      update public.customers
      set name = v_name, phone = v_phone, gstin = public.bill_gstin(p_gstin),
          address = public.bill_text(p_address, 200), note = public.bill_text(p_note, 200)
      where id = v_old.id
      returning * into v_row;
    end if;
  exception when unique_violation then
    raise exception 'PHONE_TAKEN' using errcode = 'P0001';
  end;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'customer.saved', 'customer', v_row.id,
          case when v_old.id is null then null else to_jsonb(v_old) end, to_jsonb(v_row));
  return v_row.id;
end;
$$;

-- Archive (hide from lists and pickers, keep invoices) or restore a customer.
create function public.set_customer_active(p_customer_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.customers%rowtype;
  v_active boolean := coalesce(p_active, false);
begin
  select * into v from public.customers where id = p_customer_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'customers');
  if v.active = v_active then
    return;
  end if;
  if v_active and v.phone is not null and exists (
    select 1 from public.customers where business_id = v.business_id and active and phone = v.phone
      and id <> v.id) then
    raise exception 'PHONE_TAKEN' using errcode = 'P0001';
  end if;
  update public.customers set active = v_active where id = v.id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), case when v_active then 'customer.restored' else 'customer.archived' end,
          'customer', v.id, jsonb_build_object('active', v.active), jsonb_build_object('active', v_active));
end;
$$;

alter table public.customers enable row level security;
create policy customers_read on public.customers for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
revoke all on public.customers from anon, authenticated;
grant select on public.customers to authenticated;

-- ---------------------------------------------------------------- GST fields on items

alter table public.items
  add column gst_rate numeric(5, 2) not null default 0 check (gst_rate in (0, 0.25, 3, 5, 18, 40)),
  add column hsn text check (hsn is null or hsn ~ '^[0-9]{4,8}$');

-- save_item gains the two fields as trailing parameters with defaults, so older callers keep working.
drop function public.save_item(uuid, uuid, text, uuid, public.stock_unit, text, numeric, numeric, numeric, numeric);
create function public.save_item(
  p_business_id uuid, p_item_id uuid, p_name text, p_category_id uuid, p_unit public.stock_unit,
  p_sku text, p_cost_price numeric, p_sale_price numeric, p_reorder_level numeric, p_opening_qty numeric,
  p_gst_rate numeric default 0, p_hsn text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.items%rowtype;
  v_row public.items%rowtype;
  v_name text;
  v_sku text := nullif(btrim(coalesce(p_sku, '')), '');
  v_reorder numeric := coalesce(p_reorder_level, 0);
  v_unit public.stock_unit := coalesce(p_unit, 'pcs');
  v_rate numeric;
  v_hsn text;
begin
  if p_item_id is not null then
    select * into v_old from public.items where id = p_item_id for update;
    if v_old.id is null or v_old.business_id is distinct from p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
  end if;
  perform public.assert_access(p_business_id, '{owner,manager}', 'inventory');
  v_name := public.inv_name(p_name, 80);
  if v_sku is not null and char_length(v_sku) > 40 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.item_categories where id = p_category_id and business_id = p_business_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.inv_money(p_cost_price);
  perform public.inv_money(p_sale_price);
  if v_reorder < 0 or v_reorder > 1000000 or v_reorder <> round(v_reorder, 3) then
    raise exception 'INVALID_QTY' using errcode = 'P0001';
  end if;
  v_rate := public.bill_gst_rate(coalesce(p_gst_rate, 0));
  v_hsn := public.bill_hsn(p_hsn);
  if v_old.id is null or v_old.active then
    perform public.inv_name_taken(p_business_id, p_item_id, v_name, v_sku);
  end if;

  if v_old.id is not null then
    if v_old.unit <> v_unit and exists (select 1 from public.stock_movements where item_id = v_old.id) then
      raise exception 'UNIT_LOCKED' using errcode = 'P0001';
    end if;
    update public.items
    set name = v_name, category_id = p_category_id, unit = v_unit, sku = v_sku, cost_price = p_cost_price,
        sale_price = p_sale_price, reorder_level = v_reorder, gst_rate = v_rate, hsn = v_hsn
    where id = v_old.id
    returning * into v_row;
  else
    insert into public.items (business_id, name, category_id, unit, sku, cost_price, sale_price, reorder_level,
                              gst_rate, hsn)
    values (p_business_id, v_name, p_category_id, v_unit, v_sku, p_cost_price, p_sale_price, v_reorder,
            v_rate, v_hsn)
    returning * into v_row;
    if coalesce(p_opening_qty, 0) <> 0 then
      insert into public.stock_movements (business_id, item_id, qty, kind, note, created_by)
      values (p_business_id, v_row.id, public.inv_qty(p_opening_qty), 'stock_in', 'Opening stock', auth.uid());
    end if;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (p_business_id, auth.uid(), 'item.saved', 'item', v_row.id,
          case when v_old.id is null then null else to_jsonb(v_old) end, to_jsonb(v_row));
  return v_row.id;
end;
$$;

-- ---------------------------------------------------------------- grants

revoke execute on function public.bill_text(text, int) from public, anon, authenticated;
revoke execute on function public.bill_gstin(text) from public, anon, authenticated;
revoke execute on function public.bill_phone(text) from public, anon, authenticated;
revoke execute on function public.bill_gst_rate(numeric) from public, anon, authenticated;
revoke execute on function public.bill_hsn(text) from public, anon, authenticated;
revoke execute on function public.save_billing_settings(uuid, text, text, text, boolean, text, text, text) from public, anon;
revoke execute on function public.save_customer(uuid, uuid, text, text, text, text, text) from public, anon;
revoke execute on function public.set_customer_active(uuid, boolean) from public, anon;
revoke execute on function public.save_item(uuid, uuid, text, uuid, public.stock_unit, text, numeric, numeric, numeric, numeric, numeric, text) from public, anon;
grant execute on function public.save_billing_settings(uuid, text, text, text, boolean, text, text, text) to authenticated;
grant execute on function public.save_customer(uuid, uuid, text, text, text, text, text) to authenticated;
grant execute on function public.set_customer_active(uuid, boolean) to authenticated;
grant execute on function public.save_item(uuid, uuid, text, uuid, public.stock_unit, text, numeric, numeric, numeric, numeric, numeric, text) to authenticated;
