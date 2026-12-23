import { toLocalDateString } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatClock, formatWorked, shiftMonth } from './format';
import { useMyAttendance } from './use-my-attendance';

export const STATUS_COLOR: Record<string, string> = {
  present: colors.success,
  in: colors.success,
  out: colors.textMuted,
  half_day: colors.warning,
  absent: colors.danger,
  not_in_yet: colors.textMuted,
  leave: colors.primary,
  holiday: colors.primary,
  weekly_off: colors.textMuted,
};

/** A worker's own month: one row per day. */
export function MyAttendanceScreen({ initialMonth }: { initialMonth?: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const thisMonth = `${toLocalDateString().slice(0, 7)}-01`;
  const [month, setMonth] = useState(initialMonth ?? thisMonth);
  const days = useMyAttendance(active?.id, month);
  const [y, m] = month.split('-').map(Number) as [number, number];
  const label = new Date(y, m - 1, 1).toLocaleDateString(i18n.language, {
    month: 'long',
    year: 'numeric',
  });

  return (
    <Screen>
      <AppText variant="title">{t('attendance.mine')}</AppText>
      <View style={styles.switcher}>
        <Button
          testID="prev-month"
          variant="secondary"
          label="‹"
          onPress={() => setMonth(shiftMonth(month, -1))}
        />
        <AppText variant="heading" style={{ flex: 1, textAlign: 'center' }}>
          {label}
        </AppText>
        <Button
          testID="next-month"
          variant="secondary"
          label="›"
          disabled={month >= thisMonth}
          onPress={() => setMonth(shiftMonth(month, 1))}
        />
      </View>
      {days.isError ? <AppText variant="error">{t(mapRpcError(days.error))}</AppText> : null}
      {days.data?.length === 0 ? <AppText variant="muted">{t('attendance.noDays')}</AppText> : null}
      {days.data?.map((d) => (
        <View key={d.on_date} testID={`day-${d.on_date}`} style={styles.row}>
          <AppText style={{ width: 56 }}>{d.on_date.slice(8)}</AppText>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText style={{ color: STATUS_COLOR[d.status] ?? colors.text, fontWeight: '600' }}>
              {t(`attendance.status.${d.status}`)}
            </AppText>
            {d.first_in ? (
              <AppText variant="small">
                {formatClock(d.first_in)} – {d.last_out ? formatClock(d.last_out) : '…'}
              </AppText>
            ) : null}
            {d.late_minutes > 0 ? (
              <AppText variant="small">
                {t('attendance.lateBy', { minutes: d.late_minutes })}
              </AppText>
            ) : null}
          </View>
          {d.worked_minutes > 0 ? <AppText>{formatWorked(d.worked_minutes)}</AppText> : null}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  switcher: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
