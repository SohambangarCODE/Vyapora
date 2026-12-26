import type {
  AdjustDueForm,
  BatchForm,
  CollectFeeForm,
  EnrolForm,
  FeePlan,
  PaymentMethod,
  StudentForm,
} from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

/** Characters PostgREST filters treat specially; dropped from search text. */
const searchText = (s: string) =>
  s
    .replace(/[%_,()\\.*:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const nullable = <T>(v: T | undefined | null) => (v ?? null) as T;

/** A mutation that refreshes everything Tuition shows (and the home dashboard). */
function useTuitionMutation<A, R>(fn: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['tuition'] });
    },
  });
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name as never, args as never);
  raise(error);
  return data as T;
}

/** Creates any monthly dues up to this month, so lists that read dues are current. */
const syncDues = (businessId: string) => rpc<null>('sync_fee_dues', { p_business_id: businessId });

// ---------------------------------------------------------------- students

export type ActiveFilter = 'active' | 'archived';

export interface StudentRow {
  id: string;
  name: string;
  class_label: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  student_phone: string | null;
  joined_on: string;
  note: string | null;
  active: boolean;
  batch_names: string[];
  balance_due: number;
}

/** Students; search by name, class or parent's phone. */
export function useStudents(businessId: string | null | undefined, search: string, filter: ActiveFilter = 'active') {
  const s = searchText(search);
  return useQuery({
    queryKey: ['tuition', businessId, 'students', filter, s],
    enabled: !!businessId,
    queryFn: async (): Promise<StudentRow[]> => {
      await syncDues(businessId!);
      let q = supabase
        .from('student_list')
        .select('id, name, class_label, guardian_name, guardian_phone, student_phone, joined_on, note, active, batch_names, balance_due')
        .eq('business_id', businessId!)
        .eq('active', filter === 'active');
      if (s) {
        const digits = s.replace(/\D/g, '');
        q = q.or(
          [`name.ilike.%${s}%`, `class_label.ilike.%${s}%`, digits.length >= 3 ? `guardian_phone.ilike.%${digits}%` : null]
            .filter(Boolean)
            .join(','),
        );
      }
      const { data, error } = await q.order('name').limit(300);
      raise(error);
      return (data ?? []) as unknown as StudentRow[];
    },
  });
}

export interface Enrollment {
  id: string;
  batch_id: string;
  starts_on: string;
  ends_on: string | null;
  fee_plan: FeePlan;
  fee_amount: number;
  instalments: number | null;
  batch: { name: string; subject: string | null; start_time: string; end_time: string; days: number[] } | null;
}

export interface FeeDue {
  id: string;
  enrollment_id: string;
  period: string;
  due_on: string;
  amount: number;
  paid: number;
  adjust_reason: string | null;
}

export interface ReceiptRow {
  id: string;
  number: string;
  paid_on: string;
  amount: number;
  method: PaymentMethod;
  status: 'active' | 'cancelled';
  student_id: string;
  student_name: string;
}

export interface StudentDetail extends StudentRow {
  enrollments: Enrollment[];
  dues: FeeDue[];
  receipts: ReceiptRow[];
  attendance: { present: number; total: number };
}

const RECEIPT_COLUMNS = 'id, number, paid_on, amount, method, status, student_id, student_name';

/** One student with batches, dues, receipts and attendance over the last 30 days. */
export function useStudent(businessId: string | null | undefined, studentId: string | undefined) {
  return useQuery({
    queryKey: ['tuition', businessId, 'student', studentId],
    enabled: !!businessId && !!studentId,
    queryFn: async (): Promise<StudentDetail> => {
      await syncDues(businessId!);
      const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      const [s, e, d, r, a] = await Promise.all([
        supabase
          .from('student_list')
          .select('id, name, class_label, guardian_name, guardian_phone, student_phone, joined_on, note, active, batch_names, balance_due')
          .eq('id', studentId!)
          .single(),
        supabase
          .from('enrollments')
          .select('id, batch_id, starts_on, ends_on, fee_plan, fee_amount, instalments, batch:batches(name, subject, start_time, end_time, days)')
          .eq('student_id', studentId!)
          .order('starts_on', { ascending: false }),
        supabase
          .from('fee_dues')
          .select('id, enrollment_id, period, due_on, amount, paid, adjust_reason')
          .eq('student_id', studentId!)
          .order('period'),
        supabase.from('fee_receipts').select(RECEIPT_COLUMNS).eq('student_id', studentId!).order('paid_on', { ascending: false }),
        supabase
          .from('student_attendance')
          .select('present, session:class_sessions!inner(on_date)')
          .eq('student_id', studentId!)
          .gte('session.on_date', since),
      ]);
      for (const x of [s, e, d, r, a]) raise(x.error);
      const marks = (a.data ?? []) as unknown as { present: boolean }[];
      return {
        ...(s.data as unknown as StudentRow),
        enrollments: (e.data ?? []) as unknown as Enrollment[],
        dues: (d.data ?? []) as unknown as FeeDue[],
        receipts: (r.data ?? []) as unknown as ReceiptRow[],
        attendance: { present: marks.filter((m) => m.present).length, total: marks.length },
      };
    },
  });
}

export function useSaveStudent() {
  return useTuitionMutation(
    async (a: { businessId: string; studentId: string | null; values: StudentForm }): Promise<string> =>
      rpc<string>('save_student', {
        p_business_id: a.businessId,
        p_student_id: a.studentId,
        p_name: a.values.name,
        p_class_label: nullable(a.values.classLabel),
        p_guardian_name: nullable(a.values.guardianName),
        p_guardian_phone: nullable(a.values.guardianPhone),
        p_student_phone: nullable(a.values.studentPhone),
        p_joined_on: nullable(a.values.joinedOn),
        p_note: nullable(a.values.note),
      }),
  );
}

export function useSetStudentActive() {
  return useTuitionMutation((a: { studentId: string; active: boolean }) =>
    rpc<null>('set_student_active', { p_student_id: a.studentId, p_active: a.active }),
  );
}

// ---------------------------------------------------------------- batches

export interface BatchRow {
  id: string;
  name: string;
  subject: string | null;
  teacher_staff_id: string | null;
  teacher_name: string | null;
  days: number[];
  start_time: string;
  end_time: string;
  capacity: number | null;
  monthly_fee: number | null;
  active: boolean;
  enrolled: number;
}

const BATCH_COLUMNS =
  'id, name, subject, teacher_staff_id, teacher_name, days, start_time, end_time, capacity, monthly_fee, active, enrolled';

export function useBatches(businessId: string | null | undefined, filter: ActiveFilter = 'active') {
  return useQuery({
    queryKey: ['tuition', businessId, 'batches', filter],
    enabled: !!businessId,
    queryFn: async (): Promise<BatchRow[]> => {
      const { data, error } = await supabase
        .from('batch_list')
        .select(BATCH_COLUMNS)
        .eq('business_id', businessId!)
        .eq('active', filter === 'active')
        .order('start_time')
        .order('name');
      raise(error);
      return (data ?? []) as unknown as BatchRow[];
    },
  });
}

export interface BatchStudent {
  enrollment_id: string;
  student_id: string;
  name: string;
  class_label: string | null;
  starts_on: string;
  fee_plan: FeePlan;
  fee_amount: number;
}

export interface BatchDetail extends BatchRow {
  students: BatchStudent[];
}

/** One batch with the students enrolled now. */
export function useBatch(batchId: string | undefined) {
  return useQuery({
    queryKey: ['tuition', 'batch', batchId],
    enabled: !!batchId,
    queryFn: async (): Promise<BatchDetail> => {
      const [b, e] = await Promise.all([
        supabase.from('batch_list').select(BATCH_COLUMNS).eq('id', batchId!).single(),
        supabase
          .from('enrollments')
          .select('id, student_id, starts_on, fee_plan, fee_amount, student:students(name, class_label)')
          .eq('batch_id', batchId!)
          .is('ends_on', null)
          .order('starts_on'),
      ]);
      raise(b.error);
      raise(e.error);
      const rows = (e.data ?? []) as unknown as {
        id: string;
        student_id: string;
        starts_on: string;
        fee_plan: FeePlan;
        fee_amount: number;
        student: { name: string; class_label: string | null } | null;
      }[];
      return {
        ...(b.data as unknown as BatchRow),
        students: rows
          .map((r) => ({
            enrollment_id: r.id,
            student_id: r.student_id,
            name: r.student?.name ?? '',
            class_label: r.student?.class_label ?? null,
            starts_on: r.starts_on,
            fee_plan: r.fee_plan,
            fee_amount: r.fee_amount,
          }))
          .sort((x, y) => x.name.localeCompare(y.name)),
      };
    },
  });
}

export function useSaveBatch() {
  return useTuitionMutation(
    async (a: { businessId: string; batchId: string | null; values: BatchForm }): Promise<string> =>
      rpc<string>('save_batch', {
        p_business_id: a.businessId,
        p_batch_id: a.batchId,
        p_name: a.values.name,
        p_subject: nullable(a.values.subject),
        p_teacher_staff_id: nullable(a.values.teacherStaffId),
        p_days: a.values.days,
        p_start_time: a.values.startTime,
        p_end_time: a.values.endTime,
        p_capacity: nullable(a.values.capacity),
        p_monthly_fee: nullable(a.values.monthlyFee),
      }),
  );
}

export function useSetBatchActive() {
  return useTuitionMutation((a: { batchId: string; active: boolean }) =>
    rpc<null>('set_batch_active', { p_batch_id: a.batchId, p_active: a.active }),
  );
}

// ---------------------------------------------------------------- enrolment and dues

export function useEnrol() {
  return useTuitionMutation((a: { studentId: string; values: EnrolForm }) =>
    rpc<string>('enroll_student', {
      p_student_id: a.studentId,
      p_batch_id: a.values.batchId,
      p_starts_on: a.values.startsOn,
      p_fee_plan: a.values.plan,
      p_fee_amount: a.values.amount,
      p_instalments: nullable(a.values.instalments),
    }),
  );
}

export function useEndEnrollment() {
  return useTuitionMutation((a: { enrollmentId: string; on: string }) =>
    rpc<null>('end_enrollment', { p_enrollment_id: a.enrollmentId, p_on: a.on }),
  );
}

export function useAdjustDue() {
  return useTuitionMutation((a: { dueId: string; values: AdjustDueForm }) =>
    rpc<null>('adjust_fee_due', { p_due_id: a.dueId, p_amount: a.values.amount, p_reason: a.values.reason }),
  );
}

export interface DueStudent {
  student_id: string;
  name: string;
  class_label: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  balance: number;
  dues: number;
  oldest_due_on: string;
  reminded_on: string | null;
  periods: string[];
}

/** Students who owe money today, oldest due first. */
export function useFeeDues(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['tuition', businessId, 'dues'],
    enabled: !!businessId,
    queryFn: () => rpc<DueStudent[]>('fee_dues_list', { p_business_id: businessId! }).then((r) => r ?? []),
  });
}

export function useMarkReminded() {
  return useTuitionMutation((a: { studentId: string }) => rpc<null>('mark_fee_reminded', { p_student_id: a.studentId }));
}

// ---------------------------------------------------------------- receipts

export function useCollectFee() {
  return useTuitionMutation((a: { businessId: string; studentId: string; values: CollectFeeForm }) =>
    rpc<string>('collect_fee', {
      p_business_id: a.businessId,
      p_student_id: a.studentId,
      p_amount: a.values.amount,
      p_method: a.values.method,
      p_paid_on: a.values.paidOn,
      p_note: nullable(a.values.note),
      p_due_ids: a.values.dueIds.length > 0 ? a.values.dueIds : null,
    }),
  );
}

export interface ReceiptDetail extends ReceiptRow {
  class_label: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  biz_name: string;
  biz_address: string | null;
  biz_phone: string | null;
  note: string | null;
  cancel_reason: string | null;
  lines: { amount: number; period: string; batch_name: string | null }[];
}

export function useReceipt(receiptId: string | undefined) {
  return useQuery({
    queryKey: ['tuition', 'receipt', receiptId],
    enabled: !!receiptId,
    queryFn: async (): Promise<ReceiptDetail> => {
      const [r, l] = await Promise.all([
        supabase
          .from('fee_receipts')
          .select(`${RECEIPT_COLUMNS}, class_label, guardian_name, guardian_phone, biz_name, biz_address, biz_phone, note, cancel_reason`)
          .eq('id', receiptId!)
          .single(),
        supabase
          .from('fee_receipt_lines')
          .select('amount, due:fee_dues(period, enrollment:enrollments(batch:batches(name)))')
          .eq('receipt_id', receiptId!),
      ]);
      raise(r.error);
      raise(l.error);
      const lines = ((l.data ?? []) as unknown as {
        amount: number;
        due: { period: string; enrollment: { batch: { name: string } | null } | null } | null;
      }[])
        .map((x) => ({ amount: x.amount, period: x.due?.period ?? '', batch_name: x.due?.enrollment?.batch?.name ?? null }))
        .sort((a, b) => a.period.localeCompare(b.period));
      return { ...(r.data as unknown as ReceiptDetail), lines };
    },
  });
}

/** Receipts in a month ('2026-12'), newest first. */
export function useReceipts(businessId: string | null | undefined, month: string) {
  return useQuery({
    queryKey: ['tuition', businessId, 'receipts', month],
    enabled: !!businessId,
    queryFn: async (): Promise<ReceiptRow[]> => {
      const [y, m] = month.split('-').map(Number) as [number, number];
      const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
      const { data, error } = await supabase
        .from('fee_receipts')
        .select(RECEIPT_COLUMNS)
        .eq('business_id', businessId!)
        .gte('paid_on', `${month}-01`)
        .lt('paid_on', next)
        .order('paid_on', { ascending: false })
        .order('number', { ascending: false });
      raise(error);
      return (data ?? []) as unknown as ReceiptRow[];
    },
  });
}

export function useCancelReceipt() {
  return useTuitionMutation((a: { receiptId: string; reason: string }) =>
    rpc<null>('cancel_fee_receipt', { p_receipt_id: a.receiptId, p_reason: a.reason }),
  );
}

// ---------------------------------------------------------------- attendance and today

export interface DayBatch {
  id: string;
  name: string;
  subject: string | null;
  start_time: string;
  end_time: string;
  teacher_name: string | null;
  students: number;
  marked: boolean;
  absent: number;
}

export interface TuitionToday {
  date: string;
  holiday: string | null;
  batches: DayBatch[];
  unmarked: number;
  due_total: number;
  due_students: number;
  collected_month: number;
  students: number;
}

export function useTuitionToday(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['tuition', businessId, 'today'],
    enabled: !!businessId && enabled,
    queryFn: () => rpc<TuitionToday>('tuition_today', { p_business_id: businessId!, p_date: null }),
  });
}

/** A teacher's batches today. */
export function useMyBatches(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['tuition', businessId, 'my-batches'],
    enabled: !!businessId && enabled,
    queryFn: () => rpc<DayBatch[]>('my_batches', { p_business_id: businessId!, p_date: null }).then((r) => r ?? []),
  });
}

export interface RosterStudent {
  student_id: string;
  name: string;
  class_label: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  present: boolean | null;
}

export function useRoster(batchId: string | undefined, date: string) {
  return useQuery({
    queryKey: ['tuition', 'roster', batchId, date],
    enabled: !!batchId && /^\d{4}-\d{2}-\d{2}$/.test(date),
    queryFn: () => rpc<RosterStudent[]>('batch_roster', { p_batch_id: batchId!, p_date: date }).then((r) => r ?? []),
  });
}

export function useMarkAttendance() {
  return useTuitionMutation((a: { batchId: string; date: string; absentIds: string[] }) =>
    rpc<string>('mark_batch_attendance', { p_batch_id: a.batchId, p_date: a.date, p_absent_ids: a.absentIds }),
  );
}
