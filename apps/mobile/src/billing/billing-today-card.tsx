import { formatMoney } from '@vyapora/payroll';
import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';
import { useSalesReport } from './use-billing';

/**
 * Home-screen card for owners and managers when invoices are on: "Today ₹X · Owed ₹Y", opening the
 * invoices list. Hidden without reports, while loading, and when the report can't be read.
 */
export function BillingTodayCard() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const enabled = useEnabledModules(active?.id ?? null);
  // The figures come from sales_report, which needs the reports module: don't ask when it's off.
  const show =
    !!active &&
    active.role !== 'staff' &&
    enabled.some((m) => m.key === 'invoices') &&
    enabled.some((m) => m.key === 'reports');
  const today = toLocalDateString();
  const report = useSalesReport(active?.id, today, today, show);
  if (!show || !report.data) return null;
  return (
    <Pressable
      testID="billing-today-card"
      accessibilityRole="button"
      onPress={() => router.navigate('/m/invoices')}
      style={styles.card}
    >
      <AppText variant="heading">
        {t('billing.todayCard', {
          sales: formatMoney(report.data.sales),
          owed: formatMoney(report.data.owed_now),
        })}
      </AppText>
      <AppText variant="small">{t('billing.todayCardHint')}</AppText>
    </Pressable>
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
});
