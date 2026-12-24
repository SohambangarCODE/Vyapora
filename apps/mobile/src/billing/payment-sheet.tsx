import {
  PAYMENT_METHODS,
  paymentSchema,
  toLocalDateString,
  type PaymentMethod,
} from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useAddPayment, type InvoiceView } from './use-billing';

/** Record money received against an invoice: amount (the balance by default), method, date, note. */
export function PaymentSheet({
  invoice,
  onDone,
  onCancel,
}: {
  invoice: Pick<InvoiceView, 'id' | 'balance_due' | 'invoice_date'>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const add = useAddPayment();
  const [amount, setAmount] = useState(String(invoice.balance_due));
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [paidOn, setPaidOn] = useState(toLocalDateString());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{
    amount?: string;
    paidOn?: string;
    note?: string;
    form?: string;
  }>({});

  const submit = () => {
    if (add.isPending) return;
    const parsed = paymentSchema.safeParse({ amount, method, paidOn, note });
    if (!parsed.success) {
      const e: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'amount') e.amount = 'inventory.invalidAmount';
        else if (issue.path[0] === 'paidOn') e.paidOn = 'billing.invoices.invalidDate';
        else if (issue.path[0] === 'note') e.note = 'billing.tooLong';
      }
      return setErrors(e);
    }
    const v = parsed.data;
    if (v.amount > invoice.balance_due) return setErrors({ amount: 'errors.paymentTooLarge' });
    if (v.paidOn > toLocalDateString())
      return setErrors({ paidOn: 'billing.payments.dateInFuture' });
    if (v.paidOn < invoice.invoice_date)
      return setErrors({ paidOn: 'errors.paymentBeforeInvoice' });
    setErrors({});
    add.mutate(
      { invoiceId: invoice.id, values: v },
      {
        onSuccess: onDone,
        onError: (err) => {
          const key = mapRpcError(err);
          setErrors({ form: key === 'errors.network' ? 'billing.needsConnection' : key });
        },
      },
    );
  };

  return (
    <View style={styles.box}>
      <AppText variant="heading">{t('billing.payments.add')}</AppText>
      <TextField
        testID="pay-amount"
        label={t('billing.payments.amount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={errors.amount ? t(errors.amount) : undefined}
      />
      <ChipGroup
        testID="pay-method"
        options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`billing.methods.${m}`) }))}
        value={method}
        onChange={setMethod}
      />
      <DateField
        testID="pay-date"
        label={t('billing.payments.paidOn')}
        value={paidOn}
        onChange={setPaidOn}
      />
      {errors.paidOn ? <AppText variant="error">{t(errors.paidOn)}</AppText> : null}
      <TextField
        testID="pay-note"
        label={t('billing.invoices.note')}
        value={note}
        onChangeText={setNote}
        error={errors.note ? t(errors.note) : undefined}
      />
      {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="pay-save"
          label={t('billing.payments.save')}
          loading={add.isPending}
          onPress={submit}
        />
        <Button variant="link" label={t('common.cancel')} onPress={onCancel} />
      </View>
    </View>
  );
}

/** Ask why before undoing something (a payment, an invoice); the reason is kept with it. */
export function ReasonBox({
  testID,
  title,
  hint,
  confirmLabel,
  loading,
  serverError,
  onConfirm,
  onCancel,
}: {
  testID: string;
  title: string;
  hint?: string;
  confirmLabel: string;
  loading: boolean;
  serverError: string | null;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const confirm = () => {
    const r = reason.trim();
    if (!r) return setError('errors.noteRequired');
    if (r.length > 200) return setError('billing.tooLong');
    setError(null);
    onConfirm(r);
  };
  const shown = error ?? serverError;
  return (
    <View style={styles.box}>
      <AppText variant="heading">{title}</AppText>
      {hint ? <AppText variant="small">{hint}</AppText> : null}
      <TextField
        testID={`${testID}-reason`}
        label={t('billing.reason')}
        value={reason}
        onChangeText={setReason}
      />
      {shown ? <AppText variant="error">{t(shown)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID={`${testID}-confirm`}
          label={confirmLabel}
          loading={loading}
          onPress={confirm}
        />
        <Button variant="link" label={t('common.cancel')} onPress={onCancel} />
      </View>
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
});
