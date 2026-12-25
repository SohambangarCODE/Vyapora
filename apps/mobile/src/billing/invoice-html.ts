import { formatMoney } from '@vyapora/payroll';
import { STOCK_UNITS, amountInWords, formatQty, invoiceTitle, upiPayLink } from '@vyapora/shared';
import type { TFunction } from 'i18next';
import type { InvoiceView } from './invoice-view';
import { upiQrSvg } from './upi-qr';

/** Every word the invoice prints, already translated, so `invoiceHtml` stays a pure function. */
export interface InvoiceLabels {
  lang: string;
  title: string;
  number: string;
  date: string;
  billTo: string;
  walkIn: string;
  gstin: string;
  phone: string;
  description: string;
  hsn: string;
  qty: string;
  rate: string;
  discount: string;
  taxable: string;
  gstRate: string;
  amount: string;
  subtotal: string;
  cgst: string;
  sgst: string;
  roundOff: string;
  total: string;
  inWords: string;
  paid: string;
  balanceDue: string;
  taxSummary: string;
  cancelled: string;
  scanToPay: string;
  upiId: string;
  note: string;
  pricesIncludeGst: string;
  generated: string;
  units: Record<string, string>;
}

/** The labels for this invoice in the app's language (the title depends on GST and GSTIN). */
export function invoiceLabels(
  t: TFunction,
  inv: Pick<InvoiceView, 'charge_gst' | 'biz_gstin'>,
): InvoiceLabels {
  const title = invoiceTitle({ chargeGst: inv.charge_gst, gstin: inv.biz_gstin });
  const units: Record<string, string> = {};
  for (const u of STOCK_UNITS) units[u] = t(`inventory.units.${u}`);
  return {
    lang: t('billing.pdf.lang'),
    title: t(`billing.pdf.titles.${title}`),
    number: t('billing.pdf.number'),
    date: t('billing.pdf.date'),
    billTo: t('billing.pdf.billTo'),
    walkIn: t('billing.invoices.walkIn'),
    gstin: t('billing.pdf.gstin'),
    phone: t('billing.pdf.phone'),
    description: t('billing.pdf.description'),
    hsn: t('billing.pdf.hsn'),
    qty: t('billing.pdf.qty'),
    rate: t('billing.pdf.rate'),
    discount: t('billing.pdf.discount'),
    taxable: t('billing.pdf.taxable'),
    gstRate: t('billing.pdf.gstRate'),
    amount: t('billing.pdf.amount'),
    subtotal: t('billing.invoices.subtotal'),
    cgst: t('billing.invoices.cgst'),
    sgst: t('billing.invoices.sgst'),
    roundOff: t('billing.invoices.roundOff'),
    total: t('billing.invoices.total'),
    inWords: t('billing.pdf.inWords'),
    paid: t('billing.pdf.paid'),
    balanceDue: t('billing.customers.balanceDue'),
    taxSummary: t('billing.pdf.taxSummary'),
    cancelled: t('billing.pdf.cancelled'),
    scanToPay: t('billing.pdf.scanToPay'),
    upiId: t('billing.pdf.upiId'),
    note: t('billing.pdf.note'),
    pricesIncludeGst: t('billing.pdf.pricesIncludeGst'),
    generated: t('billing.pdf.generated'),
    units,
  };
}

export const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** 2026-12-20 → 20/12/2026 */
const indianDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
const pct = (r: number) => `${Number(r.toFixed(2))}%`;

/**
 * A self-contained A4 invoice page. Every value from the database is escaped. A UPI QR for the balance is
 * added only when a UPI ID is set, the invoice is active and something is still owed.
 */
export function invoiceHtml(
  inv: InvoiceView,
  opts: { upiId: string | null; labels: InvoiceLabels },
): string {
  const L = opts.labels;
  const e = (s: string | number) => escapeHtml(String(s));
  const money = (n: number) => e(formatMoney(n));
  const gst = inv.charge_gst;
  const cancelled = inv.status === 'cancelled';

  const lineRows = inv.lines
    .map((l, i) => {
      const unit = l.unit ? ` ${e(L.units[l.unit] ?? l.unit)}` : '';
      return (
        `<tr><td>${i + 1}</td><td>${e(l.description)}</td>` +
        (gst ? `<td>${e(l.hsn ?? '')}</td>` : '') +
        `<td class="num">${e(formatQty(l.qty))}${unit}</td>` +
        `<td class="num">${money(l.rate)}</td>` +
        `<td class="num">${l.discount > 0 ? money(l.discount) : ''}</td>` +
        (gst
          ? `<td class="num">${money(l.taxable)}</td><td class="num">${e(pct(l.gst_rate))}</td>`
          : '') +
        `<td class="num">${money(l.line_total)}</td></tr>`
      );
    })
    .join('');

  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number }>();
  for (const l of inv.lines) {
    const r = byRate.get(l.gst_rate) ?? { taxable: 0, cgst: 0, sgst: 0 };
    r.taxable = Math.round((r.taxable + l.taxable) * 100) / 100;
    r.cgst = Math.round((r.cgst + l.cgst) * 100) / 100;
    r.sgst = Math.round((r.sgst + l.sgst) * 100) / 100;
    byRate.set(l.gst_rate, r);
  }
  const summary = gst
    ? `<h3>${e(L.taxSummary)}</h3><table class="summary"><tr><th>${e(L.gstRate)}</th><th class="num">${e(L.taxable)}</th>` +
      `<th class="num">${e(L.cgst)}</th><th class="num">${e(L.sgst)}</th></tr>` +
      [...byRate.entries()]
        .sort(([a], [b]) => a - b)
        .map(
          ([rate, r]) =>
            `<tr><td>${e(pct(rate))}</td><td class="num">${money(r.taxable)}</td>` +
            `<td class="num">${money(r.cgst)}</td><td class="num">${money(r.sgst)}</td></tr>`,
        )
        .join('') +
      '</table>'
    : '';

  const showQr = !!opts.upiId && !cancelled && inv.balance_due > 0;
  const qr = showQr
    ? `<div class="qr">${upiQrSvg(
        upiPayLink({
          upiId: opts.upiId!,
          payee: inv.biz_name,
          amount: inv.balance_due,
          note: inv.number,
        }),
      )}<p>${e(L.scanToPay)} ${money(inv.balance_due)}<br />${e(L.upiId)}: ${e(opts.upiId!)}</p></div>`
    : '';

  const party = (lines: (string | null)[]) =>
    lines
      .filter((l): l is string => !!l)
      .map((l) => `<p class="muted">${l}</p>`)
      .join('');

  return `<!DOCTYPE html>
<html lang="${e(L.lang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${e(L.title)} ${e(inv.number)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  body { font-family: -apple-system, Roboto, 'Noto Sans', 'Noto Sans Devanagari', Arial, sans-serif; color: #1a1a1a; margin: 0; font-size: 13px; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #1a1a1a; padding-bottom: 12px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2.title { font-size: 20px; margin: 0 0 6px; text-align: right; letter-spacing: 0.5px; }
  h3 { font-size: 14px; margin: 18px 0 6px; }
  .right { text-align: right; }
  .muted { color: #555; margin: 2px 0; }
  .billto { margin-top: 14px; }
  .billto strong { font-size: 15px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th { text-align: left; font-size: 12px; color: #555; border-bottom: 1px solid #ccc; padding: 6px 4px; }
  td { padding: 6px 4px; border-bottom: 1px solid #eee; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  table.totals { width: 50%; margin-left: auto; }
  table.totals td { border-bottom: none; padding: 3px 4px; }
  .grand td { font-size: 16px; font-weight: 700; border-top: 2px solid #1a1a1a; }
  .words { font-style: italic; margin-top: 8px; }
  table.summary { width: 70%; }
  .due { margin-top: 12px; padding: 10px 12px; background: #f3f5f7; border-radius: 8px; display: flex; justify-content: space-between; font-size: 15px; font-weight: 700; }
  .qr { margin-top: 16px; display: flex; align-items: center; gap: 16px; }
  .qr svg { width: 140px; height: 140px; }
  .cancelled { margin-top: 14px; padding: 10px; border: 3px solid #cf222e; color: #cf222e; font-size: 24px; font-weight: 800; text-align: center; letter-spacing: 4px; }
  .cancelled div { font-size: 13px; font-weight: 400; letter-spacing: 0; }
  .footer { margin-top: 24px; text-align: center; color: #333; }
  .foot { margin-top: 18px; color: #999; font-size: 10px; text-align: center; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>${e(inv.biz_name)}</h1>
      ${party([
        inv.biz_address ? e(inv.biz_address) : null,
        inv.biz_phone ? `${e(L.phone)}: ${e(inv.biz_phone)}` : null,
        inv.biz_gstin ? `${e(L.gstin)}: ${e(inv.biz_gstin)}` : null,
      ])}
    </div>
    <div class="right">
      <h2 class="title">${e(L.title)}</h2>
      <p class="muted">${e(L.number)}: <strong>${e(inv.number)}</strong></p>
      <p class="muted">${e(L.date)}: ${e(indianDate(inv.invoice_date))}</p>
    </div>
  </div>
  ${cancelled ? `<div class="cancelled">${e(L.cancelled)}${inv.cancel_reason ? `<div>${e(inv.cancel_reason)}</div>` : ''}</div>` : ''}
  <div class="billto">
    <p class="muted">${e(L.billTo)}</p>
    <strong>${e(inv.customer_name ?? L.walkIn)}</strong>
    ${party([
      inv.customer_phone ? `${e(L.phone)}: ${e(inv.customer_phone)}` : null,
      inv.customer_gstin ? `${e(L.gstin)}: ${e(inv.customer_gstin)}` : null,
      inv.customer_address ? e(inv.customer_address) : null,
    ])}
  </div>
  <table class="lines">
    <tr><th>#</th><th>${e(L.description)}</th>${gst ? `<th>${e(L.hsn)}</th>` : ''}<th class="num">${e(L.qty)}</th><th class="num">${e(L.rate)}</th><th class="num">${e(L.discount)}</th>${gst ? `<th class="num">${e(L.taxable)}</th><th class="num">${e(L.gstRate)}</th>` : ''}<th class="num">${e(L.amount)}</th></tr>
    ${lineRows}
  </table>
  ${gst && inv.prices_include_gst ? `<p class="muted">${e(L.pricesIncludeGst)}</p>` : ''}
  <table class="totals">
    <tr><td>${e(L.subtotal)}</td><td class="num">${money(inv.subtotal)}</td></tr>
    ${gst ? `<tr><td>${e(L.cgst)}</td><td class="num">${money(inv.cgst)}</td></tr><tr><td>${e(L.sgst)}</td><td class="num">${money(inv.sgst)}</td></tr>` : ''}
    ${inv.round_off !== 0 ? `<tr><td>${e(L.roundOff)}</td><td class="num">${money(inv.round_off)}</td></tr>` : ''}
    <tr class="grand"><td>${e(L.total)}</td><td class="num">${money(inv.grand_total)}</td></tr>
  </table>
  <p class="words">${e(L.inWords)}: ${e(amountInWords(inv.grand_total))}</p>
  ${summary}
  <table class="totals">
    <tr><td>${e(L.paid)}</td><td class="num">${money(inv.paid_amount)}</td></tr>
  </table>
  <div class="due"><span>${e(L.balanceDue)}</span><span>${money(inv.balance_due)}</span></div>
  ${qr}
  ${inv.note ? `<p class="muted">${e(L.note)}: ${e(inv.note)}</p>` : ''}
  ${inv.biz_footer ? `<p class="footer">${e(inv.biz_footer)}</p>` : ''}
  <p class="foot">${e(L.generated)}</p>
</body>
</html>`;
}
