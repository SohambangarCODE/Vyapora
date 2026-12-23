import { describe, expect, it } from 'vitest';
import { createBusinessSchema } from './domain';

describe('createBusinessSchema', () => {
  it('applies default geofence radius', () => {
    expect(createBusinessSchema.parse({ name: 'Sharma Auto', type: 'workshop' }).geofenceRadiusM).toBe(150);
  });

  it('trims name and rejects names shorter than 2 chars', () => {
    expect(createBusinessSchema.safeParse({ name: ' A ', type: 'salon' }).success).toBe(false);
    expect(createBusinessSchema.parse({ name: '  Glow Salon ', type: 'salon' }).name).toBe('Glow Salon');
  });

  it('rejects lat without lng', () => {
    expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'generic', lat: 18.5 }).success).toBe(false);
  });

  it('accepts lat with lng', () => {
    expect(
      createBusinessSchema.safeParse({ name: 'Ok Name', type: 'generic', lat: 18.5, lng: 73.8 }).success,
    ).toBe(true);
  });

  it('rejects radius outside 50..1000', () => {
    expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'generic', geofenceRadiusM: 20 }).success).toBe(false);
    expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'generic', geofenceRadiusM: 1001 }).success).toBe(false);
  });

  it('rejects unknown business type', () => {
    expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'gym' }).success).toBe(false);
  });
});
