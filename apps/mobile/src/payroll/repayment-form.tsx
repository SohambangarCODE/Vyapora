import { zodResolver } from '@hookform/resolvers/zod';
import {
  repaymentSchema,
  toLocalDateString,
  type RepaymentFormInput,
  type RepaymentFormValues,
} from '@vyapora/shared';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useRecordRepayment } from './use-advances';

/** Cash the worker paid back outside payroll; the server applies it to the oldest advance first. */
export function RepaymentForm({ staffId, onClose }: { staffId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const repay = useRecordRepayment(staffId);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<
    RepaymentFormValues,
    unknown,
    RepaymentFormInput
  >({
    resolver: zodResolver(repaymentSchema),
    defaultValues: { amount: '', onDate: toLocalDateString(), note: '' },
  });

  const submit = (v: RepaymentFormInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    repay.mutate(v, {
      onSuccess: onClose,
      onError: (e) => setError(mapRpcError(e)),
      onSettled: () => (submitting.current = false),
    });
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <AppText variant="heading">{t('advances.repayTitle')}</AppText>
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <TextField
                testID="repayment-amount"
                label={t('advances.amount')}
                value={String(field.value ?? '')}
                onChangeText={field.onChange}
                keyboardType="decimal-pad"
                error={formState.errors.amount ? t('advances.invalidAmount') : undefined}
              />
            )}
          />
          <Controller
            control={control}
            name="onDate"
            render={({ field }) => (
              <DateField
                testID="repayment-date"
                label={t('advances.date')}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="note"
            render={({ field }) => (
              <TextField
                testID="repayment-note"
                label={t('advances.note')}
                value={(field.value as string | undefined) ?? ''}
                onChangeText={field.onChange}
                maxLength={200}
              />
            )}
          />
          {error ? <AppText variant="error">{t(error)}</AppText> : null}
          <Button
            testID="save-repayment"
            label={t('common.save')}
            loading={repay.isPending}
            onPress={() => void handleSubmit(submit)()}
          />
          <Button variant="link" label={t('common.cancel')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
});
