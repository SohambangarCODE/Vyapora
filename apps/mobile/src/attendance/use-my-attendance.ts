import { toLocalDateString } from '@vyapora/shared';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { usePunchQueue } from './punch-queue';

export interface MyDay {
  on_date: string;
  status: string;
  first_in: string | null;
  last_out: string | null;
  worked_minutes: number;
  late_minutes: number;
  flags: string[];
}

export function useMyAttendance(businessId: string | null | undefined, month: string) {
  return useQuery({
    queryKey: ['attendance', 'mine', businessId, month],
    enabled: !!businessId,
    queryFn: async (): Promise<MyDay[]> => {
      const { data, error } = await supabase.rpc('my_attendance', {
        p_business_id: businessId!,
        p_month: month,
      });
      if (error) throw Object.assign(new Error(error.message), error);
      return (data ?? []) as MyDay[];
    },
  });
}

/**
 * Today's last punch: a punch still waiting on this device wins (it is newer than anything the
 * server knows), otherwise today's status from the server ('in' / 'out').
 */
export function useLastPunchToday(businessId: string | null | undefined) {
  const today = toLocalDateString();
  const month = `${today.slice(0, 7)}-01`;
  const server = useMyAttendance(businessId, month);
  const queued = usePunchQueue((s) => s.punches)
    .filter(
      (p) =>
        p.businessId === businessId &&
        p.status === 'pending' &&
        toLocalDateString(new Date(p.deviceTime)) === today,
    )
    .sort((a, b) => b.deviceTime.localeCompare(a.deviceTime))[0];

  if (queued) return { kind: queued.kind, at: queued.deviceTime, isLoading: false };
  const row = server.data?.find((d) => d.on_date === today);
  if (row?.status === 'in') return { kind: 'in' as const, at: row.first_in, isLoading: false };
  if (row?.status === 'out') return { kind: 'out' as const, at: row.last_out, isLoading: false };
  return { kind: null, at: null, isLoading: server.isLoading };
}
