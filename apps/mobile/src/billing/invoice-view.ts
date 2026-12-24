import type { PaymentMethod, StockUnit } from '@vyapora/shared';
export type InvoiceStatus = 'active' | 'cancelled';

export type InvoiceBadge = 'paid' | 'part' | 'unpaid' | 'cancelled';

/** Paid / Part paid / Unpaid / Cancelled, from the invoice's amounts. */
export function invoiceBadge(i: {
  status: InvoiceStatus;
  balance_due: number;
  paid_amount: number;
}): InvoiceBadge {
  if (i.status === 'cancelled') return 'cancelled';
  if (i.balance_due <= 0) return 'paid';
  return i.paid_amount > 0 ? 'part' : 'unpaid';
}

export interface InvoiceLineView {
  position: number;
  item_id: string | null;
  description: string;
  unit: StockUnit | null;
  hsn: string | null;
  qty: number;
  rate: number;
  discount: number;
  gst_rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  line_total: number;
}

export interface PaymentView {
  id: string;
  amount: number;
  method: PaymentMethod;
  paid_on: string;
  note: string | null;
  voided: boolean;
  void_reason: string | null;
  created_by_name: string | null;
}

/** A saved invoice as its page and PDF show it: the snapshot, its lines and its payments. */
export interface InvoiceView {
  id: string;
  number: string;
  invoice_date: string;
  status: InvoiceStatus;
  cancel_reason: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_gstin: string | null;
  customer_address: string | null;
  biz_name: string;
  biz_address: string | null;
  biz_gstin: string | null;
  biz_phone: string | null;
  biz_footer: string | null;
  charge_gst: boolean;
  prices_include_gst: boolean;
  subtotal: number;
  cgst: number;
  sgst: number;
  round_off: number;
  grand_total: number;
  paid_amount: number;
  balance_due: number;
  note: string | null;
  lines: InvoiceLineView[];
  payments: PaymentView[];
}

export type Row = Record<string, unknown>;
const toNum = (v: unknown) => Number(v ?? 0);
const toStr = (v: unknown) => (v === null || v === undefined ? null : String(v));

/** Database rows → InvoiceView (numerics arrive as strings or numbers). */
export function toInvoiceView(inv: Row, lines: Row[], payments: Row[]): InvoiceView {
  return {
    id: String(inv.id),
    number: String(inv.number),
    invoice_date: String(inv.invoice_date),
    status: inv.status as InvoiceStatus,
    cancel_reason: toStr(inv.cancel_reason),
    customer_id: toStr(inv.customer_id),
    customer_name: toStr(inv.customer_name),
    customer_phone: toStr(inv.customer_phone),
    customer_gstin: toStr(inv.customer_gstin),
    customer_address: toStr(inv.customer_address),
    biz_name: String(inv.biz_name ?? ''),
    biz_address: toStr(inv.biz_address),
    biz_gstin: toStr(inv.biz_gstin),
    biz_phone: toStr(inv.biz_phone),
    biz_footer: toStr(inv.biz_footer),
    charge_gst: inv.charge_gst === true,
    prices_include_gst: inv.prices_include_gst !== false,
    subtotal: toNum(inv.subtotal),
    cgst: toNum(inv.cgst),
    sgst: toNum(inv.sgst),
    round_off: toNum(inv.round_off),
    grand_total: toNum(inv.grand_total),
    paid_amount: toNum(inv.paid_amount),
    balance_due: toNum(inv.balance_due),
    note: toStr(inv.note),
    lines: lines
      .map((l) => ({
        position: toNum(l.position),
        item_id: toStr(l.item_id),
        description: String(l.description ?? ''),
        unit: toStr(l.unit) as StockUnit | null,
        hsn: toStr(l.hsn),
        qty: toNum(l.qty),
        rate: toNum(l.rate),
        discount: toNum(l.discount),
        gst_rate: toNum(l.gst_rate),
        taxable: toNum(l.taxable),
        cgst: toNum(l.cgst),
        sgst: toNum(l.sgst),
        line_total: toNum(l.line_total),
      }))
      .sort((a, b) => a.position - b.position),
    payments: payments.map((p) => ({
      id: String(p.id),
      amount: toNum(p.amount),
      method: p.method as PaymentMethod,
      paid_on: String(p.paid_on),
      note: toStr(p.note),
      voided: p.voided_at !== null && p.voided_at !== undefined,
      void_reason: toStr(p.void_reason),
      created_by_name: toStr((p.created_by_profile as { full_name?: string } | null)?.full_name),
    })),
  };
}
