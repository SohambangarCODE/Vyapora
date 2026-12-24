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
import { shortDate } from '@/inventory/format';
import { colors, radius, spacing } from '@/theme/tokens';
import { invoiceBadge, useInvoices, type InvoiceBadge, type InvoiceFilter } from './use-billing';

const BADGE_COLOR: Record<InvoiceBadge, string> = {
  paid: colors.success,
  part: colors.warning,
  unpaid: colors.danger,
  cancelled: colors.textMuted,
};

/** Invoices, newest first: search by number or customer; All / Unpaid / Cancelled. */
export function InvoicesScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<InvoiceFilter>('all');
  const [search, setSearch] = useState('');
  const invoices = useInvoices(active?.id, filter, search);
  const rows = invoices.data?.pages.flat() ?? [];
  // A page can shift when an invoice is added while scrolling; drop repeats by id.
  const seen = new Set<string>();
  const unique = rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));

  return (
    <Screen onRefresh={() => void invoices.refetch()} refreshing={invoices.isRefetching}>
      <AppText variant="title">{t('billing.invoices.title')}</AppText>
      <Button
        testID="invoices-new"
        label={t('billing.invoices.new')}
        onPress={() => router.push('/m/invoices/new')}
      />
      <TextField
        testID="invoices-search"
        label={t('billing.invoices.search')}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        autoCapitalize="characters"
      />
      <ChipGroup
        testID="invoices-filter"
        options={[
          { value: 'all', label: t('billing.customers.all') },
          { value: 'unpaid', label: t('billing.invoices.unpaid') },
          { value: 'cancelled', label: t('billing.invoices.cancelled') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {invoices.isError ? (
        <AppText variant="error">{t(mapRpcError(invoices.error))}</AppText>
      ) : null}
      {invoices.data && unique.length === 0 ? (
        <AppText variant="muted">
          {t(
            search.trim() || filter !== 'all'
              ? 'billing.invoices.noMatch'
              : 'billing.invoices.empty',
          )}
        </AppText>
      ) : null}
      {unique.map((inv) => {
        const badge = invoiceBadge(inv);
        return (
          <Pressable
            key={inv.id}
            testID={`invoice-row-${inv.id}`}
            accessibilityRole="button"
            onPress={() => router.push(`/m/invoices/${inv.id}`)}
            style={styles.row}
          >
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {inv.number}
              </AppText>
              <AppText
                variant="heading"
                style={badge === 'cancelled' ? { textDecorationLine: 'line-through' } : undefined}
              >
                {formatMoney(inv.grand_total)}
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
              <AppText variant="small" style={{ flex: 1 }}>
                {`${inv.customer_name ?? t('billing.invoices.walkIn')} · ${shortDate(inv.invoice_date, i18n.language)}`}
              </AppText>
              <AppText variant="small" style={{ color: BADGE_COLOR[badge], fontWeight: '600' }}>
                {t(`billing.status.${badge}`)}
              </AppText>
            </View>
          </Pressable>
        );
      })}
      {invoices.hasNextPage ? (
        <Button
          testID="invoices-more"
          variant="secondary"
          label={t('billing.invoices.loadMore')}
          loading={invoices.isFetchingNextPage}
          onPress={() => void invoices.fetchNextPage()}
        />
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
