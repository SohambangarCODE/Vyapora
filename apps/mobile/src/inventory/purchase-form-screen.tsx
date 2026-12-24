import { formatMoney } from '@vyapora/payroll';
import { DECIMAL_UNITS, purchaseSchema, toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useCreatePurchase, useItems, useSuppliers, type Item } from './use-inventory';

const NONE = 'none';
interface Line {
  key: number;
  item: Item;
  qty: string;
  unitCost: string;
}

/** Paise for a line, or 0 while its fields aren't numbers yet. */
function linePaise(l: Line): number {
  const q = Number(l.qty);
  const c = Number(l.unitCost);
  if (l.qty.trim() === '' || l.unitCost.trim() === '' || !Number.isFinite(q) || !Number.isFinite(c))
    return 0;
  return Math.round(q * c * 100);
}

/** A supplier's bill: several items stocked in together, with a running total. */
export function PurchaseFormScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const items = useItems(active?.id, 'all');
  const suppliers = useSuppliers(active?.id);
  const create = useCreatePurchase();
  const submitting = useRef(false);
  const nextKey = useRef(0);
  const [supplierId, setSupplierId] = useState<string | undefined>();
  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(toLocalDateString());
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  if (!active) return null;
  const totalPaise = lines.reduce((sum, l) => sum + linePaise(l), 0);
  const needle = search.trim().toLowerCase();
  const offered = (items.data ?? []).filter(
    (i) =>
      i.active &&
      (!needle ||
        i.name.toLowerCase().includes(needle) ||
        (i.sku ?? '').toLowerCase().includes(needle)),
  );

  const pick = (item: Item) => {
    setLines((ls) => [
      ...ls,
      {
        key: nextKey.current++,
        item,
        qty: '',
        unitCost: item.cost_price === null ? '' : String(item.cost_price),
      },
    ]);
    setPicking(false);
    setSearch('');
  };
  const update = (index: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const submit = () => {
    if (submitting.current) return;
    setError(null);
    setLineErrors({});
    if (lines.length === 0 || lines.length > 100) return setError('errors.noLines');
    if (billDate > toLocalDateString()) return setError('errors.dateInFuture');
    const parsed = purchaseSchema.safeParse({
      supplierId,
      billNo,
      billDate,
      note,
      lines: lines.map((l) => ({ itemId: l.item.id, qty: l.qty, unitCost: l.unitCost })),
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const [head, index, field] = issue.path;
        if (
          head === 'lines' &&
          typeof index === 'number' &&
          (field === 'qty' || field === 'unitCost')
        )
          errs[`${field}-${index}`] =
            field === 'qty' ? 'inventory.invalidQty' : 'inventory.invalidAmount';
        else if (head === 'billNo') errs.billNo = 'inventory.purchases.invalidBillNo';
        else if (head === 'note') errs.note = 'inventory.purchases.invalidNote';
        else if (head === 'billDate') errs.billDate = 'inventory.purchases.invalidDate';
      }
      setLineErrors(errs);
      return;
    }
    submitting.current = true;
    create.mutate(
      { businessId: active.id, values: parsed.data },
      {
        onSuccess: (id) => router.replace(`/m/inventory/purchases/${id}`),
        onError: (e) => {
          const key = mapRpcError(e);
          setError(key === 'errors.network' ? 'inventory.needsConnection' : key);
        },
        onSettled: () => (submitting.current = false),
      },
    );
  };

  const supplierList = suppliers.data ?? [];
  return (
    <Screen>
      <AppText variant="title">{t('inventory.purchases.newTitle')}</AppText>
      {supplierList.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="small">{t('inventory.supplier')}</AppText>
          <ChipGroup
            testID="purchase-supplier"
            options={[
              { value: NONE, label: t('inventory.noSupplier') },
              ...supplierList.map((s) => ({ value: s.id, label: s.name })),
            ]}
            value={supplierId ?? NONE}
            onChange={(v) => setSupplierId(v === NONE ? undefined : v)}
          />
        </View>
      ) : null}
      <TextField
        testID="purchase-bill-no"
        label={t('inventory.purchases.billNo')}
        value={billNo}
        onChangeText={setBillNo}
        error={lineErrors.billNo ? t(lineErrors.billNo) : undefined}
      />
      <DateField
        testID="purchase-date"
        label={t('inventory.purchases.billDate')}
        value={billDate}
        onChange={setBillDate}
      />
      {lineErrors.billDate ? <AppText variant="error">{t(lineErrors.billDate)}</AppText> : null}

      <AppText variant="heading">{t('inventory.purchases.items')}</AppText>
      {lines.map((l, i) => {
        const keyboard = DECIMAL_UNITS.includes(l.item.unit) ? 'decimal-pad' : 'number-pad';
        return (
          <View key={l.key} testID={`line-${i}`} style={styles.box}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {`${l.item.name} (${t(`inventory.units.${l.item.unit}`)})`}
              </AppText>
              <Button
                testID={`line-remove-${i}`}
                variant="link"
                label={t('inventory.purchases.remove')}
                onPress={() => setLines((ls) => ls.filter((_, j) => j !== i))}
              />
            </View>
            <TextField
              testID={`line-qty-${i}`}
              label={t('inventory.qty')}
              value={l.qty}
              onChangeText={(qty) => update(i, { qty })}
              keyboardType={keyboard}
              error={lineErrors[`qty-${i}`] ? t(lineErrors[`qty-${i}`]!) : undefined}
            />
            <TextField
              testID={`line-cost-${i}`}
              label={t('inventory.purchases.unitCost')}
              value={l.unitCost}
              onChangeText={(unitCost) => update(i, { unitCost })}
              keyboardType="decimal-pad"
              error={lineErrors[`unitCost-${i}`] ? t(lineErrors[`unitCost-${i}`]!) : undefined}
            />
            <AppText variant="small" style={{ textAlign: 'right' }}>
              {formatMoney(linePaise(l) / 100)}
            </AppText>
          </View>
        );
      })}
      {picking ? (
        <View style={styles.box}>
          <TextField
            testID="pick-item-search"
            label={t('inventory.search')}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
          />
          {items.data && offered.length === 0 ? (
            <AppText variant="muted">{t('inventory.nothingHere')}</AppText>
          ) : null}
          {offered.map((item) => (
            <Pressable
              key={item.id}
              testID={`pick-item-${item.id}`}
              accessibilityRole="button"
              onPress={() => pick(item)}
              style={styles.pick}
            >
              <AppText>{item.name}</AppText>
              {item.sku ? <AppText variant="small">{item.sku}</AppText> : null}
            </Pressable>
          ))}
          <Button variant="link" label={t('common.cancel')} onPress={() => setPicking(false)} />
        </View>
      ) : (
        <Button
          testID="purchase-add-line"
          variant="secondary"
          label={t('inventory.purchases.addItem')}
          onPress={() => setPicking(true)}
        />
      )}
      <AppText testID="purchase-total" variant="title">
        {formatMoney(totalPaise / 100)}
      </AppText>
      <TextField
        testID="purchase-note"
        label={t('inventory.note')}
        value={note}
        onChangeText={setNote}
        error={lineErrors.note ? t(lineErrors.note) : undefined}
      />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="purchase-save"
        label={t('inventory.purchases.save')}
        loading={create.isPending}
        onPress={submit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pick: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
});
