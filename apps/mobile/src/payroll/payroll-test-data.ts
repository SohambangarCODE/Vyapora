import type { PayrollInputs } from '@vyapora/payroll';

/** January 2026 (Sundays 4/11/18/25): one monthly worker present every working day, one absent all month. */
const jan = (pick: (d: number, sunday: boolean) => string) =>
  Array.from({ length: 31 }, (_, i) => {
    const d = i + 1;
    const sunday = [4, 11, 18, 25].includes(d);
    const status = pick(d, sunday);
    return {
      date: `2026-01-${String(d).padStart(2, '0')}`,
      status: status as 'present',
      paidLeave: false,
      workedMinutes: status === 'present' ? 480 : 0,
      otMinutes: 0,
    };
  });

export const JAN = '2026-01-01';
export const INPUTS: PayrollInputs & { fingerprint: string } = {
  month: JAN,
  daysInMonth: 31,
  periodDays: 'calendar',
  fingerprint: 'fp-1',
  staff: [
    {
      staffId: 's1',
      name: 'Asha Patil',
      payType: 'monthly',
      baseRate: 31000,
      otRate: null,
      days: jan((_, sunday) => (sunday ? 'weekly_off' : 'present')),
      adjustments: [],
      advances: [],
    },
    {
      staffId: 's2',
      name: 'Ravi Kumar',
      payType: 'monthly',
      baseRate: 15500,
      otRate: null,
      days: jan((_, sunday) => (sunday ? 'weekly_off' : 'absent')),
      adjustments: [],
      advances: [
        {
          id: 'a1',
          givenOn: '2026-01-05',
          outstanding: 500,
          recoveryMode: 'full',
          instalmentAmount: null,
          startMonth: JAN,
        },
      ],
    },
  ],
};

const days = (paidDays: number, present: number) => ({
  paidDays,
  present,
  halfDay: 0,
  absent: 31 - paidDays,
  paidLeave: 0,
  unpaidLeave: 0,
  holiday: 0,
  weeklyOff: 4,
  workedMinutes: present * 480,
  otMinutes: 0,
});

export const RUN = {
  id: 'run-1',
  month: JAN,
  status: 'draft' as 'draft' | 'finalized',
  fingerprint: 'fp-1',
  payslips: [
    {
      id: 'p1',
      staff_id: 's1',
      gross: 31000,
      deductions: 0,
      net: 31000,
      paid_at: null,
      paid_via: null,
      breakdown: { lines: [{ code: 'base', amount: 31000, note: null }], days: days(31, 27) },
      staff: { name: 'Asha Patil', designation: 'Stylist' },
    },
    {
      id: 'p2',
      staff_id: 's2',
      gross: 2000,
      deductions: 500,
      net: 1500,
      paid_at: null,
      paid_via: null,
      breakdown: {
        lines: [
          { code: 'base', amount: 2000, note: null },
          { code: 'advance', amount: 500, note: null },
        ],
        days: days(4, 0),
      },
      staff: { name: 'Ravi Kumar', designation: null },
    },
  ],
};
