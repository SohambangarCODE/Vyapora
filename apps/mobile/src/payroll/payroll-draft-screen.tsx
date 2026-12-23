import { formatMoney } from '@vyapora/payroll';
import { isMonthOver, toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { AdjustmentsSheet } from './adjustments-sheet';
import { useCanPayroll } from './use-advances';
import { monthLabel, usePayrollRun, useWorkOutPayroll } from './use-payroll';

/** One month's payroll: work it out, check each person's net, recalculate, add bonuses or fines. */
export function PayrollDraftScreen({ month }: { month: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const canPayroll = useCanPayroll();
  const businessId = active?.id ?? '';
  const run = usePayrollRun(active?.id, month);
  const workOut = useWorkOutPayroll(businessId, month);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const label = monthLabel(month, i18n.language);

  const recalc = () => {
    setError(null);
    workOut.mutate(undefined, { onError: (e) => setError(mapRpcError(e)) });
  };

  if (!canPayroll) {
    return (
      <Screen>
        <AppText variant="title">{label}</AppText>
        <AppText variant="muted">{t('payroll.noAccess')}</AppText>
      </Screen>
    );
  }

  if (!isMonthOver(month, toLocalDateString())) {
    return (
      <Screen>
        <AppText variant="title">{label}</AppText>
        <AppText variant="muted">{t('errors.payrollMonthNotOver')}</AppText>
      </Screen>
    );
  }

  const data = run.data;
  if (run.isError) {
    return (
      <Screen>
        <AppText variant="title">{label}</AppText>
        <AppText variant="error">{t(mapRpcError(run.error))}</AppText>
      </Screen>
    );
  }
  if (data === undefined) {
    return (
      <Screen>
        <AppText variant="title">{label}</AppText>
        <AppText variant="muted">{t('common.loading')}</AppText>
      </Screen>
    );
  }
  if (data === null) {
    return (
      <Screen>
        <AppText variant="title">{label}</AppText>
        <AppText variant="muted">{t('payroll.workOutHint', { month: label })}</AppText>
        {error ? <AppText variant="error">{t(error)}</AppText> : null}
        <Button
          testID="work-out"
          label={t('payroll.workOut')}
          loading={workOut.isPending}
          onPress={recalc}
        />
      </Screen>
    );
  }

  const draft = data.status === 'draft';
  const total = data.payslips.reduce((sum, p) => sum + Math.round(p.net * 100), 0) / 100;
  const hasEdits = data.payslips.some((p) => p.breakdown.lines.some((l) => l.edited));
  const people = data.payslips.map((p) => ({ staffId: p.staff_id, name: p.staff?.name ?? '' }));

  const confirmRecalc = () =>
    hasEdits
      ? Alert.alert(t('payroll.recalculateTitle'), t('payroll.recalculateBody'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('payroll.recalculate'), style: 'destructive', onPress: recalc },
        ])
      : recalc();

  return (
    <Screen>
      <AppText variant="title">{label}</AppText>
      <AppText variant="small">{t(`payroll.${data.status}`)}</AppText>
      <View style={styles.card}>
        <AppText variant="small">{t('payroll.total')}</AppText>
        <AppText testID="payroll-total" style={styles.total}>
          {formatMoney(total)}
        </AppText>
      </View>
      {data.payslips.length === 0 ? <AppText variant="muted">{t('payroll.empty')}</AppText> : null}
      {data.payslips.map((p) => (
        <Pressable
          key={p.id}
          testID={`payslip-${p.staff_id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/payroll/${month}/${p.staff_id}`)}
          style={styles.row}
        >
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="heading">{p.staff?.name ?? ''}</AppText>
            <AppText variant="small">
              {t('payroll.paidDays', { days: p.breakdown.days.paidDays })}
            </AppText>
            {p.breakdown.lines.some((l) => l.edited) ? (
              <AppText variant="small">{t('payroll.edited')}</AppText>
            ) : null}
          </View>
          <AppText variant="heading">{formatMoney(p.net)}</AppText>
        </Pressable>
      ))}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {draft ? (
        <>
          <Button
            testID="add-adjustment"
            variant="secondary"
            label={t('payroll.addAdjustment')}
            onPress={() => setAdjusting(true)}
          />
          <Button
            testID="recalculate"
            variant="secondary"
            label={t('payroll.recalculate')}
            loading={workOut.isPending}
            onPress={confirmRecalc}
          />
        </>
      ) : null}
      {adjusting ? (
        <AdjustmentsSheet
          businessId={businessId}
          month={month}
          people={people}
          onClose={() => setAdjusting(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  total: { fontSize: 28, fontWeight: '700', color: colors.primary },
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
