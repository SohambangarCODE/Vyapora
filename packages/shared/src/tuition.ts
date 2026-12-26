import { z } from 'zod';
import { normalizeIndianPhone, PAYMENT_METHODS } from './billing';

export const FEE_PLANS = ['monthly', 'course', 'free'] as const;
export type FeePlan = (typeof FEE_PLANS)[number];
export const MAX_INSTALMENTS = 24;
export const MAX_FEE = 1_000_000;
/** Weekday numbers as stored on a batch, Sunday = 0. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** A course fee in equal instalments rounded down to the paisa; the last takes the remainder (as the DB does). */
export function splitInstalments(total: number, n: number): number[] {
  const paise = Math.round(total * 100);
  const each = Math.floor(paise / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? paise - each * (n - 1) : each) / 100);
}

/** True when a batch meeting on `days` meets on this ISO date. */
export function runsOn(days: readonly number[], isoDate: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  return days.includes(new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay());
}

/** "17:00:00" → "5:00 pm". */
export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const hour = h! % 12 === 0 ? 12 : h! % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${h! < 12 ? 'am' : 'pm'}`;
}

// ---------------------------------------------------------------- forms
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const optionalPhone = z.preprocess(
  blankToUndefined,
  z
    .string()
    .transform((s, ctx) => {
      const n = normalizeIndianPhone(s);
      if (!n) ctx.addIssue({ code: 'custom', message: 'phone' });
      return n ?? s;
    })
    .optional(),
);
const money = z.coerce.number().min(0).max(MAX_FEE);

export const studentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  classLabel: optionalText(30),
  guardianName: optionalText(80),
  guardianPhone: optionalPhone,
  studentPhone: optionalPhone,
  joinedOn: z.preprocess(blankToUndefined, isoDate.optional()),
  note: optionalText(200),
});

export const batchSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    subject: optionalText(40),
    teacherStaffId: z.preprocess(blankToUndefined, z.string().optional()),
    days: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .refine((d) => new Set(d).size === d.length, { message: 'duplicate' }),
    startTime: clock,
    endTime: clock,
    capacity: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(500).optional()),
    monthlyFee: z.preprocess(blankToUndefined, money.optional()),
  })
  .refine((b) => b.endTime > b.startTime, { path: ['endTime'], message: 'order' });

export const enrolSchema = z
  .object({
    batchId: z.string().min(1),
    startsOn: isoDate,
    plan: z.enum(FEE_PLANS),
    amount: z.preprocess((v) => blankToUndefined(v) ?? 0, money),
    instalments: z.preprocess(
      blankToUndefined,
      z.coerce.number().int().min(1).max(MAX_INSTALMENTS).optional(),
    ),
  })
  .transform((e) => (e.plan === 'free' ? { ...e, amount: 0, instalments: undefined } : e))
  .refine((e) => e.plan !== 'course' || (e.instalments !== undefined && e.amount > 0), {
    path: ['instalments'],
    message: 'instalments',
  });

export const collectFeeSchema = z.object({
  amount: z.coerce.number().positive().max(10_000_000),
  method: z.enum(PAYMENT_METHODS),
  paidOn: isoDate,
  note: optionalText(200),
  dueIds: z.array(z.string().min(1)),
});

export const adjustDueSchema = z.object({
  amount: money,
  reason: z.string().trim().min(1).max(200),
});

export type StudentForm = z.infer<typeof studentSchema>;
export type BatchForm = z.infer<typeof batchSchema>;
export type EnrolForm = z.infer<typeof enrolSchema>;
export type CollectFeeForm = z.infer<typeof collectFeeSchema>;
export type AdjustDueForm = z.infer<typeof adjustDueSchema>;
