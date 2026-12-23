import { colors } from '@/theme/tokens';
import type { LeaveStatus } from './use-leave';

export const LEAVE_STATUS_COLOR: Record<LeaveStatus, string> = {
  pending: colors.warning,
  approved: colors.success,
  rejected: colors.danger,
  cancelled: colors.textMuted,
};

/** "5 Jan" or "5 Jan – 6 Jan". */
export function formatRange(from: string, to: string, locale: string): string {
  const f = (v: string) => {
    const [y, m, d] = v.split('-').map(Number) as [number, number, number];
    return new Date(y, m - 1, d).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  };
  return from === to ? f(from) : `${f(from)} – ${f(to)}`;
}
