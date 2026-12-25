import { formatMoney } from '@vyapora/payroll';
import {
  DECIMAL_UNITS,
  GST_RATES,
  STOCK_UNITS,
  lineTotals,
  type LineInput,
  type StockUnit,
  type TaxOptions,
} from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { TextField } from '@/components/text-field';
import type { Item } from '@/inventory/use-inventory';
import { colors, radius, spacing } from '@/theme/tokens';

/** One invoice line as typed: an item from stock, or free text (a service, labour, fees). */
export interface InvoiceLine {
  key: number;
  kind: 'item' | 'text';
  itemId?: string;
  itemName?: string;
  description: string;
  unit: StockUnit | '';
  qty: string;
  rate: string;
  discount: string;
  gstRate: string;
  hsn: string;
}

/** Message keys for an invalid field of a line, by the line schema's field name. */
export const LINE_FIELD_ERRORS: Record<string, string> = {
  qty: 'inventory.invalidQty',
  rate: 'inventory.invalidAmount',
  discount: 'errors.invalidDiscount',
  description: 'billing.invoices.invalidDescription',
  hsn: 'errors.hsnInvalid',
  unit: 'errors.invalidLine',
  gstRate: 'errors.invalidGstRate',
};

const NO_UNIT = 'none';
const num = (s: string) => {
  const n = Number(s);
  return s.trim() === '' || !Number.isFinite(n) ? 0 : n;
};

/** The line's numbers for the totals; fields not yet numbers count as 0. */
export function lineInput(l: InvoiceLine): LineInput {
  return { qty: num(l.qty), rate: num(l.rate), discount: num(l.discount), gstRate: num(l.gstRate) };
}

/** A new line for an item: its sale price, GST rate and HSN. */
export function itemLine(key: number, item: Item): InvoiceLine {
  return {
    key,
    kind: 'item',
    itemId: item.id,
    itemName: item.name,
    description: '',
    unit: item.unit,
    qty: '1',
    rate: item.sale_price === null ? '' : String(item.sale_price),
    discount: '',
    gstRate: String(item.gst_rate),
    hsn: item.hsn ?? '',
  };
}

export function textLine(key: number): InvoiceLine {
  return {
    key,
    kind: 'text',
    description: '',
    unit: '',
    qty: '1',
    rate: '',
    discount: '',
    gstRate: '0',
    hsn: '',
  };
}

/** Edit one line: quantity, rate, discount and (when GST is charged) its GST rate and HSN/SAC. */
export function InvoiceLineEditor({
  line,
  index,
  tax,
  errors,
  onChange,
  onRemove,
}: {
  line: InvoiceLine;
  index: number;
  tax: TaxOptions;
  errors: Record<string, string>;
  onChange: (patch: Partial<InvoiceLine>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const err = (field: string) =>
    errors[`${field}-${index}`] ? t(errors[`${field}-${index}`]!) : undefined;
  const qtyKeyboard =
    line.unit === '' || DECIMAL_UNITS.includes(line.unit) ? 'decimal-pad' : 'number-pad';
  const total = lineTotals(lineInput(line), tax).total;

  return (
    <View testID={`line-${index}`} style={styles.box}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {line.kind === 'item'
            ? `${line.itemName} (${t(`inventory.units.${line.unit}`)})`
            : t('billing.invoices.textLine')}
        </AppText>
        <Button
          testID={`line-remove-${index}`}
          variant="link"
          label={t('billing.invoices.remove')}
          onPress={onRemove}
        />
      </View>
      {line.kind === 'text' ? (
        <>
          <TextField
            testID={`line-desc-${index}`}
            label={t('billing.invoices.description')}
            value={line.description}
            onChangeText={(description) => onChange({ description })}
            error={err('description')}
          />
          <View style={{ gap: spacing.xs }}>
            <AppText variant="small">{t('billing.invoices.unit')}</AppText>
            <ChipGroup
              testID={`line-unit-${index}`}
              options={[
                { value: NO_UNIT, label: t('billing.invoices.noUnit') },
                ...STOCK_UNITS.map((u) => ({ value: u, label: t(`inventory.units.${u}`) })),
              ]}
              value={line.unit === '' ? NO_UNIT : line.unit}
              onChange={(u) => onChange({ unit: u === NO_UNIT ? '' : (u as StockUnit) })}
            />
          </View>
        </>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField
            testID={`line-qty-${index}`}
            label={t('inventory.qty')}
            value={line.qty}
            onChangeText={(qty) => onChange({ qty })}
            keyboardType={qtyKeyboard}
            error={err('qty')}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            testID={`line-rate-${index}`}
            label={t('billing.invoices.rate')}
            value={line.rate}
            onChangeText={(rate) => onChange({ rate })}
            keyboardType="decimal-pad"
            error={err('rate')}
          />
        </View>
      </View>
      <TextField
        testID={`line-discount-${index}`}
        label={t('billing.invoices.discount')}
        value={line.discount}
        onChangeText={(discount) => onChange({ discount })}
        keyboardType="decimal-pad"
        error={err('discount')}
      />
      {tax.chargeGst ? (
        <>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="small">{t('billing.gstRate')}</AppText>
            <ChipGroup
              testID={`line-gst-${index}`}
              options={GST_RATES.map((r) => ({ value: String(r), label: `${r}%` }))}
              value={line.gstRate}
              onChange={(gstRate) => onChange({ gstRate })}
            />
            {err('gstRate') ? <AppText variant="error">{err('gstRate')}</AppText> : null}
          </View>
          <TextField
            testID={`line-hsn-${index}`}
            label={t('billing.hsn')}
            value={line.hsn}
            onChangeText={(hsn) => onChange({ hsn })}
            keyboardType="number-pad"
            error={err('hsn')}
          />
        </>
      ) : null}
      {err('unit') ? <AppText variant="error">{err('unit')}</AppText> : null}
      <AppText testID={`line-total-${index}`} variant="small" style={{ textAlign: 'right' }}>
        {formatMoney(total)}
      </AppText>
    </View>
  );
}

/** Pick an active item to bill; search by name or SKU. */
export function ItemPicker({
  items,
  loading,
  onPick,
  onCancel,
}: {
  items: Item[];
  loading: boolean;
  onPick: (item: Item) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const offered = items.filter(
    (i) =>
      i.active &&
      (!needle ||
        i.name.toLowerCase().includes(needle) ||
        (i.sku ?? '').toLowerCase().includes(needle)),
  );
  return (
    <View style={styles.box}>
      <TextField
        testID="pick-item-search"
        label={t('inventory.search')}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
      />
      {!loading && offered.length === 0 ? (
        <AppText variant="muted">{t('inventory.nothingHere')}</AppText>
      ) : null}
      {offered.map((item) => (
        <Pressable
          key={item.id}
          testID={`pick-item-${item.id}`}
          accessibilityRole="button"
          onPress={() => onPick(item)}
          style={styles.pick}
        >
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <AppText style={{ flex: 1 }}>{item.name}</AppText>
            {item.sale_price !== null ? (
              <AppText variant="small">{formatMoney(item.sale_price)}</AppText>
            ) : null}
          </View>
          {item.sku ? <AppText variant="small">{item.sku}</AppText> : null}
        </Pressable>
      ))}
      <Button variant="link" label={t('common.cancel')} onPress={onCancel} />
    </View>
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
