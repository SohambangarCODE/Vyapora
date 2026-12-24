import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

export interface BoardRow {
  staff_id: string;
  name: string;
  designation: string | null;
  status: string;
  first_in: string | null;
  last_out: string | null;
  worked_minutes: number;
  late_minutes: number;
  flagged_count: number;
  overridden: boolean;
}

export interface Punch {
  id: string;
  kind: 'in' | 'out';
  punched_at: string;
  status: 'ok' | 'flagged' | 'approved' | 'rejected';
  flags: string[];
  selfie_path: string | null;
  /** Set when the nightly cleanup deleted the photo (after 90 days). */
  selfie_deleted_at?: string | null;
  source: string;
  note: string | null;
}

export const DAY_STATUSES = ['present', 'half_day', 'absent', 'leave', 'holiday', 'weekly_off'] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

export function useBoard(businessId: string | null | undefined, date: string) {
  return useQuery({
    queryKey: ['attendance', 'board', businessId, date],
    enabled: !!businessId,
    queryFn: async (): Promise<BoardRow[]> => {
      const { data, error } = await supabase.rpc('attendance_board', { p_business_id: businessId!, p_date: date });
      raise(error);
      return (data ?? []) as BoardRow[];
    },
  });
}

/** Device-local start of `date` and of the next day, as ISO strings. */
function dayBounds(date: string) {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { from: new Date(y, m - 1, d).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() };
}

export function useStaffPunches(staffId: string, date: string) {
  return useQuery({
    queryKey: ['attendance', 'punches', staffId, date],
    queryFn: async (): Promise<Punch[]> => {
      const { from, to } = dayBounds(date);
      const { data, error } = await supabase
        .from('attendance_events')
        .select('id, kind, punched_at, status, flags, selfie_path, selfie_deleted_at, source, note')
        .eq('staff_id', staffId)
        .gte('punched_at', from)
        .lt('punched_at', to)
        .order('punched_at');
      raise(error);
      return (data ?? []) as Punch[];
    },
  });
}

/** Signed selfie URLs (valid 60 minutes), keyed by storage path. */
export function useSelfieUrls(paths: string[]) {
  return useQuery({
    queryKey: ['attendance', 'selfies', paths],
    enabled: paths.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.storage.from('selfies').createSignedUrls(paths, 3600);
      raise(error);
      return Object.fromEntries((data ?? []).flatMap((r) => (r.signedUrl && r.path ? [[r.path, r.signedUrl]] : [])));
    },
  });
}

type ReviewAction =
  | { type: 'approve'; eventId: string }
  | { type: 'reject'; eventId: string; note: string }
  | { type: 'correct'; eventId: string; punchedAt: string; note: string }
  | { type: 'add'; staffId: string; kind: 'in' | 'out'; punchedAt: string; note: string }
  | { type: 'override'; staffId: string; date: string; status: DayStatus; note: string }
  | { type: 'clearOverride'; staffId: string; date: string };

async function run(a: ReviewAction) {
  switch (a.type) {
    case 'approve':
      return supabase.rpc('review_punch', { p_event_id: a.eventId, p_approve: true });
    case 'reject':
      return supabase.rpc('review_punch', { p_event_id: a.eventId, p_approve: false, p_note: a.note });
    case 'correct':
      return supabase.rpc('correct_punch', { p_event_id: a.eventId, p_punched_at: a.punchedAt, p_note: a.note });
    case 'add':
      return supabase.rpc('add_manual_punch', { p_staff_id: a.staffId, p_kind: a.kind, p_punched_at: a.punchedAt, p_note: a.note });
    case 'override':
      return supabase.rpc('override_attendance_day', { p_staff_id: a.staffId, p_date: a.date, p_status: a.status, p_note: a.note });
    case 'clearOverride':
      return supabase.rpc('clear_attendance_override', { p_staff_id: a.staffId, p_date: a.date });
  }
}

/** Every owner/manager correction to punches and days; refreshes attendance afterwards. */
export function useReviewAction() {
  const queryClient = useQueryClient();
  return useMutation<void, Error, ReviewAction>({
    mutationFn: async (a) => {
      const { error } = await run(a);
      raise(error);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['attendance'] }),
  });
}

/** Combines a YYYY-MM-DD date and an HH:MM time (device local) into an ISO timestamp, or null if invalid. */
export function toTimestamp(date: string, time: string): string | null {
  const t = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  if (!t) return null;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, Number(t[1]), Number(t[2])).toISOString();
}
