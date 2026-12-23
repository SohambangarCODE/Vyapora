import { z } from 'zod';

export const BUSINESS_TYPES = ['workshop', 'tuition', 'salon', 'generic'] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const ROLES = ['owner', 'manager', 'staff'] as const;
export type Role = (typeof ROLES)[number];

export const PLANS = ['free', 'pro', 'business'] as const;
export type PlanKey = (typeof PLANS)[number];

export const GEOFENCE_DEFAULT_M = 150;
export const GEOFENCE_MIN_M = 50;
export const GEOFENCE_MAX_M = 1000;

export const createBusinessSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    type: z.enum(BUSINESS_TYPES),
    address: z.string().trim().max(200).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    geofenceRadiusM: z.number().int().min(GEOFENCE_MIN_M).max(GEOFENCE_MAX_M).default(GEOFENCE_DEFAULT_M),
  })
  .superRefine((v, ctx) => {
    if ((v.lat === undefined) !== (v.lng === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [v.lat === undefined ? 'lat' : 'lng'],
        message: 'lat and lng must be provided together',
      });
    }
  });

export type CreateBusinessInput = z.output<typeof createBusinessSchema>;
