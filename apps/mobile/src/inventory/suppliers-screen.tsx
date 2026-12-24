import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { useSuppliers } from './use-inventory';

type Filter = 'active' | 'archived';

/** The business's suppliers: active ones, or the archived ones. */
export function SuppliersScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<Filter>('active');
  const suppliers = useSuppliers(active?.id, filter);
  const rows = suppliers.data ?? [];

  return (
    <Screen onRefresh={() => void suppliers.refetch()} refreshing={suppliers.isRefetching}>
      <AppText variant="title">{t('inventory.suppliers.title')}</AppText>
      <Button
        testID="suppliers-add"
        label={t('inventory.suppliers.add')}
        onPress={() => router.push('/m/inventory/suppliers/new')}
      />
      <ChipGroup
        testID="suppliers-filter"
        options={[
          { value: 'active', label: t('inventory.suppliers.active') },
          { value: 'archived', label: t('inventory.filter.archived') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {suppliers.isError ? (
        <AppText variant="error">{t(mapRpcError(suppliers.error))}</AppText>
      ) : null}
      {suppliers.data && rows.length === 0 ? (
        <AppText variant="muted">{t('inventory.suppliers.empty')}</AppText>
      ) : null}
      {rows.map((s) => (
        <Pressable
          key={s.id}
          testID={`supplier-row-${s.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/inventory/suppliers/${s.id}`)}
          style={styles.row}
        >
          <AppText variant="heading">{s.name}</AppText>
          {s.phone || s.gstin ? (
            <AppText variant="small">{[s.phone, s.gstin].filter(Boolean).join(' · ')}</AppText>
          ) : null}
        </Pressable>
      ))}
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
