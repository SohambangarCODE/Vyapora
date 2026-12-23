import { formatMoney } from '@vyapora/payroll';
import { lastMonths, toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { useCanPayroll } from './use-advances';
import {
  monthLabel,
  usePayrollMonths,
  usePayrollSettings,
  useSetPayrollPeriod,
  type PeriodSetting,
} from './use-payroll';

const PERIODS: { value: string; key: string }[] = [
  { value: 'calendar', key: 'payroll.periodCalendar' },
  { value: '26', key: 'payroll.period26' },
  { value: '30', key: 'payroll.period30' },
];

/** The last six finished months with where each one's salary stands. */
export function PayrollHomeScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const canPayroll = useCanPayroll();
  const isOwner = active?.role === 'owner';
  const runs = usePayrollMonths(active?.id, canPayroll);
  const settings = usePayrollSettings(isOwner ? active?.id : null);
  const setPeriod = useSetPayrollPeriod(active?.id ?? '');
  const [error, setError] = useState<string | null>(null);

  if (!canPayroll) {
    return (
      <Screen>
        <AppText variant="title">{t('payroll.title')}</AppText>
        <AppText variant="muted">{t('payroll.noAccess')}</AppText>
      </Screen>
    );
  }

  const byMonth = new Map((runs.data ?? []).map((r) => [r.month, r]));
  const months = lastMonths(toLocalDateString(), 6);

  return (
    <Screen>
      <AppText variant="title">{t('payroll.title')}</AppText>
      {runs.isError ? <AppText variant="error">{t(mapRpcError(runs.error))}</AppText> : null}
      {months.map((month) => {
        const run = byMonth.get(month);
        return (
          <Pressable
            key={month}
            testID={`month-${month}`}
            accessibilityRole="button"
            onPress={() => router.push(`/m/payroll/${month}`)}
            style={styles.row}
          >
            <View style={{ flex: 1, gap: spacing.xs }}>
              <AppText variant="heading">{monthLabel(month, i18n.language)}</AppText>
              <AppText variant="small">
                {t(run ? `payroll.${run.status}` : 'payroll.notStarted')}
                {run ? ` · ${t('payroll.people', { count: run.staff_count })}` : ''}
              </AppText>
              {run?.status === 'finalized' ? (
                <AppText variant="small">
                  {t('payroll.paidCount', { paid: run.paid_count, total: run.staff_count })}
                </AppText>
              ) : null}
            </View>
            {run ? <AppText variant="heading">{formatMoney(run.net_total)}</AppText> : null}
          </Pressable>
        );
      })}
      <Button
        testID="advances-report"
        variant="secondary"
        label={t('advances.report')}
        onPress={() => router.push('/m/payroll/advances')}
      />
      {isOwner ? (
        <View style={styles.card}>
          <AppText variant="heading">{t('payroll.periodTitle')}</AppText>
          <ChipGroup
            testID="period"
            options={PERIODS.map((p) => ({ value: p.value, label: t(p.key) }))}
            value={settings.data === undefined ? undefined : String(settings.data)}
            onChange={(v) => {
              setError(null);
              const period: PeriodSetting = v === 'calendar' ? 'calendar' : (Number(v) as 26 | 30);
              setPeriod.mutate(period, { onError: (e) => setError(mapRpcError(e)) });
            }}
          />
          {error ? <AppText variant="error">{t(error)}</AppText> : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
