import { formatMoney } from '@vyapora/payroll';
import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { supabase } from '@/lib/supabase';
import { colors, radius, spacing } from '@/theme/tokens';
import { monthLabel } from './month-label';
import { payslipFileName, payslipHtml } from './payslip-html';
import { PayslipView } from './payslip-view';
import { sharePayslip } from './share-payslip';
import { usePayslipBusiness, type Payslip } from './use-payroll';

type MyPayslip = Payslip & { month: string };

/** The signed-in worker's payslips. RLS only returns their own, and only from finalized months. */
function useMyPayslips(staffId: string | null | undefined) {
  return useQuery({
    queryKey: ['payroll', 'mine', staffId],
    enabled: !!staffId,
    queryFn: async (): Promise<MyPayslip[]> => {
      const { data, error } = await supabase
        .from('payslips')
        .select(
          'id, staff_id, month, gross, deductions, net, paid_at, paid_via, breakdown, staff:staff(name, designation)',
        )
        .eq('staff_id', staffId!)
        .order('month', { ascending: false });
      if (error) throw Object.assign(new Error(error.message), error);
      return ((data ?? []) as unknown as MyPayslip[])
        .map((p) => ({
          ...p,
          gross: Number(p.gross),
          deductions: Number(p.deductions),
          net: Number(p.net),
        }))
        .sort((a, b) => b.month.localeCompare(a.month));
    },
  });
}

const paidText = (t: TFunction, p: Payslip) =>
  p.paid_at && p.paid_via
    ? t('payroll.paidOn', { date: p.paid_at, via: t(`payroll.paidVia.${p.paid_via}`) })
    : t('payroll.unpaid');

/** Worker: their finalized payslips, newest month first, and a link to their advances. */
export function MySalaryScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const payslips = useMyPayslips(active?.staffId);

  return (
    <Screen>
      <AppText variant="title">{t('payroll.mySalary')}</AppText>
      <Button
        testID="my-advances"
        variant="secondary"
        label={t('advances.mine')}
        onPress={() => router.push('/m/payroll/mine/advances')}
      />
      {payslips.isError ? (
        <AppText variant="error">{t(mapRpcError(payslips.error))}</AppText>
      ) : null}
      {payslips.data?.length === 0 ? (
        <AppText variant="muted">{t('payroll.noPayslips')}</AppText>
      ) : null}
      {(payslips.data ?? []).map((p) => (
        <Pressable
          key={p.id}
          testID={`my-payslip-${p.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/payroll/mine/${p.id}`)}
          style={styles.row}
        >
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="heading">{monthLabel(p.month, i18n.language)}</AppText>
            <AppText variant="small">{paidText(t, p)}</AppText>
          </View>
          <AppText variant="heading">{formatMoney(p.net)}</AppText>
        </Pressable>
      ))}
    </Screen>
  );
}

/** Worker: one payslip in full, with Download / share as PDF. */
export function MyPayslipScreen({ payslipId }: { payslipId: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const payslips = useMyPayslips(active?.staffId);
  const business = usePayslipBusiness(active?.id);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const p = payslips.data?.find((x) => x.id === payslipId);

  if (!p) {
    return (
      <Screen>
        {payslips.isError ? (
          <AppText variant="error">{t(mapRpcError(payslips.error))}</AppText>
        ) : (
          <AppText variant="muted">
            {t(payslips.data ? 'payroll.noPayslips' : 'common.loading')}
          </AppText>
        )}
      </Screen>
    );
  }

  const share = () => {
    setError(null);
    setSharing(true);
    const name = p.staff?.name ?? '';
    sharePayslip(
      payslipHtml(
        {
          business: business.data ?? { name: active?.name ?? '' },
          staffName: name,
          designation: p.staff?.designation,
          month: p.month,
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
      payslipFileName(p.month, name),
    )
      .catch(() => setError('errors.generic'))
      .finally(() => setSharing(false));
  };

  return (
    <Screen>
      <AppText variant="title">{monthLabel(p.month, i18n.language)}</AppText>
      <PayslipView payslip={{ ...p, lines: p.breakdown.lines, days: p.breakdown.days }} />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="share-my-payslip"
        label={t('payslip.share')}
        loading={sharing}
        onPress={share}
      />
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
});
