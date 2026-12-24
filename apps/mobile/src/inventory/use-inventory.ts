import type { ItemFormInput, OutKind, StockUnit } from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type ItemFilter = 'all' | 'low' | 'archived';

export interface Item {
  id: string;
  business_id: string;
  name: string;
  category_id: string | null;
  category_name: string | null;
  unit: StockUnit;
  sku: string | null;
  cost_price: number | null;
  sale_price: number | null;
  reorder_level: number;
  stock_qty: number;
  is_low: boolean;
  active: boolean;
}

type ItemRow = Omit<Item, 'category_name'> & { item_categories?: { name: string } | null };

function toItem(r: ItemRow): Item {
  const { item_categories, ...rest } = r;
  return {
    ...rest,
    category_name: item_categories?.name ?? null,
    cost_price: num(r.cost_price),
    sale_price: num(r.sale_price),
    reorder_level: Number(r.reorder_level),
    stock_qty: Number(r.stock_qty),
  };
}

const ITEM_COLUMNS =
  'id, business_id, name, category_id, unit, sku, cost_price, sale_price, reorder_level, stock_qty, is_low, active, item_categories(name)';

/** Items of a business, by name: active ones, only the low ones, or the archived ones. */
export function useItems(businessId: string | null | undefined, filter: ItemFilter) {
  return useQuery({
    queryKey: ['inventory', 'items', businessId, filter],
    enabled: !!businessId,
    queryFn: async () => {
      let q = supabase.from('items').select(ITEM_COLUMNS).eq('business_id', businessId!);
      q = filter === 'archived' ? q.eq('active', false) : q.eq('active', true);
      if (filter === 'low') q = q.eq('is_low', true);
      const { data, error } = await q.order('name');
      raise(error);
      return ((data ?? []) as unknown as ItemRow[]).map(toItem);
    },
  });
}

export function useItem(itemId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'item', itemId],
    enabled: !!itemId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('items')
        .select(ITEM_COLUMNS)
        .eq('id', itemId!)
        .maybeSingle();
      raise(error);
      return data ? toItem(data as unknown as ItemRow) : null;
    },
  });
}

/** Whether an item has any stock history (its unit is then locked). */
export function useHasMovements(itemId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'has-movements', itemId],
    enabled: !!itemId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_movements')
        .select('id')
        .eq('item_id', itemId!)
        .limit(1);
      raise(error);
      return (data ?? []).length > 0;
    },
  });
}

/** How many active items are low on stock (the home card). */
export function useLowStockCount(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['inventory', 'low-count', businessId],
    enabled: !!businessId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('items')
        .select('id')
        .eq('business_id', businessId!)
        .eq('active', true)
        .eq('is_low', true);
      raise(error);
      return (data ?? []).length;
    },
  });
}

export interface Category {
  id: string;
  name: string;
}

export function useCategories(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['inventory', 'categories', businessId],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('item_categories')
        .select('id, name')
        .eq('business_id', businessId!)
        .order('name');
      raise(error);
      return (data ?? []) as Category[];
    },
  });
}

/** Wraps a mutation so every inventory query refreshes after it. */
function useInventoryMutation<A, R>(fn: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory'] }),
  });
}

export function useSaveItem() {
  return useInventoryMutation(
    async (a: { businessId: string; itemId: string | null; values: ItemFormInput }) => {
      const v = a.values;
      const { data, error } = await supabase.rpc('save_item', {
        p_business_id: a.businessId,
        p_item_id: a.itemId as string,
        p_name: v.name,
        p_category_id: (v.categoryId ?? null) as string,
        p_unit: v.unit,
        p_sku: (v.sku ?? null) as string,
        p_cost_price: (v.costPrice ?? null) as number,
        p_sale_price: (v.salePrice ?? null) as number,
        p_reorder_level: v.reorderLevel,
        p_opening_qty: (a.itemId ? null : (v.openingQty ?? null)) as number,
      });
      raise(error);
      return data as string;
    },
  );
}

export function useSetItemActive() {
  return useInventoryMutation(async (a: { itemId: string; active: boolean }) => {
    const { error } = await supabase.rpc('set_item_active', {
      p_item_id: a.itemId,
      p_active: a.active,
    });
    raise(error);
  });
}

export function useSaveCategory() {
  return useInventoryMutation(
    async (a: { businessId: string; categoryId: string | null; name: string }) => {
      const { data, error } = await supabase.rpc('save_category', {
        p_business_id: a.businessId,
        p_category_id: a.categoryId as string,
        p_name: a.name,
      });
      raise(error);
      return data as string;
    },
  );
}

export function useDeleteCategory() {
  return useInventoryMutation(async (categoryId: string) => {
    const { error } = await supabase.rpc('delete_category', { p_category_id: categoryId });
    raise(error);
  });
}

export interface Movement {
  id: string;
  kind: string;
  qty: number;
  note: string | null;
  unit_cost: number | null;
  supplier_id: string | null;
  purchase_id: string | null;
  reverses_id: string | null;
  created_at: string;
  by_name: string | null;
  supplier_name: string | null;
  /** Stock after this movement. */
  balance: number;
}

type MovementRow = Omit<Movement, 'by_name' | 'supplier_name' | 'balance'> & {
  profiles?: { full_name: string | null } | null;
  suppliers?: { name: string } | null;
};

/** An item's stock history, newest first, each with the stock it left behind. */
export function useItemMovements(itemId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'movements', itemId],
    enabled: !!itemId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stock_movements')
        .select(
          'id, kind, qty, note, unit_cost, supplier_id, purchase_id, reverses_id, created_at, profiles(full_name), suppliers(name)',
        )
        .eq('item_id', itemId!)
        .order('created_at', { ascending: false });
      raise(error);
      const rows = (data ?? []) as unknown as MovementRow[];
      // Running balance in thousandths, so 0.1 + 0.2 stays 0.3.
      let milli = 0;
      const out: Movement[] = [];
      for (let i = rows.length - 1; i >= 0; i--) {
        const { profiles, suppliers, ...r } = rows[i]!;
        milli += Math.round(Number(r.qty) * 1000);
        out.unshift({
          ...r,
          qty: Number(r.qty),
          unit_cost: num(r.unit_cost),
          by_name: profiles?.full_name ?? null,
          supplier_name: suppliers?.name ?? null,
          balance: milli / 1000,
        });
      }
      return out;
    },
  });
}

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  gstin: string | null;
  note: string | null;
  active: boolean;
}

export function useSuppliers(businessId: string | null | undefined, includeArchived = false) {
  return useQuery({
    queryKey: ['inventory', 'suppliers', businessId, includeArchived],
    enabled: !!businessId,
    queryFn: async () => {
      let q = supabase
        .from('suppliers')
        .select('id, name, phone, gstin, note, active')
        .eq('business_id', businessId!);
      if (!includeArchived) q = q.eq('active', true);
      const { data, error } = await q.order('name');
      raise(error);
      return (data ?? []) as Supplier[];
    },
  });
}

export function useStockIn() {
  return useInventoryMutation(
    async (a: {
      itemId: string;
      qty: number;
      unitCost?: number;
      supplierId?: string;
      note?: string;
    }) => {
      const { error } = await supabase.rpc('stock_in', {
        p_item_id: a.itemId,
        p_qty: a.qty,
        p_unit_cost: (a.unitCost ?? null) as number,
        p_supplier_id: (a.supplierId ?? null) as string,
        p_note: (a.note ?? null) as string,
      });
      raise(error);
    },
  );
}

export function useStockOut() {
  return useInventoryMutation(
    async (a: { itemId: string; qty: number; kind: OutKind; note?: string }) => {
      const { error } = await supabase.rpc('stock_out', {
        p_item_id: a.itemId,
        p_qty: a.qty,
        p_kind: a.kind,
        p_note: (a.note ?? null) as string,
      });
      raise(error);
    },
  );
}

export function useCountStock() {
  return useInventoryMutation(async (a: { itemId: string; counted: number; note: string }) => {
    const { error } = await supabase.rpc('count_stock', {
      p_item_id: a.itemId,
      p_counted: a.counted,
      p_note: a.note,
    });
    raise(error);
  });
}

export function useUndoMovement() {
  return useInventoryMutation(async (a: { movementId: string; note: string }) => {
    const { error } = await supabase.rpc('undo_movement', {
      p_movement_id: a.movementId,
      p_note: a.note,
    });
    raise(error);
  });
}
