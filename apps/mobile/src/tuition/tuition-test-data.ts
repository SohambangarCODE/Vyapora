/** Rows shaped like Supabase returns them for the tuition screens' tests. */
import { toLocalDateString } from '@vyapora/shared';

export const OWNER = { id: 'biz-1', name: 'Bright Classes', type: 'tuition', role: 'owner', staffId: null };
export const TEACHER = { ...OWNER, role: 'staff', staffId: 's1' };

export const today = () => toLocalDateString(new Date());
const shift = (days: number) => toLocalDateString(new Date(Date.now() + days * 86_400_000));
export const daysAgo = (n: number) => shift(-n);
export const daysAhead = (n: number) => shift(n);

export const STUDENT = (over: Record<string, unknown> = {}) => ({
  id: 'st1',
  name: 'Riya Shah',
  class_label: '10th',
  guardian_name: 'Meena Shah',
  guardian_phone: '9876543210',
  student_phone: null,
  joined_on: '2026-06-01',
  note: null,
  active: true,
  batch_names: ['Maths 10'],
  balance_due: 3000,
  ...over,
});

export const ENROLLMENT = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  batch_id: 'b1',
  starts_on: '2026-06-01',
  ends_on: null,
  fee_plan: 'monthly',
  fee_amount: 1500,
  instalments: null,
  batch: { name: 'Maths 10', subject: 'Maths', start_time: '17:00:00', end_time: '18:00:00', days: [1, 3, 5] },
  ...over,
});

export const DUE = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  enrollment_id: 'e1',
  period: '2026-11-01',
  due_on: daysAgo(40),
  amount: 1500,
  paid: 0,
  adjust_reason: null,
  ...over,
});

export const DAY_BATCH = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  name: 'Maths 10',
  subject: 'Maths',
  start_time: '17:00:00',
  end_time: '18:00:00',
  teacher_name: 'Anil Sir',
  students: 12,
  marked: false,
  absent: 0,
  ...over,
});

export const ROSTER = (over: Record<string, unknown> = {}) => ({
  student_id: 'st1',
  name: 'Riya Shah',
  class_label: '10th',
  guardian_name: 'Meena Shah',
  guardian_phone: '9876543210',
  present: null,
  ...over,
});

/** `supabase.rpc` answering each function by name; anything unlisted resolves to null. */
export function rpcByName(rpc: jest.Mock, answers: Record<string, unknown>) {
  rpc.mockImplementation((name: string) =>
    Promise.resolve(
      answers[name] instanceof Error
        ? { data: null, error: answers[name] }
        : { data: name in answers ? answers[name] : null, error: null },
    ),
  );
}
