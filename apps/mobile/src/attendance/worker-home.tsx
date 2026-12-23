import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { BusinessSwitcher } from '@/business/business-switcher';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatClock } from './format';
import { nextPunchKind } from './next-punch-kind';
import { useLastPunchToday } from './use-my-attendance';
import { usePunchSync } from './use-punch-sync';

/** Home for a worker: one big clock button, what's waiting to sync, and their own records. */
export function WorkerHome() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const last = useLastPunchToday(active?.id);
  const { pendingCount, failed, dismiss } = usePunchSync(active?.id);
  const next = nextPunchKind(last.kind);

  return (
    <View style={{ gap: spacing.lg }}>
      <BusinessSwitcher />
      <Button
        testID="clock-button"
        label={t(next === 'in' ? 'clock.clockIn' : 'clock.clockOut')}
        disabled={last.isLoading || !active?.staffId}
        style={styles.big}
        onPress={() => router.push({ pathname: '/m/attendance/clock', params: { kind: next } })}
      />
      {last.kind && last.at ? (
        <AppText variant="muted">
          {t(last.kind === 'in' ? 'clock.lastIn' : 'clock.lastOut', { time: formatClock(last.at) })}
        </AppText>
      ) : null}
      {pendingCount > 0 ? (
        <AppText variant="small">{t('clock.waiting', { count: pendingCount })}</AppText>
      ) : null}
      {failed.map((p) => (
        <View key={p.clientUuid} style={[styles.card, { borderColor: colors.danger }]}>
          <AppText>
            {t('clock.failed', {
              kind: t(p.kind === 'in' ? 'clock.in' : 'clock.out'),
              time: formatClock(p.deviceTime),
            })}{' '}
            {t(p.lastError ?? 'errors.generic')}
          </AppText>
          <Button
            testID={`dismiss-failed-${p.clientUuid}`}
            variant="link"
            label={t('clock.dismiss')}
            onPress={() => dismiss(p)}
          />
        </View>
      ))}
      <Button
        variant="secondary"
        label={t('clock.myAttendance')}
        onPress={() => router.push('/m/attendance/mine')}
      />
      <Button
        variant="secondary"
        label={t('clock.myLeave')}
        onPress={() => router.push('/m/leave/mine')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  big: { minHeight: 96 },
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
});
