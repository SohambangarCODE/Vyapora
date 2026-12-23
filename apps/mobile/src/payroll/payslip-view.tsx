import { EARNING_CODES, formatMoney, type DaySummary, type PayLine } from '@vyapora/payroll';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';

export interface PayslipViewData {
  lines: PayLine[];
  days: DaySummary;
  gross: number;
  deductions: number;
  net: number;
  paid_at: string | null;
  paid_via: 'cash' | 'upi' | 'bank' | null;
}

/** A finalized payslip, read-only: lines, totals, paid status and attendance summary. */
export function PayslipView({ payslip }: { payslip: PayslipViewData }) {
  const { t } = useTranslation();
  const d = payslip.days;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.card}>
        {payslip.lines.map((l) => (
          <View key={l.code} testID={`view-line-${l.code}`} style={styles.line}>
            <View style={{ flex: 1 }}>
              <AppText>
                {EARNING_CODES.includes(l.code) ? '' : '− '}
                {t(`payroll.lines.${l.code}`)}
              </AppText>
              {l.note ? <AppText variant="small">{l.note}</AppText> : null}
            </View>
            <AppText>{formatMoney(l.amount)}</AppText>
          </View>
        ))}
        <View style={styles.line}>
          <AppText style={{ flex: 1 }}>{t('payroll.gross')}</AppText>
          <AppText>{formatMoney(payslip.gross)}</AppText>
        </View>
        <View style={styles.line}>
          <AppText style={{ flex: 1 }}>{t('payroll.deductions')}</AppText>
          <AppText>{formatMoney(payslip.deductions)}</AppText>
        </View>
        <View style={styles.line}>
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('payslip.net')}
          </AppText>
          <AppText testID="view-net" variant="heading">
            {formatMoney(payslip.net)}
          </AppText>
        </View>
        <AppText testID="view-paid" variant="small">
          {payslip.paid_at && payslip.paid_via
            ? t('payroll.paidOn', {
                date: payslip.paid_at,
                via: t(`payroll.paidVia.${payslip.paid_via}`),
              })
            : t('payroll.unpaid')}
        </AppText>
      </View>
      <View style={styles.card}>
        <AppText variant="heading">{t('payslip.days')}</AppText>
        <AppText variant="small">
          {t('payslip.paidDays')}: {d.paidDays} · {t('payslip.present')}: {d.present} ·{' '}
          {t('payslip.halfDay')}: {d.halfDay} · {t('payslip.absent')}: {d.absent}
        </AppText>
        <AppText variant="small">
          {t('payslip.paidLeave')}: {d.paidLeave} · {t('payslip.unpaidLeave')}: {d.unpaidLeave} ·{' '}
          {t('payslip.holiday')}: {d.holiday} · {t('payslip.weeklyOff')}: {d.weeklyOff}
        </AppText>
      </View>
    </View>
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
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
