import { describe, expect, it } from 'vitest';
import {
  adjustDueSchema,
  batchSchema,
  collectFeeSchema,
  enrolSchema,
  formatTime,
  runsOn,
  splitInstalments,
  studentSchema,
} from './tuition';

describe('splitInstalments', () => {
  it('rounds each down to the paisa; the last takes the remainder', () => {
    expect(splitInstalments(1000, 3)).toEqual([333.33, 333.33, 333.34]);
    expect(splitInstalments(3000, 3)).toEqual([1000, 1000, 1000]);
    expect(splitInstalments(500, 1)).toEqual([500]);
    expect(splitInstalments(0.05, 2)).toEqual([0.02, 0.03]);
  });
});

describe('runsOn', () => {
  it('matches the weekday of an ISO date, Sunday = 0', () => {
    expect(runsOn([0], '2026-12-27')).toBe(true); // a Sunday
    expect(runsOn([1, 3, 5], '2026-12-28')).toBe(true); // Monday
    expect(runsOn([1, 3, 5], '2026-12-29')).toBe(false);
  });
});

describe('formatTime', () => {
  it('shows 12-hour times', () => {
    expect(formatTime('17:00:00')).toBe('5:00 pm');
    expect(formatTime('09:30')).toBe('9:30 am');
    expect(formatTime('12:05:00')).toBe('12:05 pm');
    expect(formatTime('00:15')).toBe('12:15 am');
  });
});

describe('studentSchema', () => {
  it('tidies a valid student', () => {
    const r = studentSchema.parse({
      name: ' Riya ',
      classLabel: '',
      guardianName: 'Sunil',
      guardianPhone: '+91 98220 12345',
      studentPhone: '',
      joinedOn: '2026-12-01',
      note: '',
    });
    expect(r).toEqual({
      name: 'Riya',
      guardianName: 'Sunil',
      guardianPhone: '9822012345',
      joinedOn: '2026-12-01',
    });
  });
  it('refuses a short name and a bad phone', () => {
    expect(studentSchema.safeParse({ name: 'R' }).success).toBe(false);
    expect(studentSchema.safeParse({ name: 'Riya', guardianPhone: '12345' }).success).toBe(false);
  });
});

describe('batchSchema', () => {
  const ok = { name: 'Maths 10th', days: [1, 3, 5], startTime: '17:00', endTime: '18:00' };
  it('accepts a batch and coerces numbers', () => {
    expect(batchSchema.parse({ ...ok, capacity: '30', monthlyFee: '1500', subject: '' })).toEqual({
      ...ok,
      capacity: 30,
      monthlyFee: 1500,
    });
  });
  it('refuses no days, bad times and an end before the start', () => {
    expect(batchSchema.safeParse({ ...ok, days: [] }).success).toBe(false);
    expect(batchSchema.safeParse({ ...ok, startTime: '5pm' }).success).toBe(false);
    expect(batchSchema.safeParse({ ...ok, endTime: '16:00' }).success).toBe(false);
    expect(batchSchema.safeParse({ ...ok, capacity: '0' }).success).toBe(false);
  });
});

describe('enrolSchema', () => {
  it('needs instalments only for a course fee', () => {
    expect(
      enrolSchema.safeParse({
        batchId: 'b',
        startsOn: '2026-12-01',
        plan: 'monthly',
        amount: '1500',
      }).success,
    ).toBe(true);
    expect(
      enrolSchema.safeParse({
        batchId: 'b',
        startsOn: '2026-12-01',
        plan: 'course',
        amount: '9000',
      }).success,
    ).toBe(false);
    expect(
      enrolSchema.parse({
        batchId: 'b',
        startsOn: '2026-12-01',
        plan: 'course',
        amount: '9000',
        instalments: '3',
      }).instalments,
    ).toBe(3);
    expect(
      enrolSchema.parse({ batchId: 'b', startsOn: '2026-12-01', plan: 'free', amount: '' }).amount,
    ).toBe(0);
  });
});

describe('collectFeeSchema and adjustDueSchema', () => {
  it('needs a positive amount and a reason', () => {
    expect(
      collectFeeSchema.safeParse({
        amount: '0',
        method: 'cash',
        paidOn: '2026-12-01',
        dueIds: ['d'],
      }).success,
    ).toBe(false);
    expect(
      collectFeeSchema.parse({
        amount: '500',
        method: 'upi',
        paidOn: '2026-12-01',
        dueIds: [],
        note: '',
      }),
    ).toEqual({ amount: 500, method: 'upi', paidOn: '2026-12-01', dueIds: [] });
    expect(adjustDueSchema.safeParse({ amount: '0', reason: '' }).success).toBe(false);
    expect(adjustDueSchema.parse({ amount: '0', reason: 'scholarship' })).toEqual({
      amount: 0,
      reason: 'scholarship',
    });
  });
});
