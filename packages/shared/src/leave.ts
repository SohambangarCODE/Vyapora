import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** "Apply for leave" form. Dates are YYYY-MM-DD strings, so comparing them as text is safe. */
export const leaveRequestSchema = z
  .object({
    leaveTypeId: z.uuid(),
    from: isoDate,
    to: isoDate,
    reason: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().trim().max(200).optional(),
    ),
  })
  .refine((v) => v.to >= v.from, { path: ['to'], message: 'to before from' });

export type LeaveRequestValues = z.input<typeof leaveRequestSchema>;
export type LeaveRequestInput = z.output<typeof leaveRequestSchema>;
