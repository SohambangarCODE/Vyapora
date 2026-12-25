import { formatMoney } from '@vyapora/payroll';
import { formatQty, invoiceTotals, lineTotals, type TaxOptions } from '@vyapora/shared';
import type { TFunction } from 'i18next';
import { escapeHtml } from '@/billing/invoice-html';
import { dateTime, km } from './format';
import { carName, type JobDetail } from './use-workshop';

export interface JobCardBusiness {
  name: string;
  address: string | null;
  phone: string | null;
  gstin: string | null;
}

/**
 * The job card as an A4 page, to hand to (or WhatsApp to) the customer: the check-in record they agreed
 * to at the counter, the estimate with which lines they approved, and a signature line. Every value is
 * escaped. Before delivery it says the prices are an estimate.
 */
export function jobCardHtml(
  job: JobDetail,
  o: { business: JobCardBusiness; tax: TaxOptions; t: TFunction },
): string {
  const { t, tax, business: b } = o;
  const lang = t('billing.pdf.lang');
  const e = (s: string | number) => escapeHtml(String(s));
  const money = (n: number) => e(formatMoney(n));
  const asInput = (l: JobDetail['lines'][number]) => ({
    qty: l.qty,
    rate: l.rate,
    discount: l.discount,
    gstRate: l.gst_rate,
  });
  const totals = invoiceTotals(job.lines.map(asInput), tax);
  const approvals = new Map(job.approvals.map((a) => [a.id, a]));
  const delivered = job.status === 'delivered';

  const rows = job.lines
    .map((l, i) => {
      const a = l.approval_id ? approvals.get(l.approval_id) : undefined;
      const ok = a
        ? t('workshop.pdf.approvedBy', {
            by: a.approved_by,
            method: t(`workshop.methods.${a.method}`),
          })
        : l.approval_id
          ? t('workshop.job.approved')
          : t('workshop.pdf.notApproved');
      return (
        `<tr><td>${i + 1}</td><td>${e(l.description)}<div class="muted">${e(
          t(l.kind === 'part' ? 'workshop.job.part' : 'workshop.job.labour'),
        )}</div></td>` +
        `<td class="num">${e(formatQty(l.qty))}</td><td class="num">${money(l.rate)}</td>` +
        `<td class="num">${l.discount > 0 ? money(l.discount) : ''}</td>` +
        `<td class="num">${money(lineTotals(asInput(l), tax).total)}</td>` +
        `<td class="${l.approval_id ? 'ok' : 'wait'}">${e(ok)}</td></tr>`
      );
    })
    .join('');

  const field = (label: string, value: string | null | undefined) =>
    value ? `<div class="field"><span class="muted">${e(label)}</span><br>${e(value)}</div>` : '';

  return `<!DOCTYPE html><html lang="${e(lang)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(job.number)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: -apple-system, 'Segoe UI', Roboto, 'Noto Sans', 'Noto Sans Devanagari', sans-serif; color: #111; font-size: 12px; }
  h1 { font-size: 18px; margin: 0; }
  .head { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
  .muted { color: #666; font-size: 11px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; margin-bottom: 10px; }
  .box { border: 1px solid #ccc; border-radius: 6px; padding: 8px; margin-bottom: 10px; }
  .field { margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border-bottom: 1px solid #ddd; padding: 5px 4px; text-align: left; vertical-align: top; }
  th { background: #f3f3f3; font-size: 11px; }
  .num { text-align: right; white-space: nowrap; }
  .ok { color: #166534; font-size: 11px; }
  .wait { color: #b45309; font-size: 11px; font-weight: 700; }
  .total { text-align: right; font-size: 15px; font-weight: 700; margin-top: 8px; }
  .sign { margin-top: 40px; display: flex; justify-content: space-between; }
  .sign div { border-top: 1px solid #111; padding-top: 4px; width: 40%; text-align: center; }
</style></head><body>
<div class="head">
  <div><h1>${e(b.name)}</h1>
    ${b.address ? `<div>${e(b.address)}</div>` : ''}
    ${b.phone ? `<div>${e(b.phone)}</div>` : ''}
    ${b.gstin ? `<div>GSTIN ${e(b.gstin)}</div>` : ''}</div>
  <div style="text-align:right"><h1>${e(t('workshop.pdf.title'))}</h1>
    <div>${e(job.number)}</div>
    <div class="muted">${e(dateTime(job.created_at, lang))}</div>
    <div><b>${e(t(`workshop.status.${job.status}`))}</b></div></div>
</div>
<div class="grid">
  <div class="box">${field(t('workshop.pdf.vehicle'), [job.reg_no, carName(job)].filter(Boolean).join(' · '))}
    ${field(t('workshop.pdf.customer'), [job.customer_name, job.customer_phone].filter(Boolean).join(' · '))}
    ${job.rework_number ? field('', t('workshop.job.reworkOf', { number: job.rework_number })) : ''}</div>
  <div class="box">${field(t('workshop.pdf.promised'), job.promised_at ? dateTime(job.promised_at, lang) : null)}
    ${field(t('workshop.pdf.mechanics'), job.mechanic_names.join(', ') || null)}
    ${delivered && job.delivered_at ? field(t('workshop.status.delivered'), dateTime(job.delivered_at, lang)) : ''}</div>
</div>
<div class="box"><b>${e(t('workshop.pdf.checkIn'))}</b>
  <div>${e(t('workshop.job.odometer', { km: km(job.odometer_km) }))} · ${e(
    t('workshop.job.fuel', { level: t(`workshop.fuelLevels.${job.fuel_level}`) }),
  )}</div>
  ${field(t('workshop.job.complaint'), job.complaint)}
  ${field(t('workshop.job.condition'), job.condition_note)}
  ${field(t('workshop.job.belongings'), job.belongings)}
</div>
<b>${e(t(delivered ? 'workshop.pdf.title' : 'workshop.pdf.estimate'))}</b>
<table><thead><tr><th>#</th><th>${e(t('workshop.pdf.lineCol'))}</th><th class="num">${e(t('billing.pdf.qty'))}</th>
<th class="num">${e(t('billing.pdf.rate'))}</th><th class="num">${e(t('billing.pdf.discount'))}</th>
<th class="num">${e(t('billing.pdf.amount'))}</th><th>${e(t('workshop.pdf.status'))}</th></tr></thead>
<tbody>${rows}</tbody></table>
${tax.chargeGst ? `<div class="num muted">CGST ${money(totals.cgst)} · SGST ${money(totals.sgst)}</div>` : ''}
<div class="total">${e(t('workshop.job.total', { amount: formatMoney(totals.grandTotal) }))}</div>
${delivered && job.parts_returned ? `<p>${e(t('workshop.job.partsReturned'))}</p>` : ''}
${!delivered && job.status !== 'cancelled' ? `<p class="muted">${e(t('workshop.pdf.noPrice'))}</p>` : ''}
<div class="sign"><div>${e(t('workshop.pdf.signature'))}</div><div>${e(b.name)}</div></div>
</body></html>`;
}
