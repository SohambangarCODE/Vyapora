import { csvCell } from '@/lib/csv';
import { invoiceBadge, type InvoiceStatus } from './invoice-view';

export interface InvoiceCsvRow {
  number: string;
  invoice_date: string;
  customer_name: string | null;
  customer_gstin: string | null;
  subtotal: number;
  cgst: number;
  sgst: number;
  round_off: number;
  grand_total: number;
  paid_amount: number;
  balance_due: number;
  status: InvoiceStatus;
}

const STATUS = {
  paid: 'Paid',
  part: 'Part paid',
  unpaid: 'Unpaid',
  cancelled: 'Cancelled',
} as const;
const money = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

/** The period's invoices for the accountant: header, then one row per invoice in the given order. */
export function invoicesCsv(rows: InvoiceCsvRow[]): string {
  const lines = rows.map((r) =>
    [
      csvCell(r.number),
      r.invoice_date,
      csvCell(r.customer_name ?? 'Walk-in'),
      csvCell(r.customer_gstin ?? ''),
      money(r.subtotal),
      money(r.cgst),
      money(r.sgst),
      money(r.round_off),
      money(r.grand_total),
      money(r.paid_amount),
      money(r.balance_due),
      STATUS[invoiceBadge(r)],
    ].join(','),
  );
  return (
    [
      'Number,Date,Customer,Customer GSTIN,Taxable,CGST,SGST,Round off,Total,Paid,Balance,Status',
      ...lines,
    ].join('\n') + '\n'
  );
}
