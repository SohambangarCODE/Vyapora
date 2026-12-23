import { zodResolver } from '@hookform/resolvers/zod';
import {
  ADVANCE_PAID_VIA,
  addMonths,
  advanceSchema,
  instalmentFor,
  monthStart,
  toLocalDateString,
  type AdvanceFormInput,
  type AdvanceFormValues,
} from '@vyapora/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/tokens';
import { takeSlipPhoto } from './slip-photo';
import { useRecordAdvance } from './use-advances';

const SPLITS = ['2', '3', '4', '6'] as const;

/** "Give an advance": amount, date, how it was paid, how it is recovered, and an optional slip photo. */
export function AdvanceFormScreen({ staffId }: { staffId: string }) {
  const { t } = useTranslation();
  const record = useRecordAdvance(staffId);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [slipUri, setSlipUri] = useState<string | null>(null);
  const [slipFailed, setSlipFailed] = useState(false);
  const today = toLocalDateString();
  const thisMonth = monthStart(today);

  const { control, handleSubmit, formState, setValue } = useForm<
    AdvanceFormValues,
    unknown,
    AdvanceFormInput
  >({
    resolver: zodResolver(advanceSchema),
    defaultValues: {
      amount: '',
      givenOn: today,
      paidVia: 'cash',
      note: '',
      recoveryMode: 'full',
      instalmentAmount: '',
      startMonth: thisMonth,
    },
  });
  const [amount, mode] = useWatch({ control, name: ['amount', 'recoveryMode'] });

  const submit = (v: AdvanceFormInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    record.mutate(
      { ...v, slipUri },
      {
        onSuccess: ({ slipSaved }) => (slipSaved ? router.back() : setSlipFailed(true)),
        onError: (e) => setError(mapRpcError(e)),
        onSettled: () => (submitting.current = false),
      },
    );
  };

  if (slipFailed) {
    return (
      <Screen>
        <AppText variant="title">{t('advances.giveTitle')}</AppText>
        <AppText variant="error">{t('advances.slipNotSaved')}</AppText>
        <Button testID="advance-done" label={t('common.done')} onPress={() => router.back()} />
      </Screen>
    );
  }

  const split = (months: string) => {
    const n = Number(amount);
    if (Number.isFinite(n) && n > 0)
      setValue('instalmentAmount', String(instalmentFor(n, Number(months))), {
        shouldValidate: true,
      });
  };

  return (
    <Screen>
      <AppText variant="title">{t('advances.giveTitle')}</AppText>
      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <TextField
            testID="advance-amount"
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
        name="givenOn"
        render={({ field }) => (
          <DateField
            testID="advance-date"
            label={t('advances.date')}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('advances.paidVia')}</AppText>
        <Controller
          control={control}
          name="paidVia"
          render={({ field }) => (
            <ChipGroup
              testID="advance-via"
              options={ADVANCE_PAID_VIA.map((v) => ({
                value: v,
                label: t(`payroll.paidVia.${v}`),
              }))}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </View>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('advances.recovery')}</AppText>
        <Controller
          control={control}
          name="recoveryMode"
          render={({ field }) => (
            <ChipGroup
              testID="advance-mode"
              options={(['full', 'instalment', 'manual'] as const).map((v) => ({
                value: v,
                label: t(`advances.${v}`),
              }))}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </View>
      {mode === 'instalment' ? (
        <View style={{ gap: spacing.sm }}>
          <Controller
            control={control}
            name="instalmentAmount"
            render={({ field }) => (
              <TextField
                testID="advance-instalment"
                label={t('advances.perMonth')}
                value={String(field.value ?? '')}
                onChangeText={field.onChange}
                keyboardType="decimal-pad"
                error={
                  formState.errors.instalmentAmount ? t('errors.instalmentRequired') : undefined
                }
              />
            )}
          />
          <AppText variant="small">{t('advances.splitOver')}</AppText>
          <ChipGroup
            testID="advance-split"
            options={SPLITS.map((n) => ({
              value: n,
              label: t('advances.months', { count: Number(n) }),
            }))}
            value={undefined}
            onChange={split}
          />
        </View>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('advances.startMonth')}</AppText>
        <Controller
          control={control}
          name="startMonth"
          render={({ field }) => (
            <ChipGroup
              testID="advance-start"
              options={[
                { value: thisMonth, label: t('advances.thisMonth') },
                { value: addMonths(thisMonth, 1), label: t('advances.nextMonth') },
              ]}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </View>
      <Controller
        control={control}
        name="note"
        render={({ field }) => (
          <TextField
            testID="advance-note"
            label={t('advances.note')}
            value={(field.value as string | undefined) ?? ''}
            onChangeText={field.onChange}
            maxLength={200}
            multiline
          />
        )}
      />
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('advances.slip')}</AppText>
        {slipUri ? <AppText testID="slip-taken">✓</AppText> : null}
        <Button
          testID="advance-slip"
          variant="secondary"
          label={t(slipUri ? 'advances.retakeSlip' : 'advances.takeSlip')}
          onPress={() => void takeSlipPhoto().then((uri) => uri && setSlipUri(uri))}
        />
      </View>
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="save-advance"
        label={t('advances.save')}
        loading={record.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
    </Screen>
  );
}
