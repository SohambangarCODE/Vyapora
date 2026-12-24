import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { shortDate } from './format';
import { usePurchases } from './use-inventory';

/** Purchases, newest bill first. */
export function PurchasesScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const purchases = usePurchases(active?.id);
  const rows = purchases.data ?? [];
  return (
    <Screen onRefresh={() => void purchases.refetch()} refreshing={purchases.isRefetching}>
      <AppText variant="title">{t('inventory.purchases.title')}</AppText>
      <Button
        testID="purchases-add"
        label={t('inventory.purchases.newTitle')}
        onPress={() => router.push('/m/inventory/purchases/new')}
      />
      {purchases.isError ? (
        <AppText variant="error">{t(mapRpcError(purchases.error))}</AppText>
      ) : null}
      {purchases.data && rows.length === 0 ? (
        <AppText variant="muted">{t('inventory.purchases.empty')}</AppText>
      ) : null}
      {rows.map((p) => (
        <Pressable
          key={p.id}
          testID={`purchase-row-${p.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/inventory/purchases/${p.id}`)}
          style={styles.row}
        >
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="heading">{p.supplier_name ?? t('inventory.noSupplier')}</AppText>
            <AppText variant="small">
              {[
                shortDate(p.bill_date, i18n.language),
                p.bill_no ? t('inventory.purchases.billNoShort', { no: p.bill_no }) : null,
                p.status === 'cancelled' ? t('inventory.purchases.cancelled') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </View>
          <AppText
            variant="heading"
            style={
              p.status === 'cancelled'
                ? { textDecorationLine: 'line-through', color: colors.textMuted }
                : undefined
            }
          >
            {formatMoney(p.total)}
          </AppText>
        </Pressable>
      ))}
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
