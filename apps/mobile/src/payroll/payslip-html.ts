import {
  DEDUCTION_CODES,
  EARNING_CODES,
  formatMoney,
  type DaySummary,
  type PayLine,
} from '@vyapora/payroll';
import type { TFunction } from 'i18next';
import { i18n } from '@/i18n';
import { monthLabel } from './month-label';

export interface PayslipHtmlInput {
  business: { name: string; address?: string | null };
  staffName: string;
  designation?: string | null;
  month: string;
  lines: PayLine[];
  days: DaySummary;
  gross: number;
  deductions: number;
  net: number;
  paidAt?: string | null;
  paidVia?: string | null;
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const hours = (minutes: number) => (Math.round((minutes / 60) * 10) / 10).toString();

/** A self-contained A4-friendly payslip page in the app's language; every value from the database is escaped. */
export function payslipHtml(p: PayslipHtmlInput, t: TFunction): string {
  const e = (s: string | number) => escapeHtml(String(s));
  const lang = i18n.language || 'en';
  const rows = (codes: readonly string[]) =>
    p.lines
      .filter((l) => codes.includes(l.code))
      .map(
        (l) =>
          `<tr><td>${e(t(`payroll.lines.${l.code}`))}${l.note ? `<div class="note">${e(l.note)}</div>` : ''}</td>` +
          `<td class="amt">${e(formatMoney(l.amount))}</td></tr>`,
      )
      .join('');
  const d = p.days;
  const dayRows: [string, string | number][] = [
    ['payslip.paidDays', d.paidDays],
    ['payslip.present', d.present],
    ['payslip.halfDay', d.halfDay],
    ['payslip.absent', d.absent],
    ['payslip.paidLeave', d.paidLeave],
    ['payslip.unpaidLeave', d.unpaidLeave],
    ['payslip.holiday', d.holiday],
    ['payslip.weeklyOff', d.weeklyOff],
    ['payslip.workedHours', hours(d.workedMinutes)],
    ['payslip.otHours', hours(d.otMinutes)],
  ];
  const paid =
    p.paidAt && p.paidVia
      ? `<p class="paid">${e(t('payslip.paid', { date: p.paidAt, via: t(`payroll.paidVia.${p.paidVia}`) }))}</p>`
      : '';

  return `<!DOCTYPE html>
<html lang="${e(lang)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${e(t('payslip.title'))}</title>
<style>
  body { font-family: -apple-system, Roboto, 'Noto Sans', 'Noto Sans Devanagari', Arial, sans-serif; color: #1a1a1a; margin: 32px; }
  h1 { font-size: 22px; margin: 0; }
  .muted { color: #666; font-size: 13px; margin: 2px 0; }
  h2 { font-size: 16px; margin: 24px 0 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td { padding: 6px 0; border-bottom: 1px solid #eee; vertical-align: top; }
  .amt { text-align: right; white-space: nowrap; }
  .note { color: #666; font-size: 12px; }
  .total td { font-weight: 700; border-bottom: none; }
  .net { margin-top: 16px; padding: 12px; background: #f3f6f4; border-radius: 8px; font-size: 18px; font-weight: 700; display: flex; justify-content: space-between; }
  .paid { color: #1b7f3b; font-weight: 600; }
  .foot { margin-top: 32px; color: #999; font-size: 11px; }
</style>
</head>
<body>
  <h1>${e(p.business.name)}</h1>
  ${p.business.address ? `<p class="muted">${e(p.business.address)}</p>` : ''}
  <h2>${e(t('payslip.month', { month: monthLabel(p.month, lang) }))}</h2>
  <table>
    <tr><td>${e(t('payslip.employee'))}</td><td class="amt">${e(p.staffName)}</td></tr>
    ${p.designation ? `<tr><td>${e(t('payslip.designation'))}</td><td class="amt">${e(p.designation)}</td></tr>` : ''}
  </table>
  <h2>${e(t('payslip.earnings'))}</h2>
  <table>${rows(EARNING_CODES)}<tr class="total"><td>${e(t('payroll.gross'))}</td><td class="amt">${e(formatMoney(p.gross))}</td></tr></table>
  <h2>${e(t('payslip.deductions'))}</h2>
  <table>${rows(DEDUCTION_CODES)}<tr class="total"><td>${e(t('payroll.deductions'))}</td><td class="amt">${e(formatMoney(p.deductions))}</td></tr></table>
  <div class="net"><span>${e(t('payslip.net'))}</span><span>${e(formatMoney(p.net))}</span></div>
  ${paid}
  <h2>${e(t('payslip.days'))}</h2>
  <table>${dayRows.map(([k, v]) => `<tr><td>${e(t(k))}</td><td class="amt">${e(v)}</td></tr>`).join('')}</table>
  <p class="foot">${e(t('payslip.generated'))}</p>
</body>
</html>`;
}

/** payslip-2026-01-ravi-kumar.pdf */
export function payslipFileName(month: string, staffName: string): string {
  const slug = staffName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `payslip-${month.slice(0, 7)}${slug ? `-${slug}` : ''}.pdf`;
}
