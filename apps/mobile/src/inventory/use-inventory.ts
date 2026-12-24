import type { ItemFormInput, StockUnit } from '@vyapora/shared';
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
