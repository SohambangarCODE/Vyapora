import { describe, expect, it } from 'vitest';
import { staffFormSchema, toLocalDateString } from './staff';

const valid = {
  name: '  Asha Patil ',
  phone: '98765 43210',
  designation: 'Stylist',
  joinDate: '2026-12-01',
  shiftId: '',
  payType: 'monthly',
  baseRate: '15000',
  otRate: '',
  commissionPct: '10',
};

describe('staffFormSchema', () => {
  it('accepts valid input and converts numbers, trimming text and dropping blanks', () => {
    expect(staffFormSchema.parse(valid)).toEqual({
      name: 'Asha Patil',
      phone: '98765 43210',
      designation: 'Stylist',
      joinDate: '2026-12-01',
      shiftId: undefined,
      payType: 'monthly',
      baseRate: 15000,
      otRate: undefined,
      commissionPct: 10,
    });
  });

  it('rejects a 1-character name, a bad phone, a negative rate and 101% commission', () => {
    expect(staffFormSchema.safeParse({ ...valid, name: 'A' }).success).toBe(false);
    expect(staffFormSchema.safeParse({ ...valid, phone: 'call me' }).success).toBe(false);
    expect(staffFormSchema.safeParse({ ...valid, baseRate: '-1' }).success).toBe(false);
    expect(staffFormSchema.safeParse({ ...valid, commissionPct: '101' }).success).toBe(false);
  });

  it('requires a base rate', () => {
    expect(staffFormSchema.safeParse({ ...valid, baseRate: '' }).success).toBe(false);
  });
});

describe('toLocalDateString', () => {
  it('formats the local calendar date', () => {
    expect(toLocalDateString(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
