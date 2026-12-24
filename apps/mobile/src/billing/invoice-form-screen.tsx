import { formatMoney } from '@vyapora/payroll';
import {
  PAYMENT_METHODS,
  invoiceSchema,
  invoiceTotals,
  toLocalDateString,
  type PaymentMethod,
} from '@vyapora/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useItems } from '@/inventory/use-inventory';
import { colors, radius, spacing } from '@/theme/tokens';
import { CustomerPicker, type PickedCustomer } from './customer-picker';
import {
  InvoiceLineEditor,
  ItemPicker,
  itemLine,
  lineInput,
  textLine,
  type InvoiceLine,
} from './invoice-line-sheet';
import { useBillingSettings, useCreateInvoice, useCustomer } from './use-billing';

type PayMode = 'full' | 'part' | 'none';

/** Where a schema issue on a line's field is shown, and with which message. */
const LINE_FIELD_ERRORS: Record<string, string> = {
  qty: 'inventory.invalidQty',
  rate: 'inventory.invalidAmount',
  discount: 'errors.invalidDiscount',
  description: 'billing.invoices.invalidDescription',
  hsn: 'errors.hsnInvalid',
  unit: 'errors.invalidLine',
  gstRate: 'errors.invalidGstRate',
};

/** A new invoice: customer or walk-in, lines, live totals with GST, and the payment taken now. */
export function InvoiceFormScreen({ customerId }: { customerId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const settings = useBillingSettings(active?.id);
  const enabled = useEnabledModules(active?.id ?? null);
  const inventoryOn = enabled.some((m) => m.key === 'inventory');
  const items = useItems(inventoryOn ? active?.id : null, 'all');
  const preselected = useCustomer(customerId);
  const create = useCreateInvoice();
  const submitting = useRef(false);
  const nextKey = useRef(0);
  const appliedPreselect = useRef(false);

  const [customer, setCustomer] = useState<PickedCustomer | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(toLocalDateString());
  const [includeGst, setIncludeGst] = useState(true);
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [picking, setPicking] = useState(false);
  const [mode, setMode] = useState<PayMode>('full');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const pre = preselected.data;
  useEffect(() => {
    if (pre && pre.active && !appliedPreselect.current) {
      appliedPreselect.current = true;
      setCustomer({ id: pre.id, name: pre.name });
    }
  }, [pre]);

  if (!active) return null;
  const s = settings.data;
  const chargeGst = s?.chargeGst ?? false;
  const tax = { chargeGst, pricesIncludeGst: chargeGst ? includeGst : true };
  const totals = invoiceTotals(lines.map(lineInput), tax);

  const chooseCustomer = (c: PickedCustomer | null) => {
    setCustomer(c);
    if (!c) setMode('full');
  };
  const update = (index: number, patch: Partial<InvoiceLine>) =>
    setLines((ls) => ls.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const submit = () => {
    if (submitting.current) return;
    setError(null);
    setFieldErrors({});
    if (lines.length === 0 || lines.length > 100) return setError('errors.noLines');
    if (invoiceDate > toLocalDateString()) return setError('errors.dateInFuture');
    const parsed = invoiceSchema.safeParse({
      customerId: customer?.id,
      invoiceDate,
      pricesIncludeGst: tax.pricesIncludeGst,
      note,
      lines: lines.map((l) =>
        l.kind === 'item'
          ? {
              kind: 'item',
              itemId: l.itemId,
              qty: l.qty,
              rate: l.rate,
              discount: l.discount,
              gstRate: l.gstRate,
              hsn: l.hsn,
            }
          : {
              kind: 'text',
              description: l.description,
              unit: l.unit,
              qty: l.qty,
              rate: l.rate,
              discount: l.discount,
              gstRate: l.gstRate,
              hsn: l.hsn,
            },
      ),
      payment: { mode, amount: mode === 'part' ? amount : undefined, method },
    });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      let general: string | null = null;
      for (const issue of parsed.error.issues) {
        const [head, index, field] = issue.path;
        if (head === 'lines' && typeof index === 'number' && typeof field === 'string')
          errs[`${field}-${index}`] = LINE_FIELD_ERRORS[field] ?? 'errors.invalidLine';
        else if (head === 'payment' && index === 'amount')
          errs.amount = 'billing.invoices.invalidPayAmount';
        else if (head === 'payment') general = 'errors.walkInMustPay';
        else if (head === 'note') errs.note = 'billing.tooLong';
        else if (head === 'invoiceDate') general = 'billing.invoices.invalidDate';
        else general = 'errors.invalidLine';
      }
      setFieldErrors(errs);
      if (general) setError(general);
      else if (Object.keys(errs).length > 0) setError('billing.invoices.fixLines');
      return;
    }
    if (mode === 'part' && (parsed.data.payment.amount ?? 0) > totals.grandTotal)
      return setFieldErrors({ amount: 'errors.paymentTooLarge' });
    submitting.current = true;
    create.mutate(
      { businessId: active.id, values: parsed.data },
      {
        onSuccess: (id) => router.replace(`/m/invoices/${id}`),
        onError: (e) => {
          const key = mapRpcError(e);
          setError(key === 'errors.network' ? 'billing.needsConnection' : key);
        },
        onSettled: () => (submitting.current = false),
      },
    );
  };

  const walkIn = customer === null;
  return (
    <Screen>
      <AppText variant="title">{t('billing.invoices.new')}</AppText>
      {settings.isError ? (
        <AppText variant="error">{t('billing.settingsUnavailable')}</AppText>
      ) : null}
      {s && !s.upiId ? (
        active.role === 'owner' ? (
          <Button
            testID="invoice-setup-billing"
            variant="link"
            label={t('billing.invoices.setUpBilling')}
            onPress={() => router.push('/billing-settings')}
          />
        ) : (
          <AppText testID="invoice-setup-note" variant="small">
            {t('billing.invoices.setUpBillingNote')}
          </AppText>
        )
      ) : null}
      <CustomerPicker businessId={active.id} value={customer} onChange={chooseCustomer} />
      <DateField
        testID="invoice-date"
        label={t('billing.invoices.date')}
        value={invoiceDate}
        onChange={setInvoiceDate}
      />
      {chargeGst ? (
        <View style={styles.switchRow}>
          <AppText style={{ flex: 1 }}>{t('billing.invoices.pricesIncludeGst')}</AppText>
          <Switch
            testID="invoice-include-gst"
            accessibilityLabel={t('billing.invoices.pricesIncludeGst')}
            value={includeGst}
            onValueChange={setIncludeGst}
            trackColor={{ true: colors.primary }}
          />
        </View>
      ) : null}

      <AppText variant="heading">{t('billing.invoices.lines')}</AppText>
      {lines.map((l, i) => (
        <InvoiceLineEditor
          key={l.key}
          line={l}
          index={i}
          tax={tax}
          errors={fieldErrors}
          onChange={(patch) => update(i, patch)}
          onRemove={() => setLines((ls) => ls.filter((_, j) => j !== i))}
        />
      ))}
      {picking ? (
        <ItemPicker
          items={items.data ?? []}
          loading={items.isLoading}
          onPick={(item) => {
            setLines((ls) => [...ls, itemLine(nextKey.current++, item)]);
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          {inventoryOn ? (
            <Button
              testID="invoice-add-item"
              variant="secondary"
              label={t('billing.invoices.addItem')}
              onPress={() => setPicking(true)}
            />
          ) : null}
          <Button
            testID="invoice-add-text"
            variant="secondary"
            label={t('billing.invoices.addText')}
            onPress={() => setLines((ls) => [...ls, textLine(nextKey.current++)])}
          />
        </View>
      )}

      <View style={styles.totals}>
        <TotalRow
          testID="total-subtotal"
          label={t('billing.invoices.subtotal')}
          amount={totals.subtotal}
        />
        {chargeGst ? (
          <>
            <TotalRow testID="total-cgst" label={t('billing.invoices.cgst')} amount={totals.cgst} />
            <TotalRow testID="total-sgst" label={t('billing.invoices.sgst')} amount={totals.sgst} />
          </>
        ) : null}
        <TotalRow
          testID="total-roundoff"
          label={t('billing.invoices.roundOff')}
          amount={totals.roundOff}
        />
        <View style={styles.totalRow}>
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('billing.invoices.total')}
          </AppText>
          <AppText testID="total-grand" variant="title">
            {formatMoney(totals.grandTotal)}
          </AppText>
        </View>
      </View>

      <AppText variant="heading">{t('billing.invoices.paidNow')}</AppText>
      <ChipGroup
        testID="invoice-pay-mode"
        options={[
          { value: 'full', label: t('billing.invoices.payFull') },
          { value: 'part', label: t('billing.invoices.payPart') },
          { value: 'none', label: t('billing.invoices.payNone') },
        ]}
        value={mode}
        onChange={setMode}
        disabled={walkIn ? ['part', 'none'] : []}
      />
      {walkIn ? <AppText variant="small">{t('billing.invoices.walkInPaysFull')}</AppText> : null}
      {mode === 'part' ? (
        <TextField
          testID="invoice-pay-amount"
          label={t('billing.invoices.payAmount')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          error={fieldErrors.amount ? t(fieldErrors.amount) : undefined}
        />
      ) : null}
      {mode !== 'none' ? (
        <ChipGroup
          testID="invoice-pay-method"
          options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`billing.methods.${m}`) }))}
          value={method}
          onChange={setMethod}
        />
      ) : null}
      <TextField
        testID="invoice-note"
        label={t('billing.invoices.note')}
        value={note}
        onChangeText={setNote}
        error={fieldErrors.note ? t(fieldErrors.note) : undefined}
      />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="invoice-save"
        label={t('billing.invoices.save')}
        loading={create.isPending}
        disabled={!s}
        onPress={submit}
      />
    </Screen>
  );
}

function TotalRow({ testID, label, amount }: { testID: string; label: string; amount: number }) {
  return (
    <View style={styles.totalRow}>
      <AppText style={{ flex: 1 }}>{label}</AppText>
      <AppText testID={testID}>{formatMoney(amount)}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  totals: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
