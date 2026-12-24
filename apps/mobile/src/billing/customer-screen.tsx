import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { shortDate } from '@/inventory/format';
import { colors, radius, spacing } from '@/theme/tokens';
import { useCustomer, useCustomerActivity } from './use-billing';

/** One customer: details, what they owe, their invoices and payments (newest first), new invoice, edit. */
export function CustomerScreen({ customerId }: { customerId: string }) {
  const { t, i18n } = useTranslation();
  const customer = useCustomer(customerId);
  const activity = useCustomerActivity(customerId);

  const c = customer.data;
  if (customer.isError) {
    return (
      <Screen>
        <AppText variant="error">{t(mapRpcError(customer.error))}</AppText>
      </Screen>
    );
  }
  if (!c) return <Screen>{null}</Screen>;

  const invoices = activity.data?.invoices ?? [];
  const payments = activity.data?.payments ?? [];
  return (
    <Screen
      onRefresh={() => void Promise.all([customer.refetch(), activity.refetch()])}
      refreshing={customer.isRefetching}
    >
      <AppText variant="title">{c.name}</AppText>
      {!c.active ? (
        <AppText testID="customer-archived" variant="error">
          {t('billing.customers.archivedBanner')}
        </AppText>
      ) : null}
      <View testID="customer-details" style={{ gap: spacing.xs }}>
        {c.phone ? (
          <AppText variant="small">{`${t('billing.customers.phone')}: ${c.phone}`}</AppText>
        ) : null}
        {c.gstin ? <AppText variant="small">{`GSTIN: ${c.gstin}`}</AppText> : null}
        {c.address ? <AppText variant="small">{c.address}</AppText> : null}
        {c.note ? <AppText variant="small">{c.note}</AppText> : null}
      </View>
      <View style={styles.due}>
        <AppText style={{ flex: 1 }}>{t('billing.customers.balanceDue')}</AppText>
        <AppText
          testID="customer-due"
          variant="heading"
          style={c.due > 0 ? { color: colors.danger } : undefined}
        >
          {formatMoney(c.due)}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {c.active ? (
          <Button
            testID="customer-new-invoice"
            label={t('billing.invoices.new')}
            onPress={() => router.push(`/m/invoices/new?customer=${c.id}`)}
          />
        ) : null}
        <Button
          testID="customer-edit"
          variant="secondary"
          label={t('billing.customers.editTitle')}
          onPress={() => router.push(`/m/customers/${c.id}/edit`)}
        />
      </View>

      {activity.isError ? (
        <AppText variant="error">{t(mapRpcError(activity.error))}</AppText>
      ) : null}
      <AppText variant="heading">{t('billing.invoices.title')}</AppText>
      {activity.data && invoices.length === 0 ? (
        <AppText variant="muted">{t('billing.customers.noInvoices')}</AppText>
      ) : null}
      {invoices.map((inv) => (
        <Pressable
          key={inv.id}
          testID={`customer-invoice-${inv.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/invoices/${inv.id}`)}
          style={styles.row}
        >
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {inv.number}
            </AppText>
            <AppText variant="heading">{formatMoney(inv.grand_total)}</AppText>
          </View>
          <AppText variant="small">
            {[
              shortDate(inv.invoice_date, i18n.language),
              inv.status === 'cancelled'
                ? t('billing.invoices.cancelled')
                : inv.balance_due > 0
                  ? t('billing.invoices.dueAmount', { amount: formatMoney(inv.balance_due) })
                  : t('billing.invoices.paid'),
            ].join(' · ')}
          </AppText>
        </Pressable>
      ))}

      <AppText variant="heading">{t('billing.payments.title')}</AppText>
      {activity.data && payments.length === 0 ? (
        <AppText variant="muted">{t('billing.customers.noPayments')}</AppText>
      ) : null}
      {payments.map((p) => (
        <View key={p.id} testID={`customer-payment-${p.id}`} style={styles.row}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <AppText
              variant="heading"
              style={[{ flex: 1 }, p.voided ? { textDecorationLine: 'line-through' } : null]}
            >
              {formatMoney(p.amount)}
            </AppText>
            <AppText variant="small">{t(`billing.methods.${p.method}`)}</AppText>
          </View>
          <AppText variant="small">
            {[
              p.invoice_number,
              shortDate(p.paid_on, i18n.language),
              p.voided ? t('billing.payments.voided') : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  due: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
