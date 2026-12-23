import type { AdvanceFormInput, RepaymentFormInput } from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { supabase } from '@/lib/supabase';
import { uploadSlip } from './slip-photo';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

/**
 * True when the signed-in person may see pay and advances in the active business: the owner, or a
 * manager the owner has given payroll access, and only while the payroll module is on.
 */
export function useCanPayroll(): boolean {
  const active = useActiveBusiness();
  const payrollOn = useEnabledModules(active?.id ?? null).some((m) => m.key === 'payroll');
  const role = active?.role;
  const manager = useQuery({
    queryKey: ['can-payroll', active?.id],
    enabled: role === 'manager' && !!active?.id,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('can_payroll', { p_business_id: active!.id });
      raise(error);
      return data === true;
    },
  });
  return payrollOn && (role === 'owner' || (role === 'manager' && manager.data === true));
}

export interface AdvanceBalance {
  outstanding: number;
  openCount: number;
}

/** Outstanding advance per staff member (only those who owe something). */
export function useAdvanceBalances(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['advances', 'balances', businessId],
    enabled: !!businessId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('staff_advance_balances', {
        p_business_id: businessId!,
      });
      raise(error);
      const map = new Map<string, AdvanceBalance>();
      for (const r of Array.isArray(data) ? data : []) {
        if (Number(r.outstanding) > 0)
          map.set(r.staff_id, { outstanding: Number(r.outstanding), openCount: r.open_count });
      }
      return map;
    },
  });
}

export type AdvanceTxKind = 'recovery' | 'repayment' | 'reversal';
export interface AdvanceTx {
  id: string;
  kind: AdvanceTxKind;
  amount: number;
  on_date: string;
  note: string | null;
  payslip_id: string | null;
}
export interface Advance {
  id: string;
  staff_id: string;
  amount: number;
  given_on: string;
  paid_via: 'cash' | 'upi' | 'bank';
  note: string | null;
  recovery_mode: 'full' | 'instalment' | 'manual';
  instalment_amount: number | null;
  start_month: string;
  status: 'active' | 'settled' | 'void';
  void_reason: string | null;
  slip_path: string | null;
  advance_transactions: AdvanceTx[];
  /** amount − recovered − repaid + reversed (0 for a voided advance). */
  outstanding: number;
  /** Something was recovered or repaid, so it can no longer be voided. */
  hasRecoveries: boolean;
}

export function outstandingOf(a: {
  amount: number;
  status: string;
  advance_transactions: { kind: string; amount: number }[];
}): number {
  if (a.status === 'void') return 0;
  const paise = a.advance_transactions.reduce(
    (sum, t) => sum + (t.kind === 'reversal' ? 1 : -1) * Math.round(Number(t.amount) * 100),
    Math.round(Number(a.amount) * 100),
  );
  return paise / 100;
}

/** One person's advances, newest first, each with its transactions and what is still owed. */
export function useAdvances(staffId: string | undefined) {
  return useQuery({
    queryKey: ['advances', 'list', staffId],
    enabled: !!staffId,
    queryFn: async (): Promise<Advance[]> => {
      const { data, error } = await supabase
        .from('staff_advances')
        .select(
          'id, staff_id, amount, given_on, paid_via, note, recovery_mode, instalment_amount, start_month, status, void_reason, slip_path, ' +
            'advance_transactions(id, kind, amount, on_date, note, payslip_id)',
        )
        .eq('staff_id', staffId!)
        .order('given_on', { ascending: false })
        .order('created_at', { ascending: false });
      raise(error);
      return ((data ?? []) as unknown as Omit<Advance, 'outstanding' | 'hasRecoveries'>[]).map(
        (a) => {
          const txs = [...(a.advance_transactions ?? [])].sort((x, y) =>
            x.on_date.localeCompare(y.on_date),
          );
          return {
            ...a,
            amount: Number(a.amount),
            advance_transactions: txs,
            outstanding: outstandingOf({ ...a, advance_transactions: txs }),
            hasRecoveries: txs.some((t) => t.kind !== 'reversal'),
          };
        },
      );
    },
  });
}

function useInvalidateAdvances() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['advances'] });
}

/** Records the advance, then uploads and links the slip photo if there is one. The advance stands even if the photo fails. */
export function useRecordAdvance(staffId: string) {
  const active = useActiveBusiness();
  const invalidate = useInvalidateAdvances();
  return useMutation({
    mutationFn: async ({ slipUri, ...v }: AdvanceFormInput & { slipUri?: string | null }) => {
      const { data, error } = await supabase.rpc('record_advance', {
        p_staff_id: staffId,
        p_amount: v.amount,
        p_given_on: v.givenOn,
        p_paid_via: v.paidVia,
        p_note: (v.note ?? null) as string,
        p_recovery_mode: v.recoveryMode,
        p_instalment_amount: (v.instalmentAmount ?? null) as number,
        p_start_month: v.startMonth,
      });
      raise(error);
      const id = data as string;
      if (!slipUri) return { id, slipSaved: true };
      const path = `${active!.id}/${staffId}/${id}.jpg`;
      const upload = await uploadSlip(path, slipUri);
      if (upload.error) return { id, slipSaved: false };
      const link = await supabase.rpc('set_advance_slip', { p_advance_id: id, p_slip_path: path });
      return { id, slipSaved: !link.error };
    },
    onSuccess: invalidate,
  });
}

export function useRecordRepayment(staffId: string) {
  const invalidate = useInvalidateAdvances();
  return useMutation({
    mutationFn: async (v: RepaymentFormInput) => {
      const { error } = await supabase.rpc('record_repayment', {
        p_staff_id: staffId,
        p_amount: v.amount,
        p_on_date: v.onDate,
        p_note: (v.note ?? null) as string,
      });
      raise(error);
    },
    onSuccess: invalidate,
  });
}

export function useVoidAdvance() {
  const invalidate = useInvalidateAdvances();
  return useMutation({
    mutationFn: async ({ advanceId, reason }: { advanceId: string; reason: string }) => {
      const { error } = await supabase.rpc('void_advance', {
        p_advance_id: advanceId,
        p_reason: reason,
      });
      raise(error);
    },
    onSuccess: invalidate,
  });
}
