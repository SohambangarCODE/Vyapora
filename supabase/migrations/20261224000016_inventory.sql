-- Phase 3a: items, categories, suppliers and an insert-only stock ledger.
-- Spec: docs/superpowers/specs/2026-12-24-phase-3a-inventory-design.md (parent spec §8.5, §9).

create type public.stock_unit as enum ('pcs', 'kg', 'g', 'l', 'ml', 'm', 'box', 'pack', 'set', 'pair');
create type public.stock_move_kind as enum (
  'purchase', 'stock_in',                                    -- in
  'used', 'sold', 'damaged', 'lost', 'returned_to_supplier', -- out
  'adjustment', 'reversal',                                  -- either sign
  'invoice', 'job'                                           -- reserved for Phases 3b and 4
);

-- ---------------------------------------------------------------- tables

create table public.item_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index item_categories_name_key on public.item_categories (business_id, lower(name));

create table public.items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  category_id uuid references public.item_categories (id) on delete restrict,
  unit public.stock_unit not null default 'pcs',
  sku text check (sku is null or char_length(sku) between 1 and 40),
  cost_price numeric(12, 2) check (cost_price is null or cost_price between 0 and 1000000),
  sale_price numeric(12, 2) check (sale_price is null or sale_price between 0 and 1000000),
  reorder_level numeric(12, 3) not null default 0 check (reorder_level between 0 and 1000000),
  -- The sum of this item's stock_movements, kept by the stock_movements_apply trigger. Never written directly.
  stock_qty numeric(12, 3) not null default 0,
  is_low boolean generated always as ((reorder_level > 0 and stock_qty <= reorder_level) or stock_qty < 0) stored,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index items_name_key on public.items (business_id, lower(name)) where active;
create unique index items_sku_key on public.items (business_id, lower(sku)) where active and sku is not null;
create index items_business_idx on public.items (business_id, active, name);
create trigger set_updated_at before update on public.items for each row execute function public.set_updated_at();

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  phone text check (phone is null or char_length(phone) <= 20),
  gstin text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  note text check (note is null or char_length(note) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index suppliers_name_key on public.suppliers (business_id, lower(name));
create trigger set_updated_at before update on public.suppliers for each row execute function public.set_updated_at();

-- Every stock change, forever. Insert-only: clients have no insert/update/delete rights, and no RPC edits a
-- row. A mistake is fixed by a new 'reversal' row pointing at it (at most one per row).
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  qty numeric(12, 3) not null check (qty <> 0),
  kind public.stock_move_kind not null,
  note text check (note is null or char_length(note) <= 200),
  unit_cost numeric(12, 2) check (unit_cost is null or unit_cost >= 0),
  supplier_id uuid references public.suppliers (id) on delete restrict,
  purchase_id uuid, -- FK to purchases added with the purchase tables
  reverses_id uuid unique references public.stock_movements (id) on delete restrict,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_movements_item_idx on public.stock_movements (item_id, created_at desc);
create index stock_movements_business_idx on public.stock_movements (business_id, created_at desc);
create index stock_movements_supplier_idx on public.stock_movements (supplier_id) where supplier_id is not null;

create function public.stock_movements_apply() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.items set stock_qty = stock_qty + new.qty where id = new.item_id;
  return new;
end;
$$;
create trigger stock_movements_apply after insert on public.stock_movements
for each row execute function public.stock_movements_apply();

-- ---------------------------------------------------------------- checks

-- A quantity typed by a person: above 0, at most 1,000,000, at most 3 decimals.
create function public.inv_qty(p_qty numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if p_qty is null or p_qty <= 0 or p_qty > 1000000 or p_qty <> round(p_qty, 3) then
    raise exception 'INVALID_QTY' using errcode = 'P0001';
  end if;
  return p_qty;
end;
$$;

-- An optional rupee price: 0 to ₹10,00,000, at most 2 decimals.
create function public.inv_money(p_amount numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
begin
  if p_amount is not null and (p_amount < 0 or p_amount > 1000000 or p_amount <> round(p_amount, 2)) then
    raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
  end if;
  return p_amount;
end;
$$;

create function public.inv_name(p_name text, p_max int) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(coalesce(p_name, ''));
begin
  if char_length(v) not between 1 and p_max then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- The item a stock change is for, locked; refuses other businesses, non-managers and archived items.
create function public.inv_item_for_change(p_item_id uuid) returns public.items
language plpgsql security definer set search_path = '' as $$
declare
  v public.items%rowtype;
begin
  select * into v from public.items where id = p_item_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'inventory');
  if not v.active then
    raise exception 'ITEM_ARCHIVED' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

create function public.inv_name_taken(p_business_id uuid, p_item_id uuid, p_name text, p_sku text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from public.items where business_id = p_business_id and active
             and lower(name) = lower(p_name) and id is distinct from p_item_id) then
    raise exception 'ITEM_NAME_TAKEN' using errcode = 'P0001';
  end if;
  if p_sku is not null and exists (select 1 from public.items where business_id = p_business_id and active
             and lower(sku) = lower(p_sku) and id is distinct from p_item_id) then
    raise exception 'SKU_TAKEN' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------------------------------------------------------------- items and categories

-- Creates (p_item_id null) or updates an item. On create, an opening quantity becomes a stock_in movement.
create function public.save_item(
  p_business_id uuid, p_item_id uuid, p_name text, p_category_id uuid, p_unit public.stock_unit,
  p_sku text, p_cost_price numeric, p_sale_price numeric, p_reorder_level numeric, p_opening_qty numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.items%rowtype;
  v_row public.items%rowtype;
  v_name text;
  v_sku text := nullif(btrim(coalesce(p_sku, '')), '');
  v_reorder numeric := coalesce(p_reorder_level, 0);
  v_unit public.stock_unit := coalesce(p_unit, 'pcs');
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
  if v_old.id is null or v_old.active then
    perform public.inv_name_taken(p_business_id, p_item_id, v_name, v_sku);
  end if;

  if v_old.id is not null then
    if v_old.unit <> v_unit and exists (select 1 from public.stock_movements where item_id = v_old.id) then
      raise exception 'UNIT_LOCKED' using errcode = 'P0001';
    end if;
    update public.items
    set name = v_name, category_id = p_category_id, unit = v_unit, sku = v_sku, cost_price = p_cost_price,
        sale_price = p_sale_price, reorder_level = v_reorder
    where id = v_old.id
    returning * into v_row;
  else
    insert into public.items (business_id, name, category_id, unit, sku, cost_price, sale_price, reorder_level)
    values (p_business_id, v_name, p_category_id, v_unit, v_sku, p_cost_price, p_sale_price, v_reorder)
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

-- Archive (hide from lists and pickers, keep history) or restore an item.
create function public.set_item_active(p_item_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.items%rowtype;
begin
  select * into v from public.items where id = p_item_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'inventory');
  if v.active = coalesce(p_active, false) then
    return;
  end if;
  if p_active then
    perform public.inv_name_taken(v.business_id, v.id, v.name, v.sku);
  end if;
  update public.items set active = coalesce(p_active, false) where id = p_item_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), case when p_active then 'item.restored' else 'item.archived' end, 'item',
          p_item_id, jsonb_build_object('active', v.active), jsonb_build_object('active', coalesce(p_active, false)));
end;
$$;

create function public.save_category(p_business_id uuid, p_category_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_id uuid;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'inventory');
  if p_category_id is not null and not exists (
    select 1 from public.item_categories where id = p_category_id and business_id = p_business_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  v_name := public.inv_name(p_name, 60);
  if exists (select 1 from public.item_categories where business_id = p_business_id
             and lower(name) = lower(v_name) and id is distinct from p_category_id) then
    raise exception 'CATEGORY_NAME_TAKEN' using errcode = 'P0001';
  end if;
  if p_category_id is null then
    insert into public.item_categories (business_id, name) values (p_business_id, v_name) returning id into v_id;
  else
    update public.item_categories set name = v_name where id = p_category_id returning id into v_id;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'category.saved', 'item_category', v_id, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

create function public.delete_category(p_category_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.item_categories%rowtype;
begin
  select * into v from public.item_categories where id = p_category_id;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'inventory');
  if exists (select 1 from public.items where category_id = p_category_id) then
    raise exception 'CATEGORY_IN_USE' using errcode = 'P0001';
  end if;
  delete from public.item_categories where id = p_category_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before)
  values (v.business_id, auth.uid(), 'category.deleted', 'item_category', p_category_id, to_jsonb(v));
end;
$$;

-- ---------------------------------------------------------------- suppliers

create function public.save_supplier(
  p_business_id uuid, p_supplier_id uuid, p_name text, p_phone text, p_gstin text, p_note text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_gstin text := nullif(upper(btrim(coalesce(p_gstin, ''))), '');
  v_row public.suppliers%rowtype;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'inventory');
  if p_supplier_id is not null and not exists (
    select 1 from public.suppliers where id = p_supplier_id and business_id = p_business_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  v_name := public.inv_name(p_name, 80);
  if v_gstin is not null and v_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    raise exception 'GSTIN_INVALID' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.suppliers where business_id = p_business_id
             and lower(name) = lower(v_name) and id is distinct from p_supplier_id) then
    raise exception 'SUPPLIER_NAME_TAKEN' using errcode = 'P0001';
  end if;
  if p_supplier_id is null then
    insert into public.suppliers (business_id, name, phone, gstin, note)
    values (p_business_id, v_name, nullif(btrim(coalesce(p_phone, '')), ''), v_gstin,
            nullif(btrim(coalesce(p_note, '')), ''))
    returning * into v_row;
  else
    update public.suppliers
    set name = v_name, phone = nullif(btrim(coalesce(p_phone, '')), ''), gstin = v_gstin,
        note = nullif(btrim(coalesce(p_note, '')), '')
    where id = p_supplier_id
    returning * into v_row;
  end if;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'supplier.saved', 'supplier', v_row.id, to_jsonb(v_row));
  return v_row.id;
end;
$$;

create function public.set_supplier_active(p_supplier_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.suppliers%rowtype;
begin
  select * into v from public.suppliers where id = p_supplier_id;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'inventory');
  update public.suppliers set active = coalesce(p_active, false) where id = p_supplier_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), case when p_active then 'supplier.restored' else 'supplier.archived' end,
          'supplier', p_supplier_id, jsonb_build_object('active', v.active),
          jsonb_build_object('active', coalesce(p_active, false)));
end;
$$;

-- ---------------------------------------------------------------- stock changes

-- Stock received outside a purchase (a gift, a top-up). A unit cost above 0 becomes the item's cost price.
create function public.stock_in(p_item_id uuid, p_qty numeric, p_unit_cost numeric, p_supplier_id uuid, p_note text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.items%rowtype := public.inv_item_for_change(p_item_id);
  v_id uuid;
begin
  perform public.inv_qty(p_qty);
  perform public.inv_money(p_unit_cost);
  if p_supplier_id is not null and not exists (
    select 1 from public.suppliers where id = p_supplier_id and business_id = v.business_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  insert into public.stock_movements (business_id, item_id, qty, kind, note, unit_cost, supplier_id, created_by)
  values (v.business_id, v.id, p_qty, 'stock_in', nullif(btrim(coalesce(p_note, '')), ''), p_unit_cost,
          p_supplier_id, auth.uid())
  returning id into v_id;
  if p_unit_cost > 0 then
    update public.items set cost_price = p_unit_cost where id = v.id;
  end if;
  return v_id;
end;
$$;

create function public.stock_out(p_item_id uuid, p_qty numeric, p_kind public.stock_move_kind, p_note text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.items%rowtype := public.inv_item_for_change(p_item_id);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  if p_kind is null or p_kind not in ('used', 'sold', 'damaged', 'lost', 'returned_to_supplier') then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  if p_kind in ('damaged', 'lost') then
    v_note := public.require_note(p_note);
  end if;
  perform public.inv_qty(p_qty);
  insert into public.stock_movements (business_id, item_id, qty, kind, note, created_by)
  values (v.business_id, v.id, -p_qty, p_kind, v_note, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- After a physical count: records counted − current stock as an adjustment (nothing when they match).
-- The item row is locked first, so a change landing at the same time can't skew the difference.
create function public.count_stock(p_item_id uuid, p_counted numeric, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.items%rowtype := public.inv_item_for_change(p_item_id);
  v_note text := public.require_note(p_note);
  v_diff numeric;
  v_id uuid;
begin
  if p_counted is null or p_counted < 0 or p_counted > 1000000 or p_counted <> round(p_counted, 3) then
    raise exception 'INVALID_QTY' using errcode = 'P0001';
  end if;
  v_diff := p_counted - v.stock_qty;
  if v_diff = 0 then
    return null;
  end if;
  insert into public.stock_movements (business_id, item_id, qty, kind, note, created_by)
  values (v.business_id, v.id, v_diff, 'adjustment', v_note, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Undo one stock in or stock out by adding its opposite. Allowed once, at any age, also on archived items.
-- Counts are corrected by counting again; purchase lines by cancelling the purchase.
create function public.undo_movement(p_movement_id uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.stock_movements%rowtype;
  v_note text;
  v_id uuid;
begin
  select * into v from public.stock_movements where id = p_movement_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'inventory');
  if v.kind not in ('stock_in', 'used', 'sold', 'damaged', 'lost', 'returned_to_supplier') then
    raise exception 'CANNOT_UNDO' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stock_movements where reverses_id = v.id) then
    raise exception 'ALREADY_UNDONE' using errcode = 'P0001';
  end if;
  v_note := public.require_note(p_note);
  insert into public.stock_movements (business_id, item_id, qty, kind, note, reverses_id, created_by)
  values (v.business_id, v.item_id, -v.qty, 'reversal', v_note, v.id, auth.uid())
  returning id into v_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'movement.undone', 'stock_movement', v.id, to_jsonb(v),
          jsonb_build_object('reversal_id', v_id, 'note', v_note));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- access

alter table public.item_categories enable row level security;
alter table public.items enable row level security;
alter table public.suppliers enable row level security;
alter table public.stock_movements enable row level security;

create policy item_categories_read on public.item_categories for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy items_read on public.items for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy suppliers_read on public.suppliers for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy stock_movements_read on public.stock_movements for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.item_categories, public.items, public.suppliers, public.stock_movements from anon, authenticated;
grant select on public.item_categories, public.items, public.suppliers, public.stock_movements to authenticated;

revoke execute on function public.stock_movements_apply() from public, anon, authenticated;
revoke execute on function public.inv_qty(numeric) from public, anon, authenticated;
revoke execute on function public.inv_money(numeric) from public, anon, authenticated;
revoke execute on function public.inv_name(text, int) from public, anon, authenticated;
revoke execute on function public.inv_item_for_change(uuid) from public, anon, authenticated;
revoke execute on function public.inv_name_taken(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.save_item(uuid, uuid, text, uuid, public.stock_unit, text, numeric, numeric, numeric, numeric) from public, anon;
revoke execute on function public.set_item_active(uuid, boolean) from public, anon;
revoke execute on function public.save_category(uuid, uuid, text) from public, anon;
revoke execute on function public.delete_category(uuid) from public, anon;
revoke execute on function public.save_supplier(uuid, uuid, text, text, text, text) from public, anon;
revoke execute on function public.set_supplier_active(uuid, boolean) from public, anon;
revoke execute on function public.stock_in(uuid, numeric, numeric, uuid, text) from public, anon;
revoke execute on function public.stock_out(uuid, numeric, public.stock_move_kind, text) from public, anon;
revoke execute on function public.count_stock(uuid, numeric, text) from public, anon;
revoke execute on function public.undo_movement(uuid, text) from public, anon;
grant execute on function public.save_item(uuid, uuid, text, uuid, public.stock_unit, text, numeric, numeric, numeric, numeric) to authenticated;
grant execute on function public.set_item_active(uuid, boolean) to authenticated;
grant execute on function public.save_category(uuid, uuid, text) to authenticated;
grant execute on function public.delete_category(uuid) to authenticated;
grant execute on function public.save_supplier(uuid, uuid, text, text, text, text) to authenticated;
grant execute on function public.set_supplier_active(uuid, boolean) to authenticated;
grant execute on function public.stock_in(uuid, numeric, numeric, uuid, text) to authenticated;
grant execute on function public.stock_out(uuid, numeric, public.stock_move_kind, text) to authenticated;
grant execute on function public.count_stock(uuid, numeric, text) to authenticated;
grant execute on function public.undo_movement(uuid, text) to authenticated;
