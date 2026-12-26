import { formatMoney } from '@vyapora/payroll';
import type { TFunction } from 'i18next';
import { escapeHtml } from '@/billing/invoice-html';
import { fullDate } from '@/workshop/format';
import { monthLabel } from './format';
import type { ReceiptDetail } from './use-tuition';

/** The fee receipt as an A5-ish page for the parent. Every value is escaped; a cancelled receipt says so. */
export function receiptHtml(r: ReceiptDetail, t: TFunction): string {
  const lang = t('billing.pdf.lang');
  const e = (s: string | number) => escapeHtml(String(s));
  const rows = r.lines
    .map((l) => `<tr><td>${e(monthLabel(l.period, lang))}</td><td>${e(l.batch_name ?? '')}</td><td class="num">${e(formatMoney(l.amount))}</td></tr>`)
    .join('');
  return `<!DOCTYPE html><html lang="${e(lang)}"><head><meta charset="utf-8" />
<style>
  body { font-family: sans-serif; font-size: 13px; color: #111; padding: 24px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 12px; }
  .muted { color: #555; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th, td { border-bottom: 1px solid #ddd; padding: 6px 4px; text-align: left; }
  .num { text-align: right; }
  .total { text-align: right; font-size: 16px; font-weight: 700; }
  .void { color: #b91c1c; font-size: 20px; font-weight: 700; border: 2px solid #b91c1c; padding: 6px; text-align: center; }
  .sign { margin-top: 40px; text-align: right; }
</style></head><body>
<div class="head">
  <div><h1>${e(r.biz_name)}</h1>${r.biz_address ? `<div>${e(r.biz_address)}</div>` : ''}${r.biz_phone ? `<div>${e(r.biz_phone)}</div>` : ''}</div>
  <div style="text-align:right"><h1>${e(t('tuition.receipt.title'))}</h1><div>${e(r.number)}</div><div class="muted">${e(fullDate(r.paid_on, lang))}</div></div>
</div>
${r.status === 'cancelled' ? `<div class="void">${e(t('billing.pdf.cancelled'))}${r.cancel_reason ? ` — ${e(r.cancel_reason)}` : ''}</div>` : ''}
<div><b>${e(t('tuition.receipt.student'))}:</b> ${e(r.student_name)}${r.class_label ? ` (${e(r.class_label)})` : ''}</div>
${r.guardian_name || r.guardian_phone ? `<div><b>${e(t('tuition.receipt.parent'))}:</b> ${e([r.guardian_name, r.guardian_phone].filter(Boolean).join(' · '))}</div>` : ''}
<table><thead><tr><th>${e(t('tuition.receipt.month'))}</th><th>${e(t('tuition.receipt.batch'))}</th><th class="num">${e(t('billing.pdf.amount'))}</th></tr></thead>
<tbody>${rows}</tbody></table>
<div class="total">${e(t('tuition.receipt.total', { amount: formatMoney(r.amount) }))}</div>
<div>${e(t('tuition.receipt.paidBy', { method: t(`billing.methods.${r.method}`) }))}</div>
${r.note ? `<div class="muted">${e(t('tuition.receipt.note', { note: r.note }))}</div>` : ''}
<div class="sign">${e(t('tuition.receipt.signature'))}<br/>${e(r.biz_name)}</div>
<p class="muted">${e(t('billing.pdf.generated'))}</p>
</body></html>`;
}
