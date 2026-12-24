-- Phase 3a: purchases — several items bought from one supplier come into stock together, and a purchase is
-- cancelled (never edited) with a reason. Spec: docs/superpowers/specs/2026-12-24-phase-3a-inventory-design.md

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  supplier_id uuid references public.suppliers (id),
  bill_no text check (bill_no is null or char_length(bill_no) <= 40),
  bill_date date not null,
  note text check (note is null or char_length(note) <= 200),
  total numeric(14, 2) not null default 0,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index purchases_business_idx on public.purchases (business_id, bill_date desc, created_at desc);
create index purchases_supplier_idx on public.purchases (supplier_id) where supplier_id is not null;

create table public.purchase_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  qty numeric(12, 3) not null check (qty > 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  movement_id uuid not null unique references public.stock_movements (id)
);
create index purchase_lines_purchase_idx on public.purchase_lines (purchase_id);

alter table public.stock_movements
  add constraint stock_movements_purchase_id_fkey foreign key (purchase_id) references public.purchases (id);
create index stock_movements_purchase_idx on public.stock_movements (purchase_id) where purchase_id is not null;

-- p_lines: [{"item_id": uuid, "qty": number, "unit_cost": number}, …], 1 to 100 lines. The bill date defaults to
-- today and can't be in the future. Lines with a cost above 0 set the item's cost price.
create function public.create_purchase(
  p_business_id uuid, p_supplier_id uuid, p_bill_no text, p_bill_date date, p_note text, p_lines jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_today date;
  v_date date;
  v_count int;
  v_purchase uuid;
  v_line jsonb;
  v_item public.items%rowtype;
  v_qty numeric;
  v_cost numeric;
  v_move uuid;
  v_total numeric := 0;
begin
  perform public.assert_access(p_business_id, '{owner,manager}', 'inventory');
  if p_supplier_id is not null and not exists (
    select 1 from public.suppliers where id = p_supplier_id and business_id = p_business_id) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  v_today := public.local_today(p_business_id);
  v_date := coalesce(p_bill_date, v_today);
  if v_date > v_today then
    raise exception 'DATE_IN_FUTURE' using errcode = 'P0001';
  end if;
  v_count := case when jsonb_typeof(p_lines) = 'array' then jsonb_array_length(p_lines) else 0 end;
  if v_count = 0 or v_count > 100 then
    raise exception 'NO_LINES' using errcode = 'P0001';
  end if;

  insert into public.purchases (business_id, supplier_id, bill_no, bill_date, note, created_by)
  values (p_business_id, p_supplier_id, nullif(btrim(coalesce(p_bill_no, '')), ''), v_date,
          nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_purchase;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    select * into v_item from public.items where id = (v_line->>'item_id')::uuid for update;
    if v_item.id is null or v_item.business_id <> p_business_id then
      raise exception 'NOT_ALLOWED' using errcode = 'P0001';
    end if;
    if not v_item.active then
      raise exception 'ITEM_ARCHIVED' using errcode = 'P0001';
    end if;
    v_qty := public.inv_qty((v_line->>'qty')::numeric);
    v_cost := (v_line->>'unit_cost')::numeric;
    if v_cost is null then
      raise exception 'INVALID_AMOUNT' using errcode = 'P0001';
    end if;
    perform public.inv_money(v_cost);
    insert into public.stock_movements (business_id, item_id, qty, kind, unit_cost, supplier_id, purchase_id, created_by)
    values (p_business_id, v_item.id, v_qty, 'purchase', v_cost, p_supplier_id, v_purchase, auth.uid())
    returning id into v_move;
    insert into public.purchase_lines (business_id, purchase_id, item_id, qty, unit_cost, movement_id)
    values (p_business_id, v_purchase, v_item.id, v_qty, v_cost, v_move);
    if v_cost > 0 then
      update public.items set cost_price = v_cost where id = v_item.id;
    end if;
    v_total := v_total + round(v_qty * v_cost, 2);
  end loop;

  update public.purchases set total = v_total where id = v_purchase;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, after)
  values (p_business_id, auth.uid(), 'purchase.created', 'purchase', v_purchase,
          jsonb_build_object('supplier_id', p_supplier_id, 'bill_no', p_bill_no, 'bill_date', v_date,
                             'total', v_total, 'lines', p_lines));
  return v_purchase;
end;
$$;

-- Takes every line back out of stock (archived items included) with one reversal each. Cost prices stay.
create function public.cancel_purchase(p_purchase_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.purchases%rowtype;
  v_reason text;
  v_move record;
begin
  select * into v from public.purchases where id = p_purchase_id for update;
  if v.id is null then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  perform public.assert_access(v.business_id, '{owner,manager}', 'inventory');
  v_reason := public.require_note(p_reason);
  if v.status = 'cancelled' then
    raise exception 'ALREADY_CANCELLED' using errcode = 'P0001';
  end if;
  for v_move in
    select m.* from public.stock_movements m join public.purchase_lines l on l.movement_id = m.id
    where l.purchase_id = p_purchase_id order by l.id
  loop
    insert into public.stock_movements (business_id, item_id, qty, kind, note, reverses_id, created_by)
    values (v.business_id, v_move.item_id, -v_move.qty, 'reversal', v_reason, v_move.id, auth.uid());
  end loop;
  update public.purchases set status = 'cancelled', cancel_reason = v_reason where id = p_purchase_id;
  insert into public.audit_log (business_id, actor_id, action, entity, entity_id, before, after)
  values (v.business_id, auth.uid(), 'purchase.cancelled', 'purchase', p_purchase_id,
          jsonb_build_object('status', v.status), jsonb_build_object('status', 'cancelled', 'reason', v_reason));
end;
$$;

alter table public.purchases enable row level security;
alter table public.purchase_lines enable row level security;
create policy purchases_read on public.purchases for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));
create policy purchase_lines_read on public.purchase_lines for select to authenticated
  using (public.has_role(business_id, '{owner,manager}'));

-- Older projects and the local stack grant new tables to everyone by default: start from nothing.
revoke all on public.purchases, public.purchase_lines from anon, authenticated;
grant select on public.purchases, public.purchase_lines to authenticated;

revoke execute on function public.create_purchase(uuid, uuid, text, date, text, jsonb) from public, anon;
revoke execute on function public.cancel_purchase(uuid, text) from public, anon;
grant execute on function public.create_purchase(uuid, uuid, text, date, text, jsonb) to authenticated;
grant execute on function public.cancel_purchase(uuid, text) to authenticated;
