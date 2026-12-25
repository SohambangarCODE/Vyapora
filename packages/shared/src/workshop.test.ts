import { describe, expect, it } from 'vitest';
import {
  approvalSchema,
  deliverySchema,
  formatJobNo,
  isOverdue,
  jobCardSchema,
  normalizeRegNo,
  vehicleSchema,
  whatsappLink,
} from './workshop';

const uuid = '11111111-1111-4111-8111-111111111111';
const uuid2 = '22222222-2222-4222-8222-222222222222';

describe('normalizeRegNo', () => {
  it('strips spaces, dashes and dots and upper-cases', () => {
    expect(normalizeRegNo('mh 12-ab 1234')).toBe('MH12AB1234');
    expect(normalizeRegNo('KA.01.MJ.9999')).toBe('KA01MJ9999');
  });
  it('refuses too short, too long or odd characters', () => {
    expect(normalizeRegNo('AB1')).toBeNull();
    expect(normalizeRegNo('MH12AB12345678')).toBeNull();
    expect(normalizeRegNo('MH12/AB')).toBeNull();
    expect(normalizeRegNo('')).toBeNull();
  });
});

describe('formatJobNo', () => {
  it('pads to four digits and never truncates', () => {
    expect(formatJobNo(1)).toBe('JC-0001');
    expect(formatJobNo(10000)).toBe('JC-10000');
  });
});

describe('whatsappLink', () => {
  it('builds a wa.me link with the Indian number and encoded text', () => {
    expect(whatsappLink('+91 98765 43210', 'Hi & bye')).toBe(
      'https://wa.me/919876543210?text=Hi%20%26%20bye',
    );
  });
  it('is null without a valid phone', () => {
    expect(whatsappLink('', 'x')).toBeNull();
    expect(whatsappLink(null, 'x')).toBeNull();
    expect(whatsappLink('12345', 'x')).toBeNull();
  });
});

describe('isOverdue', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  it('is true only for a past promise on an open job', () => {
    expect(isOverdue('2026-12-25T09:00:00Z', 'in_progress', now)).toBe(true);
    expect(isOverdue('2026-12-25T11:00:00Z', 'open', now)).toBe(false);
    expect(isOverdue('2026-12-25T09:00:00Z', 'delivered', now)).toBe(false);
    expect(isOverdue('2026-12-25T09:00:00Z', 'cancelled', now)).toBe(false);
    expect(isOverdue(null, 'open', now)).toBe(false);
  });
});

describe('vehicleSchema', () => {
  it('normalises the registration number', () => {
    const v = vehicleSchema.parse({
      customerId: uuid,
      regNo: 'mh12 ab 1234',
      make: 'Maruti',
      model: '',
    });
    expect(v.regNo).toBe('MH12AB1234');
    expect(v.model).toBeUndefined();
  });
  it('rejects a bad registration number, fuel or year', () => {
    expect(vehicleSchema.safeParse({ customerId: uuid, regNo: 'AB' }).success).toBe(false);
    expect(
      vehicleSchema.safeParse({ customerId: uuid, regNo: 'MH12AB1234', fuel: 'coal' }).success,
    ).toBe(false);
    expect(
      vehicleSchema.safeParse({ customerId: uuid, regNo: 'MH12AB1234', year: 1900 }).success,
    ).toBe(false);
  });
});

describe('jobCardSchema', () => {
  const ok = {
    vehicleId: uuid,
    odometerKm: 45000,
    fuelLevel: 50,
    complaint: 'Brake noise',
    mechanicIds: [],
  };
  it('accepts a minimal check-in', () => {
    expect(jobCardSchema.safeParse(ok).success).toBe(true);
  });
  it('rejects fuel 30, an empty complaint, negative km and six mechanics', () => {
    expect(jobCardSchema.safeParse({ ...ok, fuelLevel: 30 }).success).toBe(false);
    expect(jobCardSchema.safeParse({ ...ok, complaint: '  ' }).success).toBe(false);
    expect(jobCardSchema.safeParse({ ...ok, odometerKm: -1 }).success).toBe(false);
    expect(jobCardSchema.safeParse({ ...ok, odometerKm: 1.5 }).success).toBe(false);
    const six = Array.from({ length: 6 }, (_, i) => `${uuid.slice(0, -1)}${i}`);
    expect(jobCardSchema.safeParse({ ...ok, mechanicIds: six }).success).toBe(false);
  });
  it('rejects the same mechanic twice', () => {
    expect(jobCardSchema.safeParse({ ...ok, mechanicIds: [uuid2, uuid2] }).success).toBe(false);
  });
});

describe('approvalSchema', () => {
  it('needs a method and who approved', () => {
    expect(approvalSchema.safeParse({ method: 'phone', approvedBy: 'Asha' }).success).toBe(true);
    expect(approvalSchema.safeParse({ method: 'sms', approvedBy: 'Asha' }).success).toBe(false);
    expect(approvalSchema.safeParse({ method: 'phone', approvedBy: ' ' }).success).toBe(false);
  });
});

describe('deliverySchema', () => {
  const ok = { payment: { mode: 'full', method: 'cash' }, partsReturned: false };
  it('accepts full, none and a part payment with an amount', () => {
    expect(deliverySchema.safeParse(ok).success).toBe(true);
    expect(
      deliverySchema.safeParse({ ...ok, payment: { mode: 'none', method: 'cash' } }).success,
    ).toBe(true);
    expect(
      deliverySchema.safeParse({ ...ok, payment: { mode: 'part', amount: 500, method: 'upi' } })
        .success,
    ).toBe(true);
  });
  it('rejects a part payment of 0 and a bad next-service km', () => {
    expect(
      deliverySchema.safeParse({ ...ok, payment: { mode: 'part', amount: 0, method: 'upi' } })
        .success,
    ).toBe(false);
    expect(deliverySchema.safeParse({ ...ok, nextServiceKm: -5 }).success).toBe(false);
  });
});
