import type {
  ItemGstFormInput,
  OutKind,
  PurchaseFormInput,
  StockUnit,
  SupplierFormInput,
} from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type ItemFilter = 'all' | 'low' | 'archived';

/** Supabase's default most rows per request. */
const PAGE = 1000;
/** How many of an item's latest stock changes its page shows. */
export const HISTORY_LIMIT = 500;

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
  gst_rate: number;
  hsn: string | null;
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
    gst_rate: Number(r.gst_rate ?? 0),
    hsn: r.hsn ?? null,
  };
}

const ITEM_COLUMNS =
  'id, business_id, name, category_id, unit, sku, cost_price, sale_price, reorder_level, stock_qty, is_low, active, gst_rate, hsn, item_categories(name)';

/** Items of a business, by name: active ones, only the low ones, or the archived ones. */
export function useItems(businessId: string | null | undefined, filter: ItemFilter) {
  return useQuery({
    queryKey: ['inventory', 'items', businessId, filter],
    enabled: !!businessId,
    queryFn: async () => {
      // The API returns at most PAGE rows a request, so a big catalogue is read page by page;
      // the stock value and the CSV are worked out from every item.
      const rows: ItemRow[] = [];
      for (let start = 0; ; start += PAGE) {
        let q = supabase.from('items').select(ITEM_COLUMNS).eq('business_id', businessId!);
        q = filter === 'archived' ? q.eq('active', false) : q.eq('active', true);
        if (filter === 'low') q = q.eq('is_low', true);
        const { data, error } = await q
          .order('name')
          .order('id')
          .range(start, start + PAGE - 1);
        raise(error);
        const page = (data ?? []) as unknown as ItemRow[];
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return rows.map(toItem);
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
    async (a: { businessId: string; itemId: string | null; values: ItemGstFormInput }) => {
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
        p_gst_rate: v.gstRate,
        p_hsn: (v.hsn ?? null) as string,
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

/** An item's latest stock changes (up to HISTORY_LIMIT), newest first, each with the stock it left behind. */
export function useItemMovements(itemId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'movements', itemId],
    enabled: !!itemId,
    queryFn: async () => {
      const [item, moves] = await Promise.all([
        supabase.from('items').select('stock_qty').eq('id', itemId!).maybeSingle(),
        supabase
          .from('stock_movements')
          .select(
            'id, kind, qty, note, unit_cost, supplier_id, purchase_id, reverses_id, created_at, profiles(full_name), suppliers(name)',
          )
          .eq('item_id', itemId!)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(HISTORY_LIMIT),
      ]);
      raise(item.error);
      raise(moves.error);
      const rows = (moves.data ?? []) as unknown as MovementRow[];
      // Work back from today's stock, newest first, in thousandths (0.1 + 0.2 stays 0.3),
      // so the numbers stay right when older entries aren't loaded.
      let milli = Math.round(
        Number((item.data as { stock_qty: number } | null)?.stock_qty ?? 0) * 1000,
      );
      return rows.map(({ profiles, suppliers, ...r }) => {
        const balance = milli / 1000;
        milli -= Math.round(Number(r.qty) * 1000);
        return {
          ...r,
          qty: Number(r.qty),
          unit_cost: num(r.unit_cost),
          by_name: profiles?.full_name ?? null,
          supplier_name: suppliers?.name ?? null,
          balance,
        } satisfies Movement;
      });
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

/** Active suppliers (pickers, the main list) or the archived ones. */
export function useSuppliers(
  businessId: string | null | undefined,
  status: 'active' | 'archived' = 'active',
) {
  return useQuery({
    queryKey: ['inventory', 'suppliers', businessId, status],
    enabled: !!businessId,
    queryFn: async () => {
      const q = supabase
        .from('suppliers')
        .select('id, name, phone, gstin, note, active')
        .eq('business_id', businessId!);
      const { data, error } = await q.eq('active', status === 'active').order('name');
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

export function useSupplier(supplierId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'supplier', supplierId],
    enabled: !!supplierId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('suppliers')
        .select('id, name, phone, gstin, note, active')
        .eq('id', supplierId!)
        .maybeSingle();
      raise(error);
      return (data ?? null) as Supplier | null;
    },
  });
}

export function useSaveSupplier() {
  return useInventoryMutation(
    async (a: { businessId: string; supplierId: string | null; values: SupplierFormInput }) => {
      const v = a.values;
      const { data, error } = await supabase.rpc('save_supplier', {
        p_business_id: a.businessId,
        p_supplier_id: a.supplierId as string,
        p_name: v.name,
        p_phone: (v.phone ?? null) as string,
        p_gstin: (v.gstin ?? null) as string,
        p_note: (v.note ?? null) as string,
      });
      raise(error);
      return data as string;
    },
  );
}

export function useSetSupplierActive() {
  return useInventoryMutation(async (a: { supplierId: string; active: boolean }) => {
    const { error } = await supabase.rpc('set_supplier_active', {
      p_supplier_id: a.supplierId,
      p_active: a.active,
    });
    raise(error);
  });
}

export type PurchaseStatus = 'active' | 'cancelled';

export interface PurchaseSummary {
  id: string;
  bill_no: string | null;
  bill_date: string;
  total: number;
  status: PurchaseStatus;
  created_at: string;
  supplier_name: string | null;
}

type PurchaseRow = Omit<PurchaseSummary, 'supplier_name'> & { suppliers?: { name: string } | null };

/** A business's purchases, newest bill first (the latest 200). */
export function usePurchases(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['inventory', 'purchases', businessId],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchases')
        .select('id, bill_no, bill_date, total, status, created_at, suppliers(name)')
        .eq('business_id', businessId!)
        .order('bill_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200);
      raise(error);
      return ((data ?? []) as unknown as PurchaseRow[]).map(({ suppliers, ...r }) => ({
        ...r,
        total: Number(r.total),
        supplier_name: suppliers?.name ?? null,
      }));
    },
  });
}

export interface PurchaseLine {
  id: string;
  item_id: string;
  item_name: string;
  unit: StockUnit;
  qty: number;
  unit_cost: number;
}

export interface Purchase extends PurchaseSummary {
  supplier_id: string | null;
  note: string | null;
  cancel_reason: string | null;
  lines: PurchaseLine[];
}

type PurchaseDetailRow = PurchaseRow & {
  supplier_id: string | null;
  note: string | null;
  cancel_reason: string | null;
  purchase_lines: {
    id: string;
    item_id: string;
    qty: number;
    unit_cost: number;
    items: { name: string; unit: StockUnit } | null;
  }[];
};

export function usePurchase(purchaseId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'purchase', purchaseId],
    enabled: !!purchaseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchases')
        .select(
          'id, supplier_id, bill_no, bill_date, note, total, status, cancel_reason, created_at, suppliers(name), purchase_lines(id, item_id, qty, unit_cost, items(name, unit))',
        )
        .eq('id', purchaseId!)
        .maybeSingle();
      raise(error);
      if (!data) return null;
      const { suppliers, purchase_lines, ...r } = data as unknown as PurchaseDetailRow;
      return {
        ...r,
        total: Number(r.total),
        supplier_name: suppliers?.name ?? null,
        lines: purchase_lines.map((l) => ({
          id: l.id,
          item_id: l.item_id,
          item_name: l.items?.name ?? '',
          unit: l.items?.unit ?? 'pcs',
          qty: Number(l.qty),
          unit_cost: Number(l.unit_cost),
        })),
      } satisfies Purchase;
    },
  });
}

export function useCreatePurchase() {
  return useInventoryMutation(async (a: { businessId: string; values: PurchaseFormInput }) => {
    const v = a.values;
    const { data, error } = await supabase.rpc('create_purchase', {
      p_business_id: a.businessId,
      p_supplier_id: (v.supplierId ?? null) as string,
      p_bill_no: (v.billNo ?? null) as string,
      p_bill_date: v.billDate,
      p_note: (v.note ?? null) as string,
      p_lines: v.lines.map((l) => ({ item_id: l.itemId, qty: l.qty, unit_cost: l.unitCost })),
    });
    raise(error);
    return data as string;
  });
}

export function useCancelPurchase() {
  return useInventoryMutation(async (a: { purchaseId: string; reason: string }) => {
    const { error } = await supabase.rpc('cancel_purchase', {
      p_purchase_id: a.purchaseId,
      p_reason: a.reason,
    });
    raise(error);
  });
}

export type SupplierHistoryEntry =
  | {
      type: 'purchase';
      id: string;
      at: string;
      bill_no: string | null;
      bill_date: string;
      total: number;
      status: PurchaseStatus;
    }
  | {
      type: 'stock_in';
      id: string;
      at: string;
      item_name: string;
      unit: StockUnit;
      qty: number;
      unit_cost: number | null;
    };

/** A supplier's purchases and the stock-ins that named them, newest first. */
export function useSupplierHistory(supplierId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'supplier-history', supplierId],
    enabled: !!supplierId,
    queryFn: async () => {
      const [purchases, stockIns] = await Promise.all([
        supabase
          .from('purchases')
          .select('id, bill_no, bill_date, total, status, created_at')
          .eq('supplier_id', supplierId!)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('stock_movements')
          .select('id, qty, unit_cost, created_at, items(name, unit)')
          .eq('supplier_id', supplierId!)
          .eq('kind', 'stock_in')
          .order('created_at', { ascending: false })
          .limit(200),
      ]);
      raise(purchases.error);
      raise(stockIns.error);
      const entries: SupplierHistoryEntry[] = [
        ...((purchases.data ?? []) as unknown as PurchaseRow[]).map((p) => ({
          type: 'purchase' as const,
          id: p.id,
          at: p.created_at,
          bill_no: p.bill_no,
          bill_date: p.bill_date,
          total: Number(p.total),
          status: p.status,
        })),
        ...(
          (stockIns.data ?? []) as unknown as {
            id: string;
            qty: number;
            unit_cost: number | null;
            created_at: string;
            items: { name: string; unit: StockUnit } | null;
          }[]
        ).map((m) => ({
          type: 'stock_in' as const,
          id: m.id,
          at: m.created_at,
          item_name: m.items?.name ?? '',
          unit: m.items?.unit ?? ('pcs' as StockUnit),
          qty: Number(m.qty),
          unit_cost: num(m.unit_cost),
        })),
      ];
      return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    },
  });
}
