import { formatMoney } from '@vyapora/payroll';
import {
  PAYMENT_METHODS,
  deliverySchema,
  toLocalDateString,
  type PaymentMethod,
} from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useDeliverJob } from './use-workshop';

type Mode = 'full' | 'part' | 'none';

/** Six months from today, the usual gap to the next service. */
export function sixMonthsOn(now = new Date()): string {
  const d = new Date(now);
  d.setMonth(d.getMonth() + 6);
  return toLocalDateString(d);
}

/**
 * Hand the car back: the payment taken now, whether the old parts went back to the customer, and when
 * the next service is due (for the reminder). Makes the bill and opens it.
 */
export function DeliverSheet({
  jobId,
  total,
  onCancel,
}: {
  jobId: string;
  total: number;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const deliver = useDeliverJob();
  const [mode, setMode] = useState<Mode>('full');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [partsReturned, setPartsReturned] = useState(false);
  const [nextOn, setNextOn] = useState(sixMonthsOn);
  const [nextKm, setNextKm] = useState('');
  const [errors, setErrors] = useState<{
    amount?: string;
    km?: string;
    date?: string;
    form?: string;
  }>({});

  const confirm = () => {
    if (deliver.isPending) return;
    const parsed = deliverySchema.safeParse({
      payment: { mode, amount: mode === 'part' ? amount : undefined, method },
      partsReturned,
      nextServiceOn: nextOn,
      nextServiceKm: nextKm,
    });
    if (!parsed.success) {
      const e: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const [head, sub] = issue.path;
        if (head === 'payment' && sub === 'amount') e.amount = 'workshop.deliver.invalidAmount';
        else if (head === 'nextServiceKm') e.km = 'workshop.deliver.invalidKm';
        else if (head === 'nextServiceOn') e.date = 'billing.invoices.invalidDate';
        else e.form = 'errors.invalidLine';
      }
      return setErrors(e);
    }
    if (mode === 'part' && (parsed.data.payment.amount ?? 0) > total)
      return setErrors({ amount: 'errors.paymentTooLarge' });
    setErrors({});
    // mutateAsync, not mutate's callbacks: once the job is delivered the page refreshes and this sheet
    // unmounts, and TanStack Query drops mutate() callbacks of an unmounted component.
    deliver
      .mutateAsync({ jobId, values: parsed.data })
      .then((invoiceId) => router.replace(`/m/invoices/${invoiceId}`))
      .catch((e: Error) => {
        const key = mapRpcError(e);
        setErrors({ form: key === 'errors.network' ? 'billing.needsConnection' : key });
      });
  };

  return (
    <View style={styles.box}>
      <AppText variant="heading">{t('workshop.deliver.title')}</AppText>
      <AppText testID="deliver-total" variant="heading">
        {t('workshop.deliver.total', { amount: formatMoney(total) })}
      </AppText>
      <AppText variant="small">{t('workshop.deliver.payment')}</AppText>
      <ChipGroup
        testID="deliver-mode"
        options={(['full', 'part', 'none'] as const).map((m) => ({
          value: m,
          label: t(`workshop.deliver.${m}`),
        }))}
        value={mode}
        onChange={setMode}
      />
      {mode === 'part' ? (
        <TextField
          testID="deliver-amount"
          label={t('workshop.deliver.amount')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          error={errors.amount ? t(errors.amount) : undefined}
        />
      ) : null}
      {mode !== 'none' ? (
        <>
          <AppText variant="small">{t('workshop.deliver.method')}</AppText>
          <ChipGroup
            testID="deliver-method"
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`billing.methods.${m}`) }))}
            value={method}
            onChange={setMethod}
          />
        </>
      ) : null}
      <Pressable
        testID="deliver-parts-returned"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: partsReturned }}
        onPress={() => setPartsReturned(!partsReturned)}
        style={styles.check}
      >
        <View style={[styles.tick, partsReturned && styles.ticked]}>
          {partsReturned ? (
            <AppText style={{ color: colors.onPrimary, fontWeight: '700' }}>✓</AppText>
          ) : null}
        </View>
        <AppText style={{ flex: 1 }}>{t('workshop.deliver.partsReturned')}</AppText>
      </Pressable>
      <AppText variant="small">{t('workshop.deliver.nextService')}</AppText>
      <DateField
        testID="deliver-next-on"
        label={t('workshop.deliver.nextServiceOn')}
        value={nextOn}
        onChange={setNextOn}
        minimumDate={new Date()}
      />
      {errors.date ? <AppText variant="error">{t(errors.date)}</AppText> : null}
      <TextField
        testID="deliver-next-km"
        label={t('workshop.deliver.nextServiceKm')}
        value={nextKm}
        onChangeText={setNextKm}
        keyboardType="number-pad"
        error={errors.km ? t(errors.km) : undefined}
      />
      {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="deliver-confirm"
          label={t('workshop.deliver.confirm')}
          loading={deliver.isPending}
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
    borderColor: colors.success,
    backgroundColor: colors.surface,
  },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  tick: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticked: { backgroundColor: colors.primary, borderColor: colors.primary },
});
