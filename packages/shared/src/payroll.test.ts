import { describe, expect, it } from 'vitest';
import {
  adjustmentSchema,
  advanceSchema,
  instalmentFor,
  isMonthOver,
  lastMonths,
  monthStart,
  repaymentSchema,
} from './payroll';

const advance = {
  amount: '5000',
  givenOn: '2026-01-10',
  paidVia: 'cash',
  recoveryMode: 'full',
  startMonth: '2026-01-01',
};

describe('advanceSchema', () => {
  it('advance schema needs an instalment amount only for instalment recovery', () => {
    expect(advanceSchema.safeParse(advance).success).toBe(true);
    expect(advanceSchema.safeParse({ ...advance, recoveryMode: 'manual' }).success).toBe(true);
    expect(advanceSchema.safeParse({ ...advance, recoveryMode: 'instalment' }).success).toBe(false);
    expect(
      advanceSchema.safeParse({ ...advance, recoveryMode: 'instalment', instalmentAmount: ' ' })
        .success,
    ).toBe(false);
    const ok = advanceSchema.parse({
      ...advance,
      recoveryMode: 'instalment',
      instalmentAmount: '1000',
    });
    expect(ok.instalmentAmount).toBe(1000);
  });
  it('turns the amount into a number, drops a blank note and trims it', () => {
    expect(advanceSchema.parse({ ...advance, note: '  ' })).toEqual({ ...advance, amount: 5000 });
    expect(advanceSchema.parse({ ...advance, note: ' Medical ' }).note).toBe('Medical');
  });
  it('amount must be positive, at most 10,00,000, with at most 2 decimals', () => {
    for (const amount of ['0', '-5', '1000000.01', '10.005', 'abc', '']) {
      expect(advanceSchema.safeParse({ ...advance, amount }).success).toBe(false);
    }
    expect(advanceSchema.safeParse({ ...advance, amount: '1000000' }).success).toBe(true);
    expect(advanceSchema.safeParse({ ...advance, amount: '10.5' }).success).toBe(true);
  });
  it('the start month must be the first of a month and the method one of cash/upi/bank', () => {
    expect(advanceSchema.safeParse({ ...advance, startMonth: '2026-01-15' }).success).toBe(false);
    expect(advanceSchema.safeParse({ ...advance, paidVia: 'cheque' }).success).toBe(false);
    expect(advanceSchema.safeParse({ ...advance, note: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('repaymentSchema and adjustmentSchema', () => {
  it('repayment needs a positive amount and a date', () => {
    expect(repaymentSchema.parse({ amount: '250', onDate: '2026-02-02' })).toEqual({
      amount: 250,
      onDate: '2026-02-02',
    });
    expect(repaymentSchema.safeParse({ amount: '0', onDate: '2026-02-02' }).success).toBe(false);
    expect(repaymentSchema.safeParse({ amount: '10', onDate: '' }).success).toBe(false);
  });
  it('adjustment needs a known kind and a positive amount', () => {
    expect(adjustmentSchema.parse({ kind: 'bonus', amount: '500', note: '' })).toEqual({
      kind: 'bonus',
      amount: 500,
    });
    expect(adjustmentSchema.safeParse({ kind: 'tip', amount: '5' }).success).toBe(false);
    expect(adjustmentSchema.safeParse({ kind: 'fine', amount: '0' }).success).toBe(false);
  });
});

describe('month helpers', () => {
  it('instalmentFor rounds up to the rupee', () => {
    expect(instalmentFor(5000, 3)).toBe(1667);
    expect(instalmentFor(6000, 3)).toBe(2000);
    expect(instalmentFor(100, 0)).toBe(100);
  });
  it('monthStart', () => {
    expect(monthStart('2026-02-28')).toBe('2026-02-01');
  });
  it('lastMonths lists finished months, newest first', () => {
    expect(lastMonths('2026-03-05', 3)).toEqual(['2026-02-01', '2026-01-01', '2025-12-01']);
    expect(lastMonths('2026-01-01', 1)).toEqual(['2025-12-01']);
  });
  it('isMonthOver', () => {
    expect(isMonthOver('2026-01-01', '2026-01-31')).toBe(false);
    expect(isMonthOver('2026-01-01', '2026-02-01')).toBe(true);
    expect(isMonthOver('2025-12-01', '2026-01-01')).toBe(true);
  });
});
