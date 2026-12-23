import { zodResolver } from '@hookform/resolvers/zod';
import { formatMoney } from '@vyapora/payroll';
import {
  ADJUSTMENT_KINDS,
  adjustmentSchema,
  type AdjustmentFormInput,
  type AdjustmentFormValues,
} from '@vyapora/shared';
import { useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useAddAdjustment, useAdjustments, useDeleteAdjustment } from './use-payroll';

/** Bonuses, commission, fines and deductions for one month; every change works the draft out again. */
export function AdjustmentsSheet({
  businessId,
  month,
  people,
  editedNames = [],
  onClose,
}: {
  businessId: string;
  month: string;
  people: { staffId: string; name: string }[];
  /** People whose draft lines were changed by hand: recalculating replaces those changes. */
  editedNames?: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const adjustments = useAdjustments(businessId, month);
  const add = useAddAdjustment(businessId, month);
  const remove = useDeleteAdjustment(businessId, month);
  const submitting = useRef(false);
  const [staffId, setStaffId] = useState<string | undefined>(
    people.length === 1 ? people[0]!.staffId : undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState, reset } = useForm<
    AdjustmentFormValues,
    unknown,
    AdjustmentFormInput
  >({
    resolver: zodResolver(adjustmentSchema),
    defaultValues: { kind: 'bonus', amount: '', note: '' },
  });
  const nameOf = new Map(people.map((p) => [p.staffId, p.name]));

  /** Every change recalculates the draft, so ask first when that would replace hand edits. */
  const confirmRecalc = (go: () => void, cancel?: () => void) =>
    editedNames.length === 0
      ? go()
      : Alert.alert(
          t('payroll.recalculateTitle'),
          t('payroll.recalculateBody', { names: editedNames.join(', ') }),
          [
            { text: t('common.cancel'), style: 'cancel', onPress: cancel },
            { text: t('payroll.recalculate'), style: 'destructive', onPress: go },
          ],
        );

  const submit = (v: AdjustmentFormInput) => {
    if (!staffId || submitting.current) return;
    submitting.current = true;
    setError(null);
    confirmRecalc(
      () =>
        add.mutate(
          { ...v, staffId },
          {
            onSuccess: () => reset({ kind: v.kind, amount: '', note: '' }),
            onError: (e) => setError(mapRpcError(e)),
            onSettled: () => (submitting.current = false),
          },
        ),
      () => (submitting.current = false),
    );
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.sheet}>
          <AppText variant="heading">{t('adjustments.title')}</AppText>
          {(adjustments.data ?? []).length === 0 ? (
            <AppText variant="muted">{t('adjustments.none')}</AppText>
          ) : null}
          {(adjustments.data ?? []).map((a) => (
            <View key={a.id} testID={`adjustment-${a.id}`} style={styles.item}>
              <AppText style={{ flex: 1 }}>
                {nameOf.get(a.staff_id) ?? ''} · {t(`adjustments.kinds.${a.kind}`)} ·{' '}
                {formatMoney(a.amount)}
                {a.note ? ` · ${a.note}` : ''}
              </AppText>
              <Button
                testID={`remove-adjustment-${a.id}`}
                variant="link"
                label={t('adjustments.remove')}
                onPress={() =>
                  confirmRecalc(() =>
                    remove.mutate(a.id, { onError: (e) => setError(mapRpcError(e)) }),
                  )
                }
              />
            </View>
          ))}
          <ChipGroup
            testID="adjustment-staff"
            options={people.map((p) => ({ value: p.staffId, label: p.name }))}
            value={staffId}
            onChange={setStaffId}
          />
          <Controller
            control={control}
            name="kind"
            render={({ field }) => (
              <ChipGroup
                testID="adjustment-kind"
                options={ADJUSTMENT_KINDS.map((k) => ({
                  value: k,
                  label: t(`adjustments.kinds.${k}`),
                }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <TextField
                testID="adjustment-amount"
                label={t('adjustments.amount')}
                value={String(field.value ?? '')}
                onChangeText={field.onChange}
                keyboardType="decimal-pad"
                error={formState.errors.amount ? t('advances.invalidAmount') : undefined}
              />
            )}
          />
          <Controller
            control={control}
            name="note"
            render={({ field }) => (
              <TextField
                testID="adjustment-note"
                label={t('adjustments.note')}
                value={(field.value as string | undefined) ?? ''}
                onChangeText={field.onChange}
                maxLength={200}
              />
            )}
          />
          {error ? <AppText variant="error">{t(error)}</AppText> : null}
          <Button
            testID="save-adjustment"
            label={t('adjustments.add')}
            disabled={!staffId}
            loading={add.isPending || remove.isPending}
            onPress={() => void handleSubmit(submit)()}
          />
          <Button variant="link" label={t('common.done')} onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.background,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
});
