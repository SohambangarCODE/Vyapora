import { z } from 'zod';

/** Units an item is counted in. Kept in step with the database enum `stock_unit`. */
export const STOCK_UNITS = [
  'pcs',
  'kg',
  'g',
  'l',
  'ml',
  'm',
  'box',
  'pack',
  'set',
  'pair',
] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];
/** Units whose quantities usually have decimals: the app shows a decimal keypad for these. */
export const DECIMAL_UNITS: readonly StockUnit[] = ['kg', 'g', 'l', 'ml', 'm'];

/** Ways stock goes out of the shop by hand. */
export const OUT_KINDS = ['used', 'sold', 'damaged', 'lost', 'returned_to_supplier'] as const;
export type OutKind = (typeof OUT_KINDS)[number];
/** Out kinds that need a note saying what happened. */
export const NOTE_REQUIRED_KINDS: readonly OutKind[] = ['damaged', 'lost'];
/** Movements the app offers Undo on (once each). Counts are corrected by counting again; purchases by cancelling. */
export const UNDOABLE_KINDS: readonly string[] = ['stock_in', ...OUT_KINDS];

/** Largest quantity in one stock change, and largest count. */
export const MAX_QTY = 1_000_000;
/** Largest unit price: ₹10,00,000. */
export const MAX_PRICE = 1_000_000;
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const decimals = (places: number) => (v: number) =>
  Math.abs(v * 10 ** places - Math.round(v * 10 ** places)) < 1e-6;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
const note = optionalText(200);
const requiredNote = z.string().trim().min(1).max(200);

/** A quantity typed by a person: above 0, at most 1,000,000, at most 3 decimals. */
const qty = z.preprocess(
  blankToUndefined,
  z.coerce.number().positive().max(MAX_QTY).refine(decimals(3), { message: 'at most 3 decimals' }),
);
const optionalQty = z.preprocess(
  blankToUndefined,
  z.coerce
    .number()
    .positive()
    .max(MAX_QTY)
    .refine(decimals(3), { message: 'at most 3 decimals' })
    .optional(),
);
/** A rupee price: 0 to ₹10,00,000, at most 2 decimals. */
const price = z.coerce
  .number()
  .min(0)
  .max(MAX_PRICE)
  .refine(decimals(2), { message: 'at most 2 decimals' });
const requiredPrice = z.preprocess(blankToUndefined, price);
const optionalPrice = z.preprocess(blankToUndefined, price.optional());
const optionalId = z.preprocess(blankToUndefined, z.string().optional());

/** Add or edit an item. Opening stock only applies when adding. */
export const itemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  categoryId: optionalId,
  unit: z.enum(STOCK_UNITS),
  sku: optionalText(40),
  costPrice: optionalPrice,
  salePrice: optionalPrice,
  reorderLevel: z.preprocess(
    (v) => blankToUndefined(v) ?? 0,
    z.coerce.number().min(0).max(MAX_QTY).refine(decimals(3), { message: 'at most 3 decimals' }),
  ),
  openingQty: optionalQty,
});
export type ItemFormValues = z.input<typeof itemSchema>;
export type ItemFormInput = z.output<typeof itemSchema>;

/** Stock received outside a purchase. A cost above 0 becomes the item's cost price. */
export const stockInSchema = z.object({
  qty,
  unitCost: optionalPrice,
  supplierId: optionalId,
  note,
});
export type StockInFormValues = z.input<typeof stockInSchema>;
export type StockInFormInput = z.output<typeof stockInSchema>;

/** Stock taken out by hand. Damaged and lost need a note. */
export const stockOutSchema = z
  .object({ qty, kind: z.enum(OUT_KINDS), note })
  .refine((v) => !NOTE_REQUIRED_KINDS.includes(v.kind) || v.note !== undefined, {
    path: ['note'],
    message: 'note required',
  });
export type StockOutFormValues = z.input<typeof stockOutSchema>;
export type StockOutFormInput = z.output<typeof stockOutSchema>;

/** A physical count: the server records the difference from current stock. */
export const countSchema = z.object({
  counted: z.preprocess(
    blankToUndefined,
    z.coerce.number().min(0).max(MAX_QTY).refine(decimals(3), { message: 'at most 3 decimals' }),
  ),
  note: requiredNote,
});
export type CountFormValues = z.input<typeof countSchema>;
export type CountFormInput = z.output<typeof countSchema>;

export const supplierSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: optionalText(20),
  gstin: z.preprocess(
    (v) => (typeof v === 'string' ? blankToUndefined(v.trim().toUpperCase()) : v),
    z.string().regex(GSTIN_PATTERN).optional(),
  ),
  note,
});
export type SupplierFormValues = z.input<typeof supplierSchema>;
export type SupplierFormInput = z.output<typeof supplierSchema>;

export const purchaseLineSchema = z.object({
  itemId: z.string().min(1),
  qty,
  unitCost: requiredPrice,
});
/** Several items from one supplier, stocked in together. 1 to 100 lines. */
export const purchaseSchema = z.object({
  supplierId: optionalId,
  billNo: optionalText(40),
  billDate: isoDate,
  note,
  lines: z.array(purchaseLineSchema).min(1).max(100),
});
export type PurchaseFormValues = z.input<typeof purchaseSchema>;
export type PurchaseFormInput = z.output<typeof purchaseSchema>;

/** A quantity for display: at most 3 decimals, no trailing zeros, no float noise. */
export function formatQty(n: number): string {
  const r = Number(n.toFixed(3));
  return (Object.is(r, -0) ? 0 : r).toString();
}

/** Same rule as the database's items.is_low. */
export function isLowStock(i: { stock_qty: number; reorder_level: number }): boolean {
  return (i.reorder_level > 0 && i.stock_qty <= i.reorder_level) || i.stock_qty < 0;
}

/** What the stock on hand cost: active items with stock above 0 and a cost price, rounded to paise. */
export function stockValue(
  items: { stock_qty: number; cost_price: number | null; active: boolean }[],
): number {
  const total = items.reduce(
    (sum, i) =>
      i.active && i.stock_qty > 0 && i.cost_price !== null ? sum + i.stock_qty * i.cost_price : sum,
    0,
  );
  return Math.round(total * 100) / 100;
}

/** Whether the app offers Undo on a movement. */
export function canUndo(m: { id: string; kind: string }, undoneIds: Set<string>): boolean {
  return UNDOABLE_KINDS.includes(m.kind) && !undoneIds.has(m.id);
}
