import { formatMoney } from '@vyapora/payroll';
import { formatQty, invoiceTotals, lineTotals, type TaxOptions } from '@vyapora/shared';
import type { TFunction } from 'i18next';
import { carName, type JobDetail, type JobLine } from './use-workshop';

const asInput = (l: JobLine) => ({
  qty: l.qty,
  rate: l.rate,
  discount: l.discount,
  gstRate: l.gst_rate,
});

/** The estimate for WhatsApp: the lines still waiting for the customer's OK (all lines if none wait). */
export function estimateMessage(
  t: TFunction,
  job: JobDetail,
  business: string,
  tax: TaxOptions,
): string {
  const pending = job.lines.filter((l) => !l.approval_id);
  const lines = pending.length ? pending : job.lines;
  const amounts = lines.map((l) => lineTotals(asInput(l), tax).total);
  return t('workshop.messages.estimate', {
    name: job.customer_name,
    car: carName(job) || job.reg_no,
    reg: job.reg_no,
    business,
    lines: lines
      .map((l, i) =>
        t('workshop.messages.line', {
          desc: l.description,
          qty: formatQty(l.qty),
          amount: formatMoney(amounts[i]!),
        }),
      )
      .join('\n'),
    total: formatMoney(amounts.reduce((s, a) => s + a, 0)),
  });
}

/** "Your car is ready" for WhatsApp, with the bill total. */
export function readyMessage(
  t: TFunction,
  job: JobDetail,
  business: string,
  tax: TaxOptions,
): string {
  return t('workshop.messages.ready', {
    name: job.customer_name,
    car: carName(job) || job.reg_no,
    reg: job.reg_no,
    business,
    amount: formatMoney(invoiceTotals(job.lines.map(asInput), tax).grandTotal),
  });
}
