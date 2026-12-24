import { formatMoney } from '@vyapora/payroll';
import { formatQty, stockValue, toLocalDateString } from '@vyapora/shared';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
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
import { inventoryCsv } from './inventory-csv';
import { useItems, type Item, type ItemFilter } from './use-inventory';

const FILTERS: ItemFilter[] = ['all', 'low', 'archived'];

/** The stock list: search, All / Low stock / Archived, stock value, add, and CSV export. */
export function ItemsListScreen({ initialFilter }: { initialFilter?: ItemFilter }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<ItemFilter>(initialFilter ?? 'all');
  // The tab stays mounted, so a later ?filter=low (the home card) must switch the list too.
  const [seenFilter, setSeenFilter] = useState(initialFilter);
  if (initialFilter !== seenFilter) {
    setSeenFilter(initialFilter);
    if (initialFilter) setFilter(initialFilter);
  }
  // Clear the param once used, so tapping the card again changes it again.
  useEffect(() => {
    if (initialFilter) router.setParams({ filter: undefined });
  }, [initialFilter]);
  const [search, setSearch] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const items = useItems(active?.id, filter);

  const needle = search.trim().toLowerCase();
  const all = items.data ?? [];
  const rows = needle
    ? all.filter(
        (i) =>
          i.name.toLowerCase().includes(needle) || (i.sku ?? '').toLowerCase().includes(needle),
      )
    : all;
  const qty = (i: Item) => `${formatQty(i.stock_qty)} ${t(`inventory.units.${i.unit}`)}`;

  const exportCsv = async () => {
    setExportError(null);
    setExporting(true);
    try {
      const file = new File(Paths.cache, `stock-${toLocalDateString()}.csv`);
      if (file.exists) file.delete();
      file.create();
      file.write(
        inventoryCsv(
          all.map((i) => ({
            name: i.name,
            category: i.category_name,
            unit: i.unit,
            sku: i.sku,
            stock: i.stock_qty,
            reorderLevel: i.reorder_level,
            costPrice: i.cost_price,
            salePrice: i.sale_price,
          })),
        ),
      );
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/csv',
        UTI: 'public.comma-separated-values-text',
        dialogTitle: t('modules.inventory.title'),
      });
    } catch {
      setExportError('errors.generic');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen onRefresh={() => void items.refetch()} refreshing={items.isRefetching}>
      <AppText variant="title">{t('modules.inventory.title')}</AppText>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Button
          testID="items-purchases"
          variant="link"
          label={t('inventory.purchases.title')}
          onPress={() => router.push('/m/inventory/purchases')}
        />
        <Button
          testID="items-suppliers"
          variant="link"
          label={t('inventory.suppliers.title')}
          onPress={() => router.push('/m/inventory/suppliers')}
        />
      </View>
      {filter === 'all' && items.data ? (
        <AppText testID="stock-value" variant="muted">
          {t('inventory.stockValue', { value: formatMoney(stockValue(all)) })}
        </AppText>
      ) : null}
      <Button
        testID="items-add"
        label={t('inventory.addItem')}
        onPress={() => router.push('/m/inventory/items/new')}
      />
      <TextField
        testID="items-search"
        label={t('inventory.search')}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
      />
      <ChipGroup
        testID="items-filter"
        options={FILTERS.map((f) => ({ value: f, label: t(`inventory.filter.${f}`) }))}
        value={filter}
        onChange={setFilter}
      />
      {items.isError ? <AppText variant="error">{t(mapRpcError(items.error))}</AppText> : null}
      {items.data && all.length === 0 && filter === 'all' ? (
        <View testID="items-empty" style={{ gap: spacing.md }}>
          <AppText variant="muted">{t('inventory.empty')}</AppText>
          <Button
            variant="secondary"
            label={t('inventory.addFirst')}
            onPress={() => router.push('/m/inventory/items/new')}
          />
        </View>
      ) : null}
      {items.data && rows.length === 0 && (all.length > 0 || filter !== 'all') ? (
        <AppText variant="muted">{t('inventory.nothingHere')}</AppText>
      ) : null}
      {rows.map((i) => (
        <Pressable
          key={i.id}
          testID={`item-row-${i.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/inventory/items/${i.id}`)}
          style={styles.row}
        >
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="heading">{i.name}</AppText>
            {i.category_name || i.sku ? (
              <AppText variant="small">
                {[i.category_name, i.sku].filter(Boolean).join(' · ')}
              </AppText>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end', gap: spacing.xs }}>
            <AppText variant="heading" style={i.is_low ? { color: colors.danger } : undefined}>
              {qty(i)}
            </AppText>
            {i.stock_qty < 0 ? (
              <AppText testID={`recount-${i.id}`} variant="error">
                {t('inventory.recount')}
              </AppText>
            ) : i.is_low ? (
              <AppText testID={`low-${i.id}`} variant="error">
                {t('inventory.low')}
              </AppText>
            ) : null}
          </View>
        </Pressable>
      ))}
      {filter === 'all' && all.length > 0 ? (
        <>
          {exportError ? <AppText variant="error">{t(exportError)}</AppText> : null}
          <Button
            testID="items-export"
            variant="secondary"
            label={t('inventory.exportCsv')}
            loading={exporting}
            onPress={() => void exportCsv()}
          />
        </>
      ) : null}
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
