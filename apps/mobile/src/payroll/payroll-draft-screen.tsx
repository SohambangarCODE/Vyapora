import { formatMoney } from '@vyapora/payroll';
import { isMonthOver, toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { NotePrompt } from '@/attendance/note-prompt';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { AdjustmentsSheet } from './adjustments-sheet';
import { MarkPaidSheet } from './mark-paid-sheet';
import { payslipFileName, payslipHtml } from './payslip-html';
import { sharePayslip } from './share-payslip';
import { useCanPayroll } from './use-advances';
import {
  monthLabel,
  useFinalizePayroll,
  useMarkPaid,
  usePayrollRun,
  usePayslipBusiness,
  useUnlockPayroll,
  useWorkOutPayroll,
  type Payslip,
} from './use-payroll';

/**
 * One month's payroll. Draft: work it out, check each person's net, recalculate, add bonuses or fines,
 * finalize. Finalized: share payslips, mark them paid, and (owner only) unlock.
 */
export function PayrollDraftScreen({ month }: { month: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const canPayroll = useCanPayroll();
  const businessId = active?.id ?? '';
  const isOwner = active?.role === 'owner';
  const run = usePayrollRun(active?.id, month);
  const workOut = useWorkOutPayroll(businessId, month);
  const finalize = useFinalizePayroll();
  const unlock = useUnlockPayroll();
  const markPaid = useMarkPaid();
  const business = usePayslipBusiness(canPayroll ? active?.id : null);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [paying, setPaying] = useState<Payslip | null>(null);
  const label = monthLabel(month, i18n.language);

  const recalc = () => {
    setError(null);
    workOut.mutate(undefined, { onError: (e) => setError(mapRpcError(e)) });
  };

  const header = (body: React.ReactNode) => (
    <Screen>
      <AppText variant="title">{label}</AppText>
      {body}
    </Screen>
  );

  if (!canPayroll) return header(<AppText variant="muted">{t('payroll.noAccess')}</AppText>);
  if (!isMonthOver(month, toLocalDateString()))
    return header(<AppText variant="muted">{t('errors.payrollMonthNotOver')}</AppText>);
  if (run.isError) return header(<AppText variant="error">{t(mapRpcError(run.error))}</AppText>);
  const data = run.data;
  if (data === undefined) return header(<AppText variant="muted">{t('common.loading')}</AppText>);
  if (data === null) {
    return header(
      <>
        <AppText variant="muted">{t('payroll.workOutHint', { month: label })}</AppText>
        {error ? <AppText variant="error">{t(error)}</AppText> : null}
        <Button
          testID="work-out"
          label={t('payroll.workOut')}
          loading={workOut.isPending}
          onPress={recalc}
        />
      </>,
    );
  }

  const draft = data.status === 'draft';
  const total = data.payslips.reduce((sum, p) => sum + Math.round(p.net * 100), 0) / 100;
  const paidCount = data.payslips.filter((p) => p.paid_at).length;
  const editedNames = data.payslips
    .filter((p) => p.breakdown.lines.some((l) => l.edited))
    .map((p) => p.staff?.name ?? '');
  const hasEdits = editedNames.length > 0;
  const people = data.payslips.map((p) => ({ staffId: p.staff_id, name: p.staff?.name ?? '' }));

  const confirmRecalc = () =>
    hasEdits
      ? Alert.alert(
          t('payroll.recalculateTitle'),
          t('payroll.recalculateBody', { names: editedNames.join(', ') }),
          [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('payroll.recalculate'), style: 'destructive', onPress: recalc },
          ],
        )
      : recalc();

  const confirmFinalize = () =>
    Alert.alert(
      t('payroll.finalizeTitle', { month: label }),
      t('payroll.finalizeBody', { month: label }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('payroll.finalize'),
          onPress: () => {
            setError(null);
            finalize.mutate(data.id, { onError: (e) => setError(mapRpcError(e)) });
          },
        },
      ],
    );

  const togglePaid = (p: Payslip) => {
    setError(null);
    if (p.paid_at)
      markPaid.mutate(
        { payslipId: p.id, paidOn: null, paidVia: null },
        { onError: (e) => setError(mapRpcError(e)) },
      );
    else setPaying(p);
  };

  const share = (p: Payslip) =>
    void sharePayslip(
      payslipHtml(
        {
          business: business.data ?? { name: active?.name ?? '' },
          staffName: p.staff?.name ?? '',
          designation: p.staff?.designation,
          month,
          lines: p.breakdown.lines,
          days: p.breakdown.days,
          gross: p.gross,
          deductions: p.deductions,
          net: p.net,
          paidAt: p.paid_at,
          paidVia: p.paid_via,
        },
        t,
      ),
      payslipFileName(month, p.staff?.name ?? ''),
    ).catch(() => setError('errors.generic'));

  return (
    <Screen>
      <AppText variant="title">{label}</AppText>
      <AppText variant="small">{t(`payroll.${data.status}`)}</AppText>
      <View style={styles.card}>
        <AppText variant="small">{t('payroll.total')}</AppText>
        <AppText testID="payroll-total" style={styles.total}>
          {formatMoney(total)}
        </AppText>
        {!draft ? (
          <AppText testID="paid-summary" variant="heading">
            {t('payroll.paidCount', { paid: paidCount, total: data.payslips.length })}
          </AppText>
        ) : null}
      </View>
      {data.payslips.length === 0 ? <AppText variant="muted">{t('payroll.empty')}</AppText> : null}
      {data.payslips.map((p) => (
        <View key={p.id} style={styles.card}>
          <Pressable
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
              {!draft ? (
                <AppText variant="small">
                  {p.paid_at && p.paid_via
                    ? t('payroll.paidOn', {
                        date: p.paid_at,
                        via: t(`payroll.paidVia.${p.paid_via}`),
                      })
                    : t('payroll.unpaid')}
                </AppText>
              ) : null}
            </View>
            <AppText variant="heading">{formatMoney(p.net)}</AppText>
          </Pressable>
          {!draft ? (
            <View style={styles.actions}>
              <Button
                testID={`share-${p.staff_id}`}
                variant="secondary"
                label={t('payroll.sharePayslip')}
                onPress={() => share(p)}
              />
              <Button
                testID={`paid-${p.staff_id}`}
                variant={p.paid_at ? 'link' : 'secondary'}
                label={t(p.paid_at ? 'payroll.markUnpaid' : 'payroll.markPaid')}
                loading={markPaid.isPending && markPaid.variables?.payslipId === p.id}
                onPress={() => togglePaid(p)}
              />
            </View>
          ) : null}
        </View>
      ))}
      {error && !paying && !unlocking ? <AppText variant="error">{t(error)}</AppText> : null}
      {error === 'errors.payrollStale' ? (
        <Button
          testID="stale-recalculate"
          label={t('payroll.recalculate')}
          loading={workOut.isPending}
          onPress={confirmRecalc}
        />
      ) : null}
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
          {data.payslips.length > 0 ? (
            <Button
              testID="finalize"
              label={t('payroll.finalize')}
              loading={finalize.isPending}
              onPress={confirmFinalize}
            />
          ) : null}
        </>
      ) : isOwner ? (
        <Button
          testID="unlock"
          variant="link"
          label={t('payroll.unlock')}
          onPress={() => setUnlocking(true)}
        />
      ) : null}
      {adjusting ? (
        <AdjustmentsSheet
          businessId={businessId}
          month={month}
          people={people}
          editedNames={editedNames}
          onClose={() => setAdjusting(false)}
        />
      ) : null}
      {paying ? (
        <MarkPaidSheet
          name={paying.staff?.name ?? ''}
          saving={markPaid.isPending}
          error={error ? t(error) : null}
          onCancel={() => {
            setPaying(null);
            setError(null);
          }}
          onSave={(paidOn, paidVia) =>
            markPaid.mutate(
              { payslipId: paying.id, paidOn, paidVia },
              { onSuccess: () => setPaying(null), onError: (e) => setError(mapRpcError(e)) },
            )
          }
        />
      ) : null}
      {unlocking ? (
        <NotePrompt
          title={t('payroll.unlockTitle', { month: label })}
          saving={unlock.isPending}
          error={error ? t(error) : null}
          onCancel={() => {
            setUnlocking(false);
            setError(null);
          }}
          onSave={(reason) =>
            unlock.mutate(
              { runId: data.id, reason },
              { onSuccess: () => setUnlocking(false), onError: (e) => setError(mapRpcError(e)) },
            )
          }
        >
          <AppText variant="small">{t('payroll.unlockBody')}</AppText>
        </NotePrompt>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  total: { fontSize: 28, fontWeight: '700', color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
