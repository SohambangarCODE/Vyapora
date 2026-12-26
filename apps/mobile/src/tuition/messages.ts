import { formatMoney } from '@vyapora/payroll';
import type { TFunction } from 'i18next';
import { fullDate } from '@/workshop/format';
import { monthLabel } from './format';

/** A polite fee reminder to a parent, listing the months due. */
export function feeReminderText(
  o: { parent: string | null; student: string; business: string; amount: number; periods: string[] },
  t: TFunction,
  language: string,
): string {
  return t('tuition.messages.reminder', {
    parent: o.parent ?? t('tuition.messages.parent'),
    student: o.student,
    business: o.business,
    amount: formatMoney(o.amount),
    months: o.periods.map((p) => monthLabel(p, language)).join(', '),
  });
}

/** Tells a parent their child missed a class. */
export function absentText(
  o: { parent: string | null; student: string; batch: string; business: string; date: string },
  t: TFunction,
  language: string,
): string {
  return t('tuition.messages.absent', {
    parent: o.parent ?? t('tuition.messages.parent'),
    student: o.student,
    batch: o.batch,
    business: o.business,
    date: fullDate(o.date, language),
  });
}

/** Confirms a payment, with the receipt number. */
export function receiptText(
  o: { parent: string | null; student: string; business: string; amount: number; date: string; number: string },
  t: TFunction,
  language: string,
): string {
  return t('tuition.messages.receipt', {
    parent: o.parent ?? t('tuition.messages.parent'),
    student: o.student,
    business: o.business,
    amount: formatMoney(o.amount),
    date: fullDate(o.date, language),
    number: o.number,
  });
}
