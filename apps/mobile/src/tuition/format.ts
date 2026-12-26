import { formatTime } from '@vyapora/shared';
import type { TFunction } from 'i18next';

/** '2026-12-01' → "Dec 2026" in the app's language. */
export function monthLabel(period: string, language: string): string {
  const d = new Date(Number(period.slice(0, 4)), Number(period.slice(5, 7)) - 1, 1);
  return d.toLocaleDateString(`${language}-IN`, { month: 'short', year: 'numeric' });
}

/** [1, 3, 5] → "Mon, Wed, Fri"; every day → "Every day". */
export function daysLabel(days: readonly number[], t: TFunction): string {
  if (days.length === 7) return t('tuition.everyDay');
  return [...days].sort().map((d) => t(`tuition.days.${d}`)).join(', ');
}

/** "Mon, Wed, Fri · 5:00 pm–6:00 pm". */
export function scheduleLabel(b: { days: readonly number[]; start_time: string; end_time: string }, t: TFunction): string {
  return `${daysLabel(b.days, t)} · ${formatTime(b.start_time)}–${formatTime(b.end_time)}`;
}

/** "5:00 pm–6:00 pm". */
export const timeRange = (b: { start_time: string; end_time: string }) =>
  `${formatTime(b.start_time)}–${formatTime(b.end_time)}`;
