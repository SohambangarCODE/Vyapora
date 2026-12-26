import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { useBoard } from '@/attendance/use-attendance';
import { colors } from '@/theme/tokens';
import { Card } from '@/tuition/card';

// Same as the attendance board: in, out (left for the day), present and half day all count as came in.
const ARRIVED = new Set(['in', 'out', 'present', 'half_day']);

/** "Staff today: 4 present · 1 late · 1 absent", opening the attendance board. */
export function StaffTodayCard({ businessId }: { businessId: string }) {
  const { t } = useTranslation();
  const board = useBoard(businessId, toLocalDateString());
  const rows = board.data;
  if (!rows || rows.length === 0) return null;
  const present = rows.filter((r) => ARRIVED.has(r.status)).length;
  const late = rows.filter((r) => r.late_minutes > 0).length;
  const absent = rows.filter((r) => r.status === 'absent').length;
  return (
    <Card testID="staff-today-card" onPress={() => router.navigate('/m/attendance')} tone={absent > 0 ? 'danger' : undefined}>
      <AppText variant="heading">{t('dashboard.staffToday', { present, late, absent, total: rows.length })}</AppText>
      <AppText variant="small" style={absent > 0 ? { color: colors.danger } : undefined}>
        {t('dashboard.staffTodayHint')}
      </AppText>
    </Card>
  );
}
