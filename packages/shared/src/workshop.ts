import { z } from 'zod';
import { normalizeIndianPhone, PAYMENT_METHODS } from './billing';

export const FUEL_LEVELS = [0, 25, 50, 75, 100] as const;
export type FuelLevel = (typeof FUEL_LEVELS)[number];
export const JOB_STATUSES = ['open', 'in_progress', 'ready', 'delivered', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
/** Statuses a job can move between before it is delivered or cancelled. */
export const OPEN_STATUSES = ['open', 'in_progress', 'ready'] as const;
export const VEHICLE_FUELS = ['petrol', 'diesel', 'cng', 'electric', 'other'] as const;
export type VehicleFuel = (typeof VEHICLE_FUELS)[number];
export const APPROVAL_METHODS = ['in_person', 'phone', 'whatsapp'] as const;
export type ApprovalMethod = (typeof APPROVAL_METHODS)[number];
export const PHOTO_STAGES = ['check_in', 'work'] as const;
export type PhotoStage = (typeof PHOTO_STAGES)[number];
export const MAX_JOB_PHOTOS = 10;
export const MAX_MECHANICS = 5;
export const MAX_KM = 9_999_999;

/** "mh 12-ab 1234" → "MH12AB1234"; null unless 4–12 letters/digits remain. */
export function normalizeRegNo(s: string): string | null {
  const v = s.replace(/[\s.-]/g, '').toUpperCase();
  return /^[A-Z0-9]{4,12}$/.test(v) ? v : null;
}

/** 1 → "JC-0001"; never truncates past 9999. */
export function formatJobNo(n: number): string {
  return `JC-${String(n).padStart(4, '0')}`;
}

/** A wa.me link that opens WhatsApp with the text filled in; null without a valid Indian phone. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const n = phone ? normalizeIndianPhone(phone) : null;
  return n ? `https://wa.me/91${n}?text=${encodeURIComponent(text)}` : null;
}

/** True when the promised time has passed and the car isn't delivered or cancelled. */
export function isOverdue(promisedAt: string | null, status: JobStatus, now: Date): boolean {
  if (!promisedAt || !(OPEN_STATUSES as readonly string[]).includes(status)) return false;
  return new Date(promisedAt).getTime() < now.getTime();
}

// ---------------------------------------------------------------- forms
const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalText = (max: number) =>
  z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const wholeKm = z.coerce.number().int().min(0).max(MAX_KM);

export const vehicleSchema = z.object({
  customerId: z.string().min(1),
  regNo: z.string().transform((s, ctx) => {
    const n = normalizeRegNo(s);
    if (!n) ctx.addIssue({ code: 'custom', message: 'regNo' });
    return n ?? s;
  }),
  make: optionalText(40),
  model: optionalText(40),
  fuel: z.preprocess(blankToUndefined, z.enum(VEHICLE_FUELS).optional()),
  year: z.preprocess(
    blankToUndefined,
    z.coerce
      .number()
      .int()
      .min(1950)
      .max(new Date().getFullYear() + 1)
      .optional(),
  ),
  note: optionalText(200),
});

export const jobCardSchema = z.object({
  vehicleId: z.string().min(1),
  odometerKm: wholeKm,
  fuelLevel: z.coerce
    .number()
    .refine((f) => (FUEL_LEVELS as readonly number[]).includes(f), { message: 'fuel' }),
  complaint: z.string().trim().min(1).max(500),
  conditionNote: optionalText(500),
  belongings: optionalText(200),
  promisedAt: z.preprocess(blankToUndefined, z.string().optional()),
  mechanicIds: z
    .array(z.string().min(1))
    .max(MAX_MECHANICS)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'duplicate' }),
  reworkOf: z.preprocess(blankToUndefined, z.string().optional()),
});

export const approvalSchema = z.object({
  method: z.enum(APPROVAL_METHODS),
  approvedBy: z.string().trim().min(1).max(80),
  note: optionalText(200),
});

export const deliverySchema = z
  .object({
    payment: z.object({
      mode: z.enum(['full', 'part', 'none']),
      amount: z.preprocess(blankToUndefined, z.coerce.number().min(0).optional()),
      method: z.enum(PAYMENT_METHODS),
    }),
    partsReturned: z.boolean(),
    nextServiceOn: z.preprocess(blankToUndefined, isoDate.optional()),
    nextServiceKm: z.preprocess(blankToUndefined, wholeKm.optional()),
  })
  .refine((d) => d.payment.mode !== 'part' || (d.payment.amount ?? 0) > 0, {
    path: ['payment', 'amount'],
    message: 'amount required',
  });

export type VehicleForm = z.infer<typeof vehicleSchema>;
export type JobCardForm = z.infer<typeof jobCardSchema>;
export type ApprovalForm = z.infer<typeof approvalSchema>;
export type DeliveryForm = z.infer<typeof deliverySchema>;
