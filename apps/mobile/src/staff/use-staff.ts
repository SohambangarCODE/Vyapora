import type { StaffFormInput } from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

export const staffKey = (businessId: string | null | undefined) => ['staff', businessId] as const;

export interface OpenInvite {
  code: string;
  used_at: string | null;
  expires_at: string;
}

export type StaffBadge = 'joined' | 'invited' | 'notInvited' | 'inactive';

/** The invite still usable for this staff member, if any. */
export function openInvite(invites: OpenInvite[] | null | undefined, now = Date.now()): OpenInvite | null {
  return (invites ?? []).find((i) => !i.used_at && new Date(i.expires_at).getTime() > now) ?? null;
}

export function staffBadge(s: { active: boolean; user_id: string | null; invites?: OpenInvite[] | null }, now = Date.now()): StaffBadge {
  if (!s.active) return 'inactive';
  if (s.user_id) return 'joined';
  return openInvite(s.invites, now) ? 'invited' : 'notInvited';
}

export function useStaffList(businessId: string | null | undefined) {
  return useQuery({
    queryKey: [...staffKey(businessId), 'list'],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('staff')
        .select('id, name, phone, designation, active, user_id, invites(code, used_at, expires_at)')
        .eq('business_id', businessId!)
        .order('active', { ascending: false })
        .order('name');
      raise(error);
      return data!;
    },
  });
}

export function useStaff(staffId: string | undefined) {
  return useQuery({
    queryKey: ['staff-member', staffId],
    enabled: !!staffId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('staff')
        .select(
          'id, business_id, name, phone, designation, join_date, active, left_on, user_id, shift_id, ' +
            'shift:shifts(id, name, start_time, end_time), ' +
            'staff_pay(pay_type, base_rate, ot_rate, commission_pct), ' +
            'memberships(id, role, status, payroll_access), invites(code, used_at, expires_at)',
        )
        .eq('id', staffId!)
        .maybeSingle();
      raise(error);
      return data as unknown as StaffDetail | null;
    },
  });
}

export interface StaffDetail {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  designation: string | null;
  join_date: string;
  active: boolean;
  left_on: string | null;
  user_id: string | null;
  shift_id: string | null;
  shift: { id: string; name: string; start_time: string; end_time: string } | null;
  staff_pay: { pay_type: 'monthly' | 'daily' | 'hourly'; base_rate: number; ot_rate: number | null; commission_pct: number | null } | null;
  memberships: { id: string; role: 'owner' | 'manager' | 'staff'; status: string; payroll_access: boolean }[];
  invites: OpenInvite[];
}

export function useShifts(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['shifts', businessId],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('shifts')
        .select('id, name, start_time, end_time, grace_minutes, break_minutes, min_full_day_minutes, min_half_day_minutes, weekly_off, is_default')
        .eq('business_id', businessId!)
        .order('name');
      raise(error);
      return data!;
    },
  });
}

const staffArgs = (v: StaffFormInput) => ({
  p_name: v.name,
  p_phone: v.phone,
  p_designation: v.designation,
  p_join_date: v.joinDate,
  p_shift_id: v.shiftId,
  p_pay_type: v.payType,
  p_base_rate: v.baseRate,
  p_ot_rate: v.otRate,
  p_commission_pct: v.commissionPct,
});

/** Invalidates everything staff-related for the business after a change. */
function useInvalidateStaff() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff'] }),
      queryClient.invalidateQueries({ queryKey: ['staff-member'] }),
    ]);
}

export function useCreateStaff(businessId: string) {
  const invalidate = useInvalidateStaff();
  return useMutation<string, Error, StaffFormInput>({
    mutationFn: async (v) => {
      const { data, error } = await supabase.rpc('create_staff', { p_business_id: businessId, ...staffArgs(v) });
      raise(error);
      return data as string;
    },
    onSettled: invalidate,
  });
}

export function useUpdateStaff(staffId: string) {
  const invalidate = useInvalidateStaff();
  /** `payFrom`: first day of the month a pay change applies from (null when pay is unchanged). */
  return useMutation<void, Error, StaffFormInput & { payFrom?: string | null }>({
    mutationFn: async ({ payFrom, ...v }) => {
      const { error } = await supabase.rpc('update_staff', {
        p_staff_id: staffId,
        ...staffArgs(v),
        p_pay_from: (payFrom ?? null) as string,
      });
      raise(error);
    },
    onSettled: invalidate,
  });
}

export function useSetStaffActive(staffId: string) {
  const invalidate = useInvalidateStaff();
  return useMutation<void, Error, boolean>({
    mutationFn: async (active) => {
      const { error } = await supabase.rpc('set_staff_active', { p_staff_id: staffId, p_active: active });
      raise(error);
    },
    onSettled: invalidate,
  });
}

export function useCreateInvite(staffId: string) {
  const invalidate = useInvalidateStaff();
  return useMutation<string, Error, 'manager' | 'staff'>({
    mutationFn: async (role) => {
      const { data, error } = await supabase.rpc('create_invite', { p_staff_id: staffId, p_role: role });
      raise(error);
      return data as string;
    },
    onSettled: invalidate,
  });
}

export function useSetMemberRole() {
  const invalidate = useInvalidateStaff();
  const queryClient = useQueryClient();
  return useMutation<void, Error, { membershipId: string; role: 'manager' | 'staff' }>({
    mutationFn: async ({ membershipId, role }) => {
      const { error } = await supabase.rpc('set_member_role', { p_membership_id: membershipId, p_role: role });
      raise(error);
    },
    onSettled: () => Promise.all([invalidate(), queryClient.invalidateQueries({ queryKey: ['my-businesses'] })]),
  });
}

/** Owner only: lets a manager see pay, give advances and work out salary (or takes that away). */
export function useSetPayrollAccess() {
  const invalidate = useInvalidateStaff();
  return useMutation<void, Error, { membershipId: string; allow: boolean }>({
    mutationFn: async ({ membershipId, allow }) => {
      const { error } = await supabase.rpc('set_payroll_access', { p_membership_id: membershipId, p_allow: allow });
      raise(error);
    },
    onSettled: invalidate,
  });
}

/** The message a owner shares (WhatsApp etc.) so a worker can join. */
export function inviteMessage(t: TFunction, businessName: string, code: string): string {
  return t('staff.inviteMessage', { business: businessName, code });
}
