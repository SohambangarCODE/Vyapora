import { describe, expect, it } from 'vitest';
import {
  allocateAdvance,
  computePayroll,
  computePayslip,
  totals,
  type DayStatus,
  type OpenAdvance,
  type PayDay,
  type StaffPayInput,
} from './index';

const MONTH = '2026-01-01'; // 31 days; Sundays are the 4th, 11th, 18th and 25th
const SUNDAYS = new Set([4, 11, 18, 25]);
const date = (d: number) => `2026-01-${String(d).padStart(2, '0')}`;

/** Days `from`..`to` of January: Sundays weekly off, the rest present unless `set` says otherwise. */
function days(
  from = 1,
  to = 31,
  set: Record<number, Partial<PayDay> & { status?: DayStatus }> = {},
): PayDay[] {
  const out: PayDay[] = [];
  for (let d = from; d <= to; d++) {
    const base: PayDay = SUNDAYS.has(d)
      ? { date: date(d), status: 'weekly_off', paidLeave: false, workedMinutes: 0, otMinutes: 0 }
      : { date: date(d), status: 'present', paidLeave: false, workedMinutes: 480, otMinutes: 0 };
    out.push({ ...base, ...set[d] });
  }
  return out;
}

const staff = (over: Partial<StaffPayInput> = {}): StaffPayInput => ({
  staffId: 's1',
  name: 'Ravi',
  payType: 'monthly',
  baseRate: 31000,
  otRate: null,
  days: days(),
  adjustments: [],
  advances: [],
  ...over,
});

const advance = (over: Partial<OpenAdvance> = {}): OpenAdvance => ({
  id: 'a1',
  givenOn: '2026-01-10',
  outstanding: 5000,
  recoveryMode: 'full',
  instalmentAmount: null,
  startMonth: MONTH,
  ...over,
});

const slip = (input: StaffPayInput, periodDays: 'calendar' | 26 | 30 = 'calendar') =>
  computePayslip(input, MONTH, 31, periodDays);
const line = (p: ReturnType<typeof slip>, code: string) =>
  p.lines.find((l) => l.code === code)?.amount;

describe('monthly pay on calendar days', () => {
  it('a full month with 4 weekly offs pays the whole base', () => {
    const p = slip(staff());
    expect(line(p, 'base')).toBe(31000);
    expect(p.days.paidDays).toBe(31);
    expect(p.net).toBe(31000);
  });

  it('2 absences and 1 half day on 31000 pay 31000 × 28.5 / 31', () => {
    const p = slip(
      staff({
        days: days(1, 31, {
          5: { status: 'absent' },
          6: { status: 'absent' },
          7: { status: 'half_day' },
        }),
      }),
    );
    expect(line(p, 'base')).toBe(28500);
    expect(p.days).toMatchObject({ absent: 2, halfDay: 1, paidDays: 28.5 });
  });

  it('unpaid leave is not paid, paid leave is', () => {
    const p = slip(
      staff({
        days: days(1, 31, {
          5: { status: 'leave', paidLeave: true },
          6: { status: 'leave', paidLeave: true },
          7: { status: 'leave', paidLeave: false },
        }),
      }),
    );
    expect(line(p, 'base')).toBe(30000);
    expect(p.days).toMatchObject({ paidLeave: 2, unpaidLeave: 1 });
  });

  it('joining on the 16th pays only the 16 employed days', () => {
    expect(line(slip(staff({ days: days(16, 31) })), 'base')).toBe(16000);
  });

  it('leaving on the 10th pays only the 10 employed days', () => {
    expect(line(slip(staff({ days: days(1, 10) })), 'base')).toBe(10000);
  });

  it('holidays are paid', () => {
    expect(line(slip(staff({ days: days(1, 31, { 26: { status: 'holiday' } }) })), 'base')).toBe(
      31000,
    );
  });
});

describe('monthly pay on a fixed 26 days', () => {
  it('a full month pays exactly base; each absence costs base ÷ 26', () => {
    expect(line(slip(staff({ baseRate: 26000 }), 26), 'base')).toBe(26000);
    const two = staff({
      baseRate: 26000,
      days: days(1, 31, { 5: { status: 'absent' }, 6: { status: 'absent' } }),
    });
    expect(line(slip(two, 26), 'base')).toBe(24000);
  });

  it('a full February (24 working days) still pays exactly base on 26', () => {
    // Feb 2026: 28 days, Sundays the 1st, 8th, 15th and 22nd.
    const feb: PayDay[] = [];
    for (let d = 1; d <= 28; d++) {
      const day = `2026-02-${String(d).padStart(2, '0')}`;
      feb.push(
        [1, 8, 15, 22].includes(d)
          ? { date: day, status: 'weekly_off', paidLeave: false, workedMinutes: 0, otMinutes: 0 }
          : { date: day, status: 'present', paidLeave: false, workedMinutes: 480, otMinutes: 0 },
      );
    }
    const p = computePayslip(staff({ baseRate: 26000, days: feb }), '2026-02-01', 28, 26);
    expect(line(p, 'base')).toBe(26000);
    expect(p.days.paidDays).toBe(26);
    const halfAndUnpaid = feb.map((d) =>
      d.date === '2026-02-02'
        ? { ...d, status: 'half_day' as const }
        : d.date === '2026-02-03'
          ? { ...d, status: 'leave' as const }
          : d,
    );
    // ½ day + 1 unpaid leave day = 1.5 days × 1000
    expect(
      line(
        computePayslip(staff({ baseRate: 26000, days: halfAndUnpaid }), '2026-02-01', 28, 26),
        'base',
      ),
    ).toBe(24500);
  });

  it('weekly offs are not paid days', () => {
    // 16th–31st: 16 days, of which the 18th and 25th are Sundays → 14 working days
    expect(line(slip(staff({ baseRate: 26000, days: days(16, 31) }), 26), 'base')).toBe(14000);
  });
});

describe('monthly pay on a fixed 30 days', () => {
  it('a full month pays exactly base even with 4 weekly offs', () => {
    const p = slip(staff({ baseRate: 30000 }), 30);
    expect(line(p, 'base')).toBe(30000);
    expect(p.days.paidDays).toBe(30);
  });

  it('each absence costs base ÷ 30', () => {
    const two = staff({
      baseRate: 30000,
      days: days(1, 31, { 5: { status: 'absent' }, 6: { status: 'absent' } }),
    });
    expect(line(slip(two, 30), 'base')).toBe(28000);
  });

  it('someone who joins mid-month is paid per working day, never more than base', () => {
    // 16th–31st: 14 working days
    expect(line(slip(staff({ baseRate: 30000, days: days(16, 31) }), 30), 'base')).toBe(14000);
  });
});

describe('daily and hourly pay', () => {
  it('daily: rate × (present + half ÷ 2), leave and holidays unpaid', () => {
    const set: Record<number, Partial<PayDay>> = {};
    let present = 0;
    for (let d = 1; d <= 31; d++) {
      if (SUNDAYS.has(d)) continue;
      if (present < 20) {
        present++;
        continue;
      }
      set[d] = { status: 'absent', workedMinutes: 0 };
    }
    set[28] = { status: 'half_day' };
    set[29] = { status: 'half_day' };
    set[30] = { status: 'leave', paidLeave: true };
    set[31] = { status: 'holiday' };
    const p = slip(staff({ payType: 'daily', baseRate: 800, days: days(1, 31, set) }));
    expect(p.days.present).toBe(20);
    expect(line(p, 'base')).toBe(16800);
  });

  it('hourly: rate × worked hours; with an OT rate, overtime minutes move to the overtime line', () => {
    const set: Record<number, Partial<PayDay>> = {};
    let n = 0;
    for (let d = 1; d <= 31; d++) {
      if (SUNDAYS.has(d)) continue;
      set[d] =
        n < 15 ? { workedMinutes: 600, otMinutes: 40 } : { status: 'absent', workedMinutes: 0 };
      n++;
    }
    const p = slip(
      staff({ payType: 'hourly', baseRate: 100, otRate: 150, days: days(1, 31, set) }),
    );
    expect(p.days).toMatchObject({ workedMinutes: 9000, otMinutes: 600 });
    expect(line(p, 'base')).toBe(14000);
    expect(line(p, 'overtime')).toBe(1500);
  });

  it('hourly without an OT rate pays every worked minute at the base rate', () => {
    const p = slip(
      staff({
        payType: 'hourly',
        baseRate: 60,
        days: days(1, 1, { 1: { workedMinutes: 600, otMinutes: 60 } }),
      }),
    );
    expect(line(p, 'base')).toBe(600);
    expect(line(p, 'overtime')).toBeUndefined();
  });
});

describe('overtime and adjustments', () => {
  it('overtime line only when an OT rate is set', () => {
    const d = days(1, 31, { 5: { otMinutes: 120 } });
    expect(line(slip(staff({ days: d })), 'overtime')).toBeUndefined();
    expect(line(slip(staff({ days: d, otRate: 200 })), 'overtime')).toBe(400);
  });

  it('bonus and commission add; fine and deduction subtract', () => {
    const p = slip(
      staff({
        adjustments: [
          { kind: 'bonus', amount: 1000, note: 'Diwali' },
          { kind: 'commission', amount: 500, note: null },
          { kind: 'fine', amount: 200, note: 'late' },
          { kind: 'deduction', amount: 300, note: null },
        ],
      }),
    );
    expect(p).toMatchObject({ gross: 32500, deductions: 500, net: 32000 });
    expect(line(p, 'bonus')).toBe(1000);
    expect(line(p, 'fine')).toBe(200);
  });
});

describe('advances', () => {
  it('advance in full is deducted when it fits', () => {
    const p = slip(staff({ baseRate: 20000, advances: [advance()] }));
    expect(line(p, 'advance')).toBe(5000);
    expect(p.net).toBe(15000);
    expect(p.advanceOutstanding).toBe(5000);
  });

  it('advance deduction is capped at net pay; the rest stays outstanding', () => {
    const p = slip(staff({ baseRate: 3000, advances: [advance()] }));
    expect(line(p, 'advance')).toBe(3000);
    expect(p.net).toBe(0);
    expect(p.advanceOutstanding).toBe(5000);
  });

  it('the cap counts fines first', () => {
    const p = slip(
      staff({
        baseRate: 3000,
        advances: [advance()],
        adjustments: [{ kind: 'fine', amount: 1000, note: null }],
      }),
    );
    expect(line(p, 'advance')).toBe(2000);
    expect(p.net).toBe(0);
  });

  it('instalment recovers min(instalment, outstanding); manual recovers nothing', () => {
    const inst = slip(
      staff({
        advances: [
          advance({ recoveryMode: 'instalment', instalmentAmount: 1000, outstanding: 600 }),
        ],
      }),
    );
    expect(line(inst, 'advance')).toBe(600);
    const inst2 = slip(
      staff({ advances: [advance({ recoveryMode: 'instalment', instalmentAmount: 1000 })] }),
    );
    expect(line(inst2, 'advance')).toBe(1000);
    const manual = slip(staff({ advances: [advance({ recoveryMode: 'manual' })] }));
    expect(line(manual, 'advance')).toBeUndefined();
    expect(manual.advanceOutstanding).toBe(5000);
  });

  it('an advance starting next month is not recovered yet', () => {
    expect(
      line(slip(staff({ advances: [advance({ startMonth: '2026-02-01' })] })), 'advance'),
    ).toBeUndefined();
  });

  it('several open advances add their dues together', () => {
    const p = slip(
      staff({
        advances: [advance({ outstanding: 1000 }), advance({ id: 'a2', outstanding: 2000 })],
      }),
    );
    expect(line(p, 'advance')).toBe(3000);
    expect(p.advanceOutstanding).toBe(3000);
  });
});

describe('exact money', () => {
  it('amounts are exact to the paisa', () => {
    expect(
      line(
        slip(staff({ baseRate: 10000, days: days(1, 31, { 5: { status: 'absent' } }) })),
        'base',
      ),
    ).toBe(9677.42);
  });

  it('totals do not drift', () => {
    expect(
      totals([
        { code: 'base', amount: 0.1, note: null },
        { code: 'bonus', amount: 0.2, note: null },
        { code: 'fine', amount: 0.3, note: null },
      ]),
    ).toEqual({ gross: 0.3, deductions: 0.3, net: 0 });
  });

  it('base is always a line, other zero lines are left out', () => {
    const p = slip(
      staff({
        days: days(1, 3, {
          1: { status: 'absent' },
          2: { status: 'absent' },
          3: { status: 'absent' },
        }),
      }),
    );
    expect(p.lines).toEqual([{ code: 'base', amount: 0, note: null }]);
  });
});

describe('computePayroll', () => {
  it('works out every staff member of the month', () => {
    const out = computePayroll({
      month: MONTH,
      daysInMonth: 31,
      periodDays: 'calendar',
      staff: [staff(), staff({ staffId: 's2', name: 'Asha', baseRate: 15500 })],
    });
    expect(out.map((p) => [p.staffId, p.net])).toEqual([
      ['s1', 31000],
      ['s2', 15500],
    ]);
  });
});

describe('which advance a recovery comes from', () => {
  const manual = advance({
    id: 'm',
    givenOn: '2026-01-01',
    outstanding: 5000,
    recoveryMode: 'manual',
  });
  const full = advance({ id: 'f', givenOn: '2026-01-20', outstanding: 1000 });
  const later = advance({
    id: 'l',
    givenOn: '2026-01-15',
    outstanding: 2000,
    startMonth: '2026-02-01',
  });
  const inst = advance({
    id: 'i',
    givenOn: '2026-01-02',
    outstanding: 3000,
    recoveryMode: 'instalment',
    instalmentAmount: 500,
  });

  it("the engine's advance line names each advance it recovers, and only what each is due", () => {
    const p = slip(staff({ advances: [manual, inst, later, full] }));
    const adv = p.lines.find((l) => l.code === 'advance')!;
    expect(adv.amount).toBe(1500);
    expect(adv.allocations).toEqual([
      { advanceId: 'i', amount: 500 },
      { advanceId: 'f', amount: 1000 },
    ]);
  });

  it('a hand-entered amount covers what is due first, then the oldest advance; less than due takes the oldest due first', () => {
    const all = [manual, inst, later, full];
    expect(allocateAdvance(2500, all, MONTH)).toEqual([
      // Listed oldest advance first: 1000 extra from the manual one, plus each due amount.
      { advanceId: 'm', amount: 1000 },
      { advanceId: 'i', amount: 500 },
      { advanceId: 'f', amount: 1000 },
    ]);
    expect(allocateAdvance(700, all, MONTH)).toEqual([
      { advanceId: 'i', amount: 500 },
      { advanceId: 'f', amount: 200 },
    ]);
    expect(allocateAdvance(0, all, MONTH)).toEqual([]);
    // Never more than an advance still owes.
    expect(allocateAdvance(99999, [full], MONTH)).toEqual([{ advanceId: 'f', amount: 1000 }]);
  });
});
