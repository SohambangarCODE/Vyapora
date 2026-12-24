import { formatMoney } from '@vyapora/payroll';
import { formatQty } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { shortDate } from './format';
import { useCancelPurchase, usePurchase } from './use-inventory';

/** One purchase: supplier, bill, lines and total; Cancel (with a reason) takes its stock back out. */
export function PurchaseScreen({ purchaseId }: { purchaseId: string }) {
  const { t, i18n } = useTranslation();
  const purchase = usePurchase(purchaseId);
  const cancel = useCancelPurchase();
  const [cancelling, setCancelling] = useState<{ reason: string; error?: string } | null>(null);

  const p = purchase.data;
  if (purchase.isError) {
    return (
      <Screen>
        <AppText variant="error">{t(mapRpcError(purchase.error))}</AppText>
      </Screen>
    );
  }
  if (!p) return <Screen>{null}</Screen>;

  const confirm = () => {
    if (!cancelling) return;
    const reason = cancelling.reason.trim();
    if (!reason)
      return setCancelling({ ...cancelling, error: 'inventory.purchases.reasonRequired' });
    cancel.mutate(
      { purchaseId: p.id, reason },
      {
        onSuccess: () => setCancelling(null),
        onError: (e) => {
          const key = mapRpcError(e);
          setCancelling({
            ...cancelling,
            error: key === 'errors.network' ? 'inventory.needsConnection' : key,
          });
        },
      },
    );
  };

  return (
    <Screen onRefresh={() => void purchase.refetch()} refreshing={purchase.isRefetching}>
      <AppText variant="title">{t('inventory.kinds.purchase')}</AppText>
      <View testID="purchase-header" style={{ gap: spacing.xs }}>
        <AppText variant="heading">{p.supplier_name ?? t('inventory.noSupplier')}</AppText>
        <AppText variant="small">
          {[
            p.bill_no ? t('inventory.purchases.billNoShort', { no: p.bill_no }) : null,
            shortDate(p.bill_date, i18n.language),
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
        {p.note ? <AppText variant="small">{p.note}</AppText> : null}
      </View>
      {p.status === 'cancelled' ? (
        <AppText testID="purchase-cancelled" variant="error">
          {t('inventory.purchases.cancelledBecause', { reason: p.cancel_reason ?? '' })}
        </AppText>
      ) : null}
      {p.lines.map((l) => (
        <Pressable
          key={l.id}
          testID={`purchase-line-${l.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/inventory/items/${l.item_id}`)}
          style={styles.row}
        >
          <AppText variant="heading" style={{ flex: 1 }}>
            {l.item_name}
          </AppText>
          <AppText variant="small">
            {`${formatQty(l.qty)} ${t(`inventory.units.${l.unit}`)} × ${formatMoney(l.unit_cost)} = ${formatMoney(
              Math.round(l.qty * l.unit_cost * 100) / 100,
            )}`}
          </AppText>
        </Pressable>
      ))}
      <AppText testID="purchase-total" variant="title">
        {formatMoney(p.total)}
      </AppText>
      {p.status === 'active' && !cancelling ? (
        <Button
          testID="purchase-cancel"
          variant="link"
          label={t('inventory.purchases.cancel')}
          onPress={() => setCancelling({ reason: '' })}
        />
      ) : null}
      {p.status === 'active' && cancelling ? (
        <View style={[styles.row, { gap: spacing.sm }]}>
          <AppText variant="small">{t('inventory.purchases.cancelHint')}</AppText>
          <TextField
            testID="cancel-reason"
            label={t('inventory.purchases.cancelReason')}
            value={cancelling.reason}
            onChangeText={(reason) => setCancelling({ reason })}
          />
          {cancelling.error ? <AppText variant="error">{t(cancelling.error)}</AppText> : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button
              testID="cancel-confirm"
              label={t('inventory.purchases.cancel')}
              loading={cancel.isPending}
              onPress={confirm}
            />
            <Button
              variant="secondary"
              label={t('inventory.purchases.keep')}
              onPress={() => setCancelling(null)}
            />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
