import { z } from 'zod';
import { GSTIN_PATTERN, MAX_PRICE, MAX_QTY, STOCK_UNITS, itemSchema } from './inventory';

/** GST rates a line may carry: the slabs since September 2025, plus gold (3%) and rough stones (0.25%). */
export const GST_RATES = [0, 0.25, 3, 5, 18, 40] as const;
export type GstRate = (typeof GST_RATES)[number];
export const PAYMENT_METHODS = ['cash', 'upi', 'bank'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/** Largest grand total of one invoice: ₹1,00,00,000. */
export const MAX_INVOICE_TOTAL = 10_000_000;
export const MAX_INVOICE_LINES = 100;

export interface LineInput {
  qty: number;
  rate: number;
  discount: number;
  gstRate: number;
}
export interface TaxOptions {
  chargeGst: boolean;
  pricesIncludeGst: boolean;
}
interface LinePaise {
  gross: number;
  taxable: number;
  cgst: number;
  sgst: number;
  total: number;
  rBp: number;
}

const rupees = (p: number) => p / 100 + 0; // + 0 turns -0 into 0
const isWhole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;

/**
 * One line's amounts in paise. Rounds half away from zero, like Postgres `round(x, 2)`, so the
 * preview equals what `create_invoice` saves. Amounts are never negative here, so `Math.round` does it.
 */
function linePaise(l: LineInput, o: TaxOptions): LinePaise {
  const qtyMilli = Math.round(l.qty * 1000);
  const ratePaise = Math.round(l.rate * 100);
  const gross = Math.round((qtyMilli * ratePaise) / 1000) - Math.round(l.discount * 100);
  const rBp = o.chargeGst ? Math.round(l.gstRate * 100) : 0;
  if (rBp === 0) return { gross, taxable: gross, cgst: 0, sgst: 0, total: gross, rBp };
  if (o.pricesIncludeGst) {
    const cgst = Math.round((gross * rBp) / (2 * (10000 + rBp)));
    return { gross, taxable: gross - 2 * cgst, cgst, sgst: cgst, total: gross, rBp };
  }
  const cgst = Math.round((gross * rBp) / 20000);
  return { gross, taxable: gross, cgst, sgst: cgst, total: gross + 2 * cgst, rBp };
}

export function lineTotals(l: LineInput, o: TaxOptions) {
  const p = linePaise(l, o);
  return {
    gross: rupees(p.gross),
    taxable: rupees(p.taxable),
    cgst: rupees(p.cgst),
    sgst: rupees(p.sgst),
    total: rupees(p.total),
  };
}

/** Invoice totals: subtotal (Σ taxable), CGST, SGST, round-off to the nearest rupee, grand total. */
export function invoiceTotals(lines: LineInput[], o: TaxOptions) {
  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number }>();
  let taxable = 0;
  let cgst = 0;
  let sgst = 0;
  let total = 0;
  for (const l of lines) {
    const p = linePaise(l, o);
    taxable += p.taxable;
    cgst += p.cgst;
    sgst += p.sgst;
    total += p.total;
    const row = byRate.get(p.rBp) ?? { taxable: 0, cgst: 0, sgst: 0 };
    row.taxable += p.taxable;
    row.cgst += p.cgst;
    row.sgst += p.sgst;
    byRate.set(p.rBp, row);
  }
  const grand = Math.round(total / 100) * 100;
  return {
    subtotal: rupees(taxable),
    cgst: rupees(cgst),
    sgst: rupees(sgst),
    roundOff: rupees(grand - total),
    grandTotal: rupees(grand),
    taxSummary: [...byRate.entries()]
      .sort(([a], [b]) => a - b)
      .map(([rBp, r]) => ({
        rate: rBp / 100,
        taxable: rupees(r.taxable),
        cgst: rupees(r.cgst),
        sgst: rupees(r.sgst),
      })),
  };
}

/** Indian financial year (April–March) of an ISO date: '2027-03-31' → '2026-27'. */
export function financialYear(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** 'INV/2026-27/0007'; numbers past 9999 are written in full, never cut. */
export function formatInvoiceNo(fy: string, n: number): string {
  return `INV/${fy}/${String(n).padStart(4, '0')}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n: number): string {
  if (n < 20) return ONES[n]!;
  const t = TENS[Math.floor(n / 10)]!;
  return n % 10 ? `${t} ${ONES[n % 10]}` : t;
}

function words(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  if (crore) parts.push(`${words(crore)} Crore`);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  const thousand = Math.floor((n % 100_000) / 1000);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  const hundred = Math.floor((n % 1000) / 100);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  const rest = n % 100;
  if (rest) parts.push(below100(rest));
  return parts.join(' ');
}

/** 'Rupees One Lakh Twenty Thousand and Fifty Paise Only' (Indian numbering, English). */
export function amountInWords(amount: number): string {
  const p = Math.round(amount * 100);
  const r = Math.floor(p / 100);
  const paise = p % 100;
  return `Rupees ${words(r)}${paise ? ` and ${below100(paise)} Paise` : ''} Only`;
}

/** Strips spaces, dashes and a leading +91; returns the 10 digits, or null. */
export function normalizeIndianPhone(s: string): string | null {
  let v = s.replace(/[\s-]/g, '');
  if (v.startsWith('+91')) v = v.slice(3);
  return /^[0-9]{10}$/.test(v) ? v : null;
}

const UPI_PATTERN = /^[A-Za-z0-9._-]+@[A-Za-z0-9._-]+$/;
export function isValidUpiId(s: string): boolean {
  return s.length >= 3 && s.length <= 50 && UPI_PATTERN.test(s);
}

/** The `upi://pay` link drawn as the invoice's QR. */
export function upiPayLink(o: {
  upiId: string;
  payee: string;
  amount: number;
  note: string;
}): string {
  const e = encodeURIComponent;
  return `upi://pay?pa=${e(o.upiId)}&pn=${e(o.payee)}&am=${o.amount.toFixed(2)}&cu=INR&tn=${e(o.note)}`;
}

export type InvoiceTitle = 'tax_invoice' | 'bill_of_supply' | 'invoice';
export function invoiceTitle(o: { chargeGst: boolean; gstin: string | null }): InvoiceTitle {
  if (o.chargeGst) return 'tax_invoice';
  return o.gstin ? 'bill_of_supply' : 'invoice';
}

// ---------------------------------------------------------------- forms
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const decimals = (places: number) => (v: number) => isWhole(v * 10 ** places);
const money = (max: number) =>
  z.coerce.number().min(0).max(max).refine(decimals(2), { message: 'at most 2 decimals' });
const optionalGstin = z.preprocess(
  (v) => (typeof v === 'string' ? blankToUndefined(v.trim().toUpperCase()) : v),
  z.string().regex(GSTIN_PATTERN).optional(),
);
const gstRate = z.coerce
  .number()
  .refine((r) => (GST_RATES as readonly number[]).includes(r), { message: 'not a GST rate' });
const hsn = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .regex(/^[0-9]{4,8}$/)
    .optional(),
);

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((s, ctx) => {
        const n = normalizeIndianPhone(s);
        if (!n) ctx.addIssue({ code: 'custom', message: 'phone' });
        return n ?? s;
      })
      .optional(),
  ),
  gstin: optionalGstin,
  address: optionalText(200),
  note: optionalText(200),
});

export const billingSettingsSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    address: optionalText(200),
    gstin: optionalGstin,
    chargeGst: z.boolean(),
    upiId: z.preprocess(
      (v) => (typeof v === 'string' ? blankToUndefined(v.trim().toLowerCase()) : v),
      z.string().refine(isValidUpiId, { message: 'upi' }).optional(),
    ),
    invoicePhone: optionalText(20),
    invoiceFooter: optionalText(200),
  })
  .refine((s) => !s.chargeGst || !!s.gstin, { path: ['chargeGst'], message: 'needs GSTIN' });

const lineCommon = {
  qty: z.coerce
    .number()
    .positive()
    .max(MAX_QTY)
    .refine(decimals(3), { message: 'at most 3 decimals' }),
  rate: money(MAX_PRICE),
  discount: z.preprocess((v) => blankToUndefined(v) ?? 0, money(MAX_INVOICE_TOTAL)),
  gstRate,
  hsn,
};
const discountFits = (l: { qty: number; rate: number; discount: number }) =>
  Math.round(l.discount * 100) <=
  Math.round((Math.round(l.qty * 1000) * Math.round(l.rate * 100)) / 1000);

export const invoiceLineSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('item'), itemId: z.string().min(1), ...lineCommon }),
    z.object({
      kind: z.literal('text'),
      description: z.string().trim().min(1).max(120),
      unit: z.preprocess(blankToUndefined, z.enum(STOCK_UNITS).optional()),
      ...lineCommon,
    }),
  ])
  .refine(discountFits, { path: ['discount'], message: 'discount too large' });

export const invoiceSchema = z
  .object({
    customerId: z.preprocess(blankToUndefined, z.string().optional()),
    invoiceDate: isoDate,
    pricesIncludeGst: z.boolean(),
    note: optionalText(200),
    lines: z.array(invoiceLineSchema).min(1).max(MAX_INVOICE_LINES),
    payment: z.object({
      mode: z.enum(['full', 'part', 'none']),
      amount: z.preprocess(blankToUndefined, money(MAX_INVOICE_TOTAL).optional()),
      method: z.enum(PAYMENT_METHODS),
    }),
  })
  .refine((i) => !!i.customerId || i.payment.mode === 'full', {
    path: ['payment', 'mode'],
    message: 'walk-in must pay in full',
  })
  .refine((i) => i.payment.mode !== 'part' || (i.payment.amount ?? 0) > 0, {
    path: ['payment', 'amount'],
    message: 'amount required',
  });

export const paymentSchema = z.object({
  amount: z.coerce
    .number()
    .positive()
    .max(MAX_INVOICE_TOTAL)
    .refine(decimals(2), { message: 'at most 2 decimals' }),
  method: z.enum(PAYMENT_METHODS),
  paidOn: isoDate,
  note: optionalText(200),
});

export type CustomerForm = z.infer<typeof customerSchema>;
export type BillingSettingsForm = z.infer<typeof billingSettingsSchema>;
export type InvoiceLineForm = z.infer<typeof invoiceLineSchema>;
export type InvoiceForm = z.infer<typeof invoiceSchema>;
export type PaymentForm = z.infer<typeof paymentSchema>;

/** The item form plus the item's GST rate and HSN (shown when the business charges GST). */
export const itemGstSchema = itemSchema.extend({
  gstRate: z.preprocess((v) => blankToUndefined(v) ?? 0, gstRate),
  hsn,
});
export type ItemGstFormValues = z.input<typeof itemGstSchema>;
export type ItemGstFormInput = z.output<typeof itemGstSchema>;
