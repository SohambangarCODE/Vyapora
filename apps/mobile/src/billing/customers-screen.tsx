import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useCustomers, type CustomerFilter } from './use-billing';

/** The business's customers with what each owes; search, and All / Owes money / Archived. */
export function CustomersScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [search, setSearch] = useState('');
  const customers = useCustomers(active?.id, filter, search);
  const rows = customers.data ?? [];
  const owing = rows.filter((c) => c.due > 0);
  const owed = owing.reduce((sum, c) => sum + Math.round(c.due * 100), 0) / 100;

  return (
    <Screen onRefresh={() => void customers.refetch()} refreshing={customers.isRefetching}>
      <AppText variant="title">{t('billing.customers.title')}</AppText>
      <Button
        testID="customers-add"
        label={t('billing.customers.add')}
        onPress={() => router.push('/m/customers/new')}
      />
      <TextField
        testID="customers-search"
        label={t('billing.customers.search')}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
      />
      <ChipGroup
        testID="customers-filter"
        options={[
          { value: 'all', label: t('billing.customers.all') },
          { value: 'owes', label: t('billing.customers.owes') },
          { value: 'archived', label: t('billing.customers.archived') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {filter !== 'archived' && owing.length > 0 ? (
        <AppText testID="dues-header" variant="heading">
          {t('billing.customers.duesHeader', { amount: formatMoney(owed), count: owing.length })}
        </AppText>
      ) : null}
      {customers.isError ? (
        <AppText variant="error">{t(mapRpcError(customers.error))}</AppText>
      ) : null}
      {customers.data && rows.length === 0 ? (
        <AppText variant="muted">
          {t(search.trim() ? 'billing.customers.noMatch' : 'billing.customers.empty')}
        </AppText>
      ) : null}
      {rows.map((c) => (
        <Pressable
          key={c.id}
          testID={`customer-row-${c.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/customers/${c.id}`)}
          style={styles.row}
        >
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {c.name}
            </AppText>
            {c.due > 0 ? (
              <AppText variant="heading" style={{ color: colors.danger }}>
                {formatMoney(c.due)}
              </AppText>
            ) : null}
          </View>
          {c.phone || c.gstin ? (
            <AppText variant="small">{[c.phone, c.gstin].filter(Boolean).join(' · ')}</AppText>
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
