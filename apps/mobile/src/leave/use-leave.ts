import type { LeaveRequestInput } from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LeaveRequestRow {
  id: string;
  staff_id?: string;
  from_date: string;
  to_date: string;
  status: LeaveStatus;
  reason: string | null;
  decision_note: string | null;
  leave_type: { name: string } | null;
  staff?: { name: string } | null;
}

export function useLeaveTypes(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['leave', 'types', businessId],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('leave_types')
        .select('id, name, paid, annual_quota, active')
        .eq('business_id', businessId!)
        .eq('active', true)
        .order('name');
      raise(error);
      return data ?? [];
    },
  });
}

export function useLeaveBalances(staffId: string | null | undefined) {
  return useQuery({
    queryKey: ['leave', 'balances', staffId],
    enabled: !!staffId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('leave_balances', { p_staff_id: staffId! });
      raise(error);
      return data ?? [];
    },
  });
}

/** This person's own requests (staffId given) or the whole business's (inbox). Newest first. */
export function useLeaveRequests(businessId: string | null | undefined, staffId?: string | null) {
  return useQuery({
    queryKey: ['leave', 'requests', businessId, staffId ?? 'all'],
    enabled: !!businessId && staffId !== null,
    queryFn: async (): Promise<LeaveRequestRow[]> => {
      let q = supabase
        .from('leave_requests')
        .select('id, staff_id, from_date, to_date, status, reason, decision_note, leave_type:leave_types(name), staff:staff(name)')
        .eq('business_id', businessId!);
      if (staffId) q = q.eq('staff_id', staffId);
      const { data, error } = await q.order('from_date', { ascending: false });
      raise(error);
      return (data ?? []) as unknown as LeaveRequestRow[];
    },
  });
}

/** Working days the range would use (weekly offs and holidays skipped), for the form's preview. */
export function useLeaveDays(staffId: string | null | undefined, from: string, to: string) {
  const ok = !!staffId && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && to >= from;
  return useQuery({
    queryKey: ['leave', 'days', staffId, from, to],
    enabled: ok,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('leave_days', { p_staff_id: staffId!, p_from: from, p_to: to });
      raise(error);
      return data as number;
    },
  });
}

function useInvalidateLeave() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['leave'] }),
      // Approved leave changes attendance days.
      queryClient.invalidateQueries({ queryKey: ['attendance'] }),
    ]);
}

export function useRequestLeave(businessId: string) {
  const invalidate = useInvalidateLeave();
  return useMutation<string, Error, LeaveRequestInput>({
    mutationFn: async (v) => {
      const { data, error } = await supabase.rpc('request_leave', {
        p_business_id: businessId,
        p_leave_type_id: v.leaveTypeId,
        p_from: v.from,
        p_to: v.to,
        p_reason: v.reason,
      });
      raise(error);
      return data as string;
    },
    onSettled: invalidate,
  });
}

export function useCancelLeave() {
  const invalidate = useInvalidateLeave();
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const { error } = await supabase.rpc('cancel_leave', { p_request_id: id });
      raise(error);
    },
    onSettled: invalidate,
  });
}

export function useDecideLeave() {
  const invalidate = useInvalidateLeave();
  return useMutation<void, Error, { id: string; approve: boolean; note?: string }>({
    mutationFn: async ({ id, approve, note }) => {
      const { error } = await supabase.rpc(
        'decide_leave',
        note === undefined ? { p_request_id: id, p_approve: approve } : { p_request_id: id, p_approve: approve, p_note: note },
      );
      raise(error);
    },
    onSettled: invalidate,
  });
}

export function useHolidays(businessId: string | null | undefined, year: number) {
  return useQuery({
    queryKey: ['leave', 'holidays', businessId, year],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('holidays')
        .select('id, on_date, name')
        .eq('business_id', businessId!)
        .gte('on_date', `${year}-01-01`)
        .lte('on_date', `${year}-12-31`)
        .order('on_date');
      raise(error);
      return data ?? [];
    },
  });
}

export function useAddHoliday(businessId: string) {
  const invalidate = useInvalidateLeave();
  return useMutation<void, Error, { onDate: string; name: string }>({
    mutationFn: async ({ onDate, name }) => {
      const { error } = await supabase.from('holidays').insert({ business_id: businessId, on_date: onDate, name });
      raise(error);
    },
    onSettled: invalidate,
  });
}

export function useRemoveHoliday() {
  const invalidate = useInvalidateLeave();
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const { error } = await supabase.from('holidays').delete().eq('id', id);
      raise(error);
    },
    onSettled: invalidate,
  });
}
