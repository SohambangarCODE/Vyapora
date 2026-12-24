import { formatMoney } from '@vyapora/payroll';
import { formatQty } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { shortDate } from './format';
import { useSetSupplierActive, useSupplier, useSupplierHistory } from './use-inventory';

/** One supplier: details, its purchases and stock-ins (newest first), edit, archive or restore. */
export function SupplierScreen({ supplierId }: { supplierId: string }) {
  const { t, i18n } = useTranslation();
  const supplier = useSupplier(supplierId);
  const history = useSupplierHistory(supplierId);
  const setActive = useSetSupplierActive();
  const [error, setError] = useState<string | null>(null);

  const s = supplier.data;
  if (supplier.isError) {
    return (
      <Screen>
        <AppText variant="error">{t(mapRpcError(supplier.error))}</AppText>
      </Screen>
    );
  }
  if (!s) return <Screen>{null}</Screen>;

  const change = (activeNow: boolean) =>
    setActive.mutate(
      { supplierId: s.id, active: activeNow },
      { onSuccess: () => setError(null), onError: (e) => setError(mapRpcError(e)) },
    );
  const archive = () =>
    Alert.alert(t('inventory.suppliers.archiveTitle'), t('inventory.suppliers.archiveBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('inventory.suppliers.archive'),
        style: 'destructive',
        onPress: () => change(false),
      },
    ]);

  const entries = history.data ?? [];
  return (
    <Screen
      onRefresh={() => void Promise.all([supplier.refetch(), history.refetch()])}
      refreshing={supplier.isRefetching}
    >
      <AppText variant="title">{s.name}</AppText>
      {!s.active ? (
        <AppText testID="supplier-archived" variant="error">
          {t('inventory.suppliers.archivedBanner')}
        </AppText>
      ) : null}
      <View testID="supplier-details" style={{ gap: spacing.xs }}>
        {s.phone ? (
          <AppText variant="small">{`${t('inventory.suppliers.phone')}: ${s.phone}`}</AppText>
        ) : null}
        {s.gstin ? <AppText variant="small">{`GSTIN: ${s.gstin}`}</AppText> : null}
        {s.note ? <AppText variant="small">{s.note}</AppText> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button
          testID="supplier-edit"
          variant="secondary"
          label={t('inventory.suppliers.editTitle')}
          onPress={() => router.push(`/m/inventory/suppliers/${s.id}/edit`)}
        />
        {s.active ? (
          <Button
            testID="supplier-archive"
            variant="link"
            label={t('inventory.suppliers.archive')}
            onPress={archive}
          />
        ) : (
          <Button
            testID="supplier-restore"
            variant="link"
            label={t('inventory.suppliers.restore')}
            loading={setActive.isPending}
            onPress={() => change(true)}
          />
        )}
      </View>
      {error ? <AppText variant="error">{t(error)}</AppText> : null}

      <AppText variant="heading">{t('inventory.history')}</AppText>
      {history.isError ? <AppText variant="error">{t(mapRpcError(history.error))}</AppText> : null}
      {history.data && entries.length === 0 ? (
        <AppText variant="muted">{t('inventory.suppliers.noHistory')}</AppText>
      ) : null}
      {entries.map((e) =>
        e.type === 'purchase' ? (
          <Pressable
            key={`p-${e.id}`}
            testID={`history-purchase-${e.id}`}
            accessibilityRole="button"
            onPress={() => router.push(`/m/inventory/purchases/${e.id}`)}
            style={styles.row}
          >
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {e.bill_no
                  ? t('inventory.purchases.billNoShort', { no: e.bill_no })
                  : t('inventory.kinds.purchase')}
              </AppText>
              <AppText variant="heading">{formatMoney(e.total)}</AppText>
            </View>
            <AppText variant="small">
              {[
                shortDate(e.bill_date, i18n.language),
                e.status === 'cancelled' ? t('inventory.purchases.cancelled') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </Pressable>
        ) : (
          <View key={`m-${e.id}`} testID={`history-stockin-${e.id}`} style={styles.row}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {e.item_name}
              </AppText>
              <AppText variant="heading">{`${formatQty(e.qty)} ${t(`inventory.units.${e.unit}`)}`}</AppText>
            </View>
            <AppText variant="small">
              {[
                t('inventory.kinds.stock_in'),
                shortDate(e.at, i18n.language),
                e.unit_cost !== null ? formatMoney(e.unit_cost) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </View>
        ),
      )}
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
