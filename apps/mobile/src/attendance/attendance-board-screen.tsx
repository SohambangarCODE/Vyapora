import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatClock } from './format';
import { STATUS_COLOR } from './my-attendance-screen';
import { useBoard, type BoardRow } from './use-attendance';
import { useBusinessDetails } from './use-business-details';

const ARRIVED = new Set(['in', 'out', 'present', 'half_day']);

function shiftDay(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return toLocalDateString(new Date(y, m - 1, d + delta));
}

function summarise(rows: BoardRow[]) {
  return {
    in: rows.filter((r) => ARRIVED.has(r.status)).length,
    late: rows.filter((r) => r.late_minutes > 0).length,
    absent: rows.filter((r) => r.status === 'absent').length,
    leave: rows.filter((r) => r.status === 'leave').length,
    flagged: rows.filter((r) => r.flagged_count > 0).length,
  };
}

/** Owner/manager view of everyone's day. */
export function AttendanceBoardScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const today = toLocalDateString();
  const [date, setDate] = useState(today);
  const board = useBoard(active?.id, date);
  const details = useBusinessDetails(active?.id);
  const rows = board.data ?? [];
  const counts = summarise(rows);
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const label = date === today ? t('board.today') : new Date(y, m - 1, d).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <Screen onRefresh={() => void board.refetch()} refreshing={board.isRefetching}>
      <AppText variant="title">{t('modules.attendance.title')}</AppText>

      {details.data && details.data.lat === null ? (
        <Pressable testID="set-location-banner" accessibilityRole="button" style={[styles.card, styles.banner]} onPress={() => router.push('/m/attendance/shop-location')}>
          <AppText>{t('board.noLocation')}</AppText>
          <AppText style={{ color: colors.primary, fontWeight: '600' }}>{t('board.setLocation')}</AppText>
        </Pressable>
      ) : null}

      <View style={styles.row}>
        <Button testID="prev-day" variant="secondary" label="‹" onPress={() => setDate(shiftDay(date, -1))} />
        <AppText variant="heading" style={{ flex: 1, textAlign: 'center' }}>
          {label}
        </AppText>
        <Button testID="next-day" variant="secondary" label="›" disabled={date >= today} onPress={() => setDate(shiftDay(date, 1))} />
      </View>

      <View style={styles.summary}>
        {(['in', 'late', 'absent', 'leave', 'flagged'] as const).map((k) => (
          <View key={k} testID={`summary-${k}`} style={styles.chip}>
            <AppText variant="heading">{String(counts[k])}</AppText>
            <AppText variant="small">{t(`board.summary.${k}`)}</AppText>
          </View>
        ))}
      </View>

      {board.isError ? <AppText variant="error">{t(mapRpcError(board.error))}</AppText> : null}
      {board.data?.length === 0 ? <AppText variant="muted">{t('board.empty')}</AppText> : null}

      {rows.map((r) => (
        <Pressable
          key={r.staff_id}
          testID={`board-row-${r.staff_id}`}
          accessibilityRole="button"
          style={[styles.card, styles.row]}
          onPress={() => router.push(`/m/attendance/${r.staff_id}/${date}`)}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="heading">{r.name}</AppText>
            {r.first_in ? (
              <AppText variant="small">
                {formatClock(r.first_in)} – {r.last_out ? formatClock(r.last_out) : '…'}
                {r.late_minutes > 0 ? `  ·  ${t('attendance.lateBy', { minutes: r.late_minutes })}` : ''}
              </AppText>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <AppText style={{ color: STATUS_COLOR[r.status] ?? colors.text, fontWeight: '600' }}>{t(`attendance.status.${r.status}`)}</AppText>
            {r.flagged_count > 0 ? <AppText variant="small" style={{ color: colors.warning }}>{t('board.flagged', { count: r.flagged_count })}</AppText> : null}
            {r.overridden ? <AppText variant="small">{t('board.overridden')}</AppText> : null}
          </View>
        </Pressable>
      ))}

      {active?.role === 'owner' ? (
        <View style={{ gap: spacing.sm }}>
          <Button variant="secondary" label={t('board.shifts')} onPress={() => router.push('/m/attendance/shifts')} />
          <Button variant="secondary" label={t('board.shopLocation')} onPress={() => router.push('/m/attendance/shop-location')} />
        </View>
      ) : null}
      {active?.staffId ? <Button variant="link" label={t('clock.myAttendance')} onPress={() => router.push('/m/attendance/mine')} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minWidth: 64,
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  banner: { gap: spacing.xs, borderColor: colors.warning },
});
