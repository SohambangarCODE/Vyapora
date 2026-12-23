import { z } from 'zod';

export const ADVANCE_PAID_VIA = ['cash', 'upi', 'bank'] as const;
export type AdvancePaidVia = (typeof ADVANCE_PAID_VIA)[number];
export const RECOVERY_MODES = ['full', 'instalment', 'manual'] as const;
export type RecoveryMode = (typeof RECOVERY_MODES)[number];
export const ADJUSTMENT_KINDS = ['bonus', 'commission', 'fine', 'deduction'] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];

/** Largest single advance, repayment or adjustment: ₹10,00,000. */
export const MAX_AMOUNT = 1_000_000;

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const firstOfMonth = z.string().regex(/^\d{4}-\d{2}-01$/);
const note = z.preprocess(blankToUndefined, z.string().trim().max(200).optional());
const hasPaise = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
/** Rupees typed into a text field: positive, at most ₹10,00,000, at most 2 decimals. */
const money = z.coerce
  .number()
  .positive()
  .max(MAX_AMOUNT)
  .refine(hasPaise, { message: 'at most 2 decimals' });
const requiredMoney = z.preprocess(blankToUndefined, money);
const optionalMoney = z.preprocess(blankToUndefined, money.optional());

/** "Give an advance" form. */
export const advanceSchema = z
  .object({
    amount: requiredMoney,
    givenOn: isoDate,
    paidVia: z.enum(ADVANCE_PAID_VIA),
    note,
    recoveryMode: z.enum(RECOVERY_MODES),
    instalmentAmount: optionalMoney,
    startMonth: firstOfMonth,
  })
  .refine((v) => v.recoveryMode !== 'instalment' || v.instalmentAmount !== undefined, {
    path: ['instalmentAmount'],
    message: 'instalment required',
  })
  .transform((v) => ({
    ...v,
    instalmentAmount: v.recoveryMode === 'instalment' ? v.instalmentAmount : undefined,
  }));

export type AdvanceFormValues = z.input<typeof advanceSchema>;
export type AdvanceFormInput = z.output<typeof advanceSchema>;

/** "Record a repayment" form: cash the worker paid back outside payroll. */
export const repaymentSchema = z.object({ amount: requiredMoney, onDate: isoDate, note });
export type RepaymentFormValues = z.input<typeof repaymentSchema>;
export type RepaymentFormInput = z.output<typeof repaymentSchema>;

/** Bonus, commission, fine or deduction for one month. */
export const adjustmentSchema = z.object({
  kind: z.enum(ADJUSTMENT_KINDS),
  amount: requiredMoney,
  note,
});
export type AdjustmentFormValues = z.input<typeof adjustmentSchema>;
export type AdjustmentFormInput = z.output<typeof adjustmentSchema>;

/** Monthly instalment that clears `amount` in `months` months, rounded up to the rupee. */
export function instalmentFor(amount: number, months: number): number {
  return Math.ceil(amount / Math.max(1, Math.floor(months)));
}

/** YYYY-MM-01 of the month a YYYY-MM-DD date falls in. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** YYYY-MM-01 of the month `n` months after (or before, if negative) `month`. */
export function addMonths(month: string, n: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + n;
  const year = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${year}-${String(mm + 1).padStart(2, '0')}-01`;
}

/** The `count` most recent months that have ended on `today`, newest first. */
export function lastMonths(today: string, count: number): string[] {
  const current = monthStart(today);
  return Array.from({ length: count }, (_, i) => addMonths(current, -(i + 1)));
}

/** True once `month` (YYYY-MM-01) is over on `today` — payroll can only be worked out then. */
export function isMonthOver(month: string, today: string): boolean {
  return addMonths(month, 1) <= today;
}
