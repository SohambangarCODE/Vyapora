import { fromPaise, toPaise } from './money';

export type DayStatus = 'present' | 'half_day' | 'absent' | 'leave' | 'holiday' | 'weekly_off';

export interface PayDay {
  date: string;
  status: DayStatus;
  /** For `leave` days: the leave type is paid. */
  paidLeave: boolean;
  workedMinutes: number;
  otMinutes: number;
}

/** How monthly pay is prorated: calendar days of the month, or a fixed 26 / 30 working days. */
export type PeriodDays = 'calendar' | 26 | 30;
export type AdjustmentKind = 'bonus' | 'commission' | 'fine' | 'deduction';

export interface OpenAdvance {
  id: string;
  givenOn: string;
  outstanding: number;
  recoveryMode: 'full' | 'instalment' | 'manual';
  instalmentAmount: number | null;
  /** First month (YYYY-MM-01) whose salary recovers it. */
  startMonth: string;
}

export interface StaffPayInput {
  staffId: string;
  name: string;
  payType: 'monthly' | 'daily' | 'hourly';
  baseRate: number;
  otRate: number | null;
  /** Only the days the person was employed in the month. */
  days: PayDay[];
  adjustments: { kind: AdjustmentKind; amount: number; note: string | null }[];
  advances: OpenAdvance[];
}

export interface PayrollInputs {
  month: string;
  daysInMonth: number;
  periodDays: PeriodDays;
  staff: StaffPayInput[];
}

export type LineCode =
  'base' | 'overtime' | 'bonus' | 'commission' | 'fine' | 'deduction' | 'advance';

export interface PayLine {
  code: LineCode;
  /** Always positive; the code says whether it adds or subtracts. */
  amount: number;
  note: string | null;
  /** Changed by hand on the draft. */
  edited?: boolean;
  /** Advance line only: which advance each part is recovered from (they add up to `amount`). */
  allocations?: AdvanceAllocation[];
}

export interface AdvanceAllocation {
  advanceId: string;
  amount: number;
}

export interface DaySummary {
  paidDays: number;
  present: number;
  halfDay: number;
  absent: number;
  paidLeave: number;
  unpaidLeave: number;
  holiday: number;
  weeklyOff: number;
  workedMinutes: number;
  otMinutes: number;
}

export interface PayslipDraft {
  staffId: string;
  name: string;
  lines: PayLine[];
  days: DaySummary;
  gross: number;
  deductions: number;
  net: number;
  /** Everything still owed on advances before this payslip. */
  advanceOutstanding: number;
}

export const EARNING_CODES: readonly LineCode[] = ['base', 'overtime', 'bonus', 'commission'];
export const DEDUCTION_CODES: readonly LineCode[] = ['fine', 'deduction', 'advance'];

function summarize(days: PayDay[], periodDays: PeriodDays, daysInMonth: number): DaySummary {
  const s: DaySummary = {
    paidDays: 0,
    present: 0,
    halfDay: 0,
    absent: 0,
    paidLeave: 0,
    unpaidLeave: 0,
    holiday: 0,
    weeklyOff: 0,
    workedMinutes: 0,
    otMinutes: 0,
  };
  for (const d of days) {
    s.workedMinutes += d.workedMinutes;
    s.otMinutes += d.otMinutes;
    if (d.status === 'present') s.present++;
    else if (d.status === 'half_day') s.halfDay++;
    else if (d.status === 'absent') s.absent++;
    else if (d.status === 'holiday') s.holiday++;
    else if (d.status === 'weekly_off') s.weeklyOff++;
    else if (d.paidLeave) s.paidLeave++;
    else s.unpaidLeave++;
  }
  const worked = s.present + s.halfDay / 2 + s.paidLeave + s.holiday;
  if (periodDays === 'calendar') s.paidDays = worked + s.weeklyOff;
  else if (days.length >= daysInMonth)
    // Employed all month on a fixed 26/30: the full month is N days and only lost days come off,
    // so perfect attendance pays exactly base whatever the month's number of working days.
    s.paidDays = Math.max(0, periodDays - (s.absent + s.unpaidLeave + s.halfDay / 2));
  // Joined or left mid-month: each working day is worth base ÷ N, never more than N days.
  else s.paidDays = Math.min(periodDays, worked);
  return s;
}

/** Base pay in paise. Halves are kept exact by working in half-days. */
function basePaise(
  input: StaffPayInput,
  s: DaySummary,
  daysInMonth: number,
  periodDays: PeriodDays,
): number {
  const rate = toPaise(input.baseRate);
  if (input.payType === 'daily') return Math.round((rate * (2 * s.present + s.halfDay)) / 2);
  if (input.payType === 'hourly') {
    const minutes = input.otRate != null ? s.workedMinutes - s.otMinutes : s.workedMinutes;
    return Math.round((rate * minutes) / 60);
  }
  const halves = 2 * s.paidDays;
  if (periodDays === 'calendar') return Math.round((rate * halves) / (2 * daysInMonth));
  return Math.round((rate * Math.min(halves, 2 * periodDays)) / (2 * periodDays));
}

/** What one advance is due this month under its own plan, in paise. */
function duePaise(a: OpenAdvance, month: string): number {
  if (a.startMonth > month) return 0;
  const owed = toPaise(a.outstanding);
  if (a.recoveryMode === 'full') return owed;
  if (a.recoveryMode === 'instalment') return Math.min(toPaise(a.instalmentAmount ?? 0), owed);
  return 0;
}

function advanceDuePaise(advances: OpenAdvance[], month: string): number {
  return advances.reduce((sum, a) => sum + duePaise(a, month), 0);
}

/**
 * Splits a recovery of `amount` across the person's open advances (oldest first, as listed): first what
 * each advance is due this month under its own plan, then anything extra from the oldest that still
 * owes money (manual and not-yet-started ones included, since the owner chose to take more).
 */
export function allocateAdvance(
  amount: number,
  advances: OpenAdvance[],
  month: string,
): AdvanceAllocation[] {
  let left = toPaise(amount);
  const taken = new Map<string, number>();
  const take = (a: OpenAdvance, cap: number) => {
    const t = Math.min(left, cap - (taken.get(a.id) ?? 0));
    if (t <= 0) return;
    taken.set(a.id, (taken.get(a.id) ?? 0) + t);
    left -= t;
  };
  for (const a of advances) take(a, duePaise(a, month));
  for (const a of advances) take(a, toPaise(a.outstanding));
  return advances
    .filter((a) => (taken.get(a.id) ?? 0) > 0)
    .map((a) => ({ advanceId: a.id, amount: fromPaise(taken.get(a.id)!) }));
}

export function totals(lines: PayLine[]): { gross: number; deductions: number; net: number } {
  let gross = 0;
  let deductions = 0;
  for (const l of lines) {
    if (EARNING_CODES.includes(l.code)) gross += toPaise(l.amount);
    else deductions += toPaise(l.amount);
  }
  return {
    gross: fromPaise(gross),
    deductions: fromPaise(deductions),
    net: fromPaise(gross - deductions),
  };
}

export function computePayslip(
  input: StaffPayInput,
  month: string,
  daysInMonth: number,
  periodDays: PeriodDays,
): PayslipDraft {
  const days = summarize(input.days, periodDays, daysInMonth);
  const paise: [LineCode, number, string | null][] = [
    ['base', basePaise(input, days, daysInMonth, periodDays), null],
  ];
  if (input.otRate != null && input.otRate > 0) {
    paise.push(['overtime', Math.round((toPaise(input.otRate) * days.otMinutes) / 60), null]);
  }
  for (const kind of ['bonus', 'commission', 'fine', 'deduction'] as const) {
    for (const a of input.adjustments.filter((x) => x.kind === kind))
      paise.push([kind, toPaise(a.amount), a.note]);
  }
  const before = paise.reduce((sum, [code, p]) => sum + (EARNING_CODES.includes(code) ? p : -p), 0);
  // Advance recovery never takes the salary below zero; what is left carries forward.
  paise.push([
    'advance',
    Math.min(advanceDuePaise(input.advances, month), Math.max(0, before)),
    null,
  ]);

  const lines: PayLine[] = paise
    .filter(([code, p]) => code === 'base' || p > 0)
    .map(([code, p, note]) =>
      code === 'advance'
        ? {
            code,
            amount: fromPaise(p),
            note,
            allocations: allocateAdvance(fromPaise(p), input.advances, month),
          }
        : { code, amount: fromPaise(p), note },
    );
  return {
    staffId: input.staffId,
    name: input.name,
    lines,
    days,
    ...totals(lines),
    advanceOutstanding: fromPaise(
      input.advances.reduce((sum, a) => sum + toPaise(a.outstanding), 0),
    ),
  };
}

export function computePayroll(inputs: PayrollInputs): PayslipDraft[] {
  return inputs.staff.map((s) =>
    computePayslip(s, inputs.month, inputs.daysInMonth, inputs.periodDays),
  );
}
