import {
  allocateAdvance,
  computePayroll,
  type DaySummary,
  type PayLine,
  type PayrollInputs,
} from '@vyapora/payroll';
import type { AdjustmentFormInput } from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

export { monthLabel } from './month-label';

export interface PayrollMonth {
  month: string;
  status: 'draft' | 'finalized';
  staff_count: number;
  net_total: number;
  paid_count: number;
}

export function usePayrollMonths(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['payroll', 'months', businessId],
    enabled: !!businessId && enabled,
    queryFn: async (): Promise<PayrollMonth[]> => {
      const { data, error } = await supabase.rpc('payroll_months', { p_business_id: businessId! });
      raise(error);
      return (Array.isArray(data) ? data : []).map((r) => ({
        ...r,
        status: r.status as PayrollMonth['status'],
        net_total: Number(r.net_total),
      }));
    },
  });
}

export interface Payslip {
  id: string;
  staff_id: string;
  gross: number;
  deductions: number;
  net: number;
  paid_at: string | null;
  paid_via: 'cash' | 'upi' | 'bank' | null;
  breakdown: { lines: PayLine[]; days: DaySummary };
  staff: { name: string; designation: string | null } | null;
}
export interface PayrollRun {
  id: string;
  month: string;
  status: 'draft' | 'finalized';
  fingerprint: string;
  payslips: Payslip[];
}

/** The month's run (null before anyone works it out) with its payslips, sorted by name. */
export function usePayrollRun(businessId: string | null | undefined, month: string) {
  return useQuery({
    queryKey: ['payroll', 'run', businessId, month],
    enabled: !!businessId,
    queryFn: async (): Promise<PayrollRun | null> => {
      const { data, error } = await supabase
        .from('payroll_runs')
        .select(
          'id, month, status, fingerprint, ' +
            'payslips(id, staff_id, gross, deductions, net, paid_at, paid_via, breakdown, staff:staff(name, designation))',
        )
        .eq('business_id', businessId!)
        .eq('month', month)
        .maybeSingle();
      raise(error);
      if (!data) return null;
      const run = data as unknown as PayrollRun;
      const payslips = (run.payslips ?? [])
        .map((p) => ({
          ...p,
          gross: Number(p.gross),
          deductions: Number(p.deductions),
          net: Number(p.net),
        }))
        .sort((a, b) => (a.staff?.name ?? '').localeCompare(b.staff?.name ?? ''));
      return { ...run, payslips };
    },
  });
}

export type PeriodSetting = 'calendar' | 26 | 30;

export function usePayrollSettings(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['payroll', 'settings', businessId],
    enabled: !!businessId,
    queryFn: async (): Promise<PeriodSetting> => {
      const { data, error } = await supabase
        .from('businesses')
        .select('settings')
        .eq('id', businessId!)
        .maybeSingle();
      raise(error);
      const days = (data?.settings as { payroll_period_days?: unknown } | null)
        ?.payroll_period_days;
      return days === 26 || days === 30 ? days : 'calendar';
    },
  });
}

function useInvalidatePayroll() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['payroll'] });
}

export function useSetPayrollPeriod(businessId: string) {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: async (period: PeriodSetting) => {
      const { error } = await supabase.rpc('set_payroll_settings', {
        p_business_id: businessId,
        p_period_days: (period === 'calendar' ? null : period) as number,
      });
      raise(error);
    },
    onSuccess: invalidate,
  });
}

type Inputs = PayrollInputs & { fingerprint: string };

async function fetchInputs(businessId: string, month: string): Promise<Inputs> {
  const { data, error } = await supabase.rpc('payroll_inputs', {
    p_business_id: businessId,
    p_month: month,
  });
  raise(error);
  return data as unknown as Inputs;
}

type DraftPayslip = { staffId: string; lines: PayLine[]; days: DaySummary };

async function saveDraft(
  businessId: string,
  month: string,
  payslips: DraftPayslip[],
  fingerprint: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('save_payroll_draft', {
    p_business_id: businessId,
    p_month: month,
    p_payslips: payslips as never,
    p_fingerprint: fingerprint,
  });
  raise(error);
  return data as string;
}

/** Fetch the month's inputs, run the salary engine on the phone, save the result as the draft. */
export async function workOutPayroll(businessId: string, month: string): Promise<string> {
  const inputs = await fetchInputs(businessId, month);
  const drafts = computePayroll(inputs).map((d) => ({
    staffId: d.staffId,
    lines: d.lines,
    days: d.days,
  }));
  return saveDraft(businessId, month, drafts, inputs.fingerprint);
}

export function useWorkOutPayroll(businessId: string, month: string) {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: () => workOutPayroll(businessId, month),
    onSuccess: invalidate,
  });
}

/**
 * Re-saves the draft with one person's lines replaced. If anything behind the draft changed since it
 * was worked out, the edit is refused (PAYROLL_STALE) so stale amounts are never saved as current.
 */
export function useSaveEditedPayslip(businessId: string, month: string) {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: async ({
      run,
      staffId,
      lines,
    }: {
      run: PayrollRun;
      staffId: string;
      lines: PayLine[];
    }) => {
      const inputs = await fetchInputs(businessId, month);
      if (inputs.fingerprint !== run.fingerprint) throw new Error('PAYROLL_STALE');
      // A hand-set advance amount is split across the person's advances: what each is due first,
      // then the oldest. The server records recoveries by advance from this split.
      const advances = inputs.staff.find((x) => x.staffId === staffId)?.advances ?? [];
      const edited = lines.map((l) =>
        l.code === 'advance'
          ? { ...l, allocations: allocateAdvance(l.amount, advances, month) }
          : l,
      );
      const payslips = run.payslips.map((p) => ({
        staffId: p.staff_id,
        lines: p.staff_id === staffId ? edited : p.breakdown.lines,
        days: p.breakdown.days,
      }));
      return saveDraft(businessId, month, payslips, inputs.fingerprint);
    },
    onSuccess: invalidate,
  });
}

export interface Adjustment {
  id: string;
  staff_id: string;
  kind: AdjustmentFormInput['kind'];
  amount: number;
  note: string | null;
}

export function useAdjustments(businessId: string | null | undefined, month: string) {
  return useQuery({
    queryKey: ['payroll', 'adjustments', businessId, month],
    enabled: !!businessId,
    queryFn: async (): Promise<Adjustment[]> => {
      const { data, error } = await supabase
        .from('staff_adjustments')
        .select('id, staff_id, kind, amount, note')
        .eq('business_id', businessId!)
        .eq('month', month)
        .order('created_at');
      raise(error);
      return (data ?? []).map((a) => ({ ...a, amount: Number(a.amount) }));
    },
  });
}

/** Adds a bonus/fine for the month, then works the draft out again so it shows up. */
export function useAddAdjustment(businessId: string, month: string) {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: async ({ staffId, ...v }: AdjustmentFormInput & { staffId: string }) => {
      const { error } = await supabase.rpc('add_adjustment', {
        p_staff_id: staffId,
        p_month: month,
        p_kind: v.kind,
        p_amount: v.amount,
        p_note: (v.note ?? null) as string,
      });
      raise(error);
      await workOutPayroll(businessId, month);
    },
    onSettled: invalidate,
  });
}

export function useDeleteAdjustment(businessId: string, month: string) {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: async (adjustmentId: string) => {
      const { error } = await supabase.rpc('delete_adjustment', { p_adjustment_id: adjustmentId });
      raise(error);
      await workOutPayroll(businessId, month);
    },
    onSettled: invalidate,
  });
}

export function useFinalizePayroll() {
  const invalidate = useInvalidatePayroll();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (runId: string) => {
      const { error } = await supabase.rpc('finalize_payroll', { p_run_id: runId });
      raise(error);
    },
    onSuccess: () =>
      Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['advances'] })]),
  });
}

export function useUnlockPayroll() {
  const invalidate = useInvalidatePayroll();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ runId, reason }: { runId: string; reason: string }) => {
      const { error } = await supabase.rpc('unlock_payroll', { p_run_id: runId, p_reason: reason });
      raise(error);
    },
    onSuccess: () =>
      Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['advances'] })]),
  });
}

/** Marks a payslip paid (date + how), or clears the mark when both are null. */
export function useMarkPaid() {
  const invalidate = useInvalidatePayroll();
  return useMutation({
    mutationFn: async ({
      payslipId,
      paidOn,
      paidVia,
    }: {
      payslipId: string;
      paidOn: string | null;
      paidVia: 'cash' | 'upi' | 'bank' | null;
    }) => {
      const { error } = await supabase.rpc('mark_payslip_paid', {
        p_payslip_id: payslipId,
        p_paid_on: paidOn as string,
        p_paid_via: paidVia as 'cash',
      });
      raise(error);
    },
    onSuccess: invalidate,
  });
}

/** Name and address printed at the top of payslips. */
export function usePayslipBusiness(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['payroll', 'business', businessId],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('businesses')
        .select('name, address')
        .eq('id', businessId!)
        .maybeSingle();
      raise(error);
      return { name: data?.name ?? '', address: data?.address ?? null };
    },
  });
}
