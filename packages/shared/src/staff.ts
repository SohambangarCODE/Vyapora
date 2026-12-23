import { z } from 'zod';

export const PAY_TYPES = ['monthly', 'daily', 'hourly'] as const;
export type PayType = (typeof PAY_TYPES)[number];

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalText = (schema: z.ZodString) => z.preprocess(blankToUndefined, schema.optional());
const optionalNumber = (min: number, max: number) => z.preprocess(blankToUndefined, z.coerce.number().min(min).max(max).optional());

/** Add/edit staff form. Text inputs come in as strings; numbers are converted, blanks dropped. */
export const staffFormSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: optionalText(z.string().trim().regex(/^[0-9+ -]{6,20}$/)),
  designation: optionalText(z.string().trim().max(40)),
  joinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftId: optionalText(z.string()),
  payType: z.enum(PAY_TYPES),
  baseRate: z.preprocess(blankToUndefined, z.coerce.number().min(0).max(10_000_000)),
  otRate: optionalNumber(0, 1_000_000),
  commissionPct: optionalNumber(0, 100),
});

export type StaffFormValues = z.input<typeof staffFormSchema>;
export type StaffFormInput = z.output<typeof staffFormSchema>;

/** The device's local calendar date as YYYY-MM-DD (not the UTC date). */
export function toLocalDateString(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
