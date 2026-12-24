import { addMonths, monthStart } from '@vyapora/shared';

export const REPORT_PRESETS = ['today', 'month', 'lastMonth', 'custom'] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];
export interface Period {
  from: string;
  to: string;
}

const DAY = 86_400_000;
const isIso = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** The dates a preset covers on `today` (YYYY-MM-DD). Custom has no dates of its own. */
export function periodRange(preset: Exclude<ReportPreset, 'custom'>, today: string): Period {
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'month') return { from: monthStart(today), to: today };
  const from = addMonths(monthStart(today), -1);
  const end = new Date(Date.parse(`${monthStart(today)}T00:00:00Z`) - DAY);
  return { from, to: end.toISOString().slice(0, 10) };
}

/** Why a custom period can't be reported on (an i18n key), or null. Same rule as the database: ≤ 366 days. */
export function rangeProblem(from: string, to: string): string | null {
  if (!isIso(from) || !isIso(to)) return 'billing.invoices.invalidDate';
  if (from > to) return 'billing.reports.reversed';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY + 1;
  return days > 366 ? 'billing.reports.tooLong' : null;
}
