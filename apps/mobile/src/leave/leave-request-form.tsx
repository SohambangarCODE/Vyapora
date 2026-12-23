import { zodResolver } from '@hookform/resolvers/zod';
import { leaveRequestSchema, toLocalDateString, type LeaveRequestInput, type LeaveRequestValues } from '@vyapora/shared';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/tokens';
import { useLeaveDays, useLeaveTypes, useRequestLeave } from './use-leave';

/** "Apply for leave": type, dates, optional reason, with the working-day count shown before sending. */
export function LeaveRequestForm() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const types = useLeaveTypes(active?.id);
  const request = useRequestLeave(active?.id ?? '');
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const today = toLocalDateString();

  const { control, handleSubmit, formState } = useForm<LeaveRequestValues, unknown, LeaveRequestInput>({
    resolver: zodResolver(leaveRequestSchema),
    defaultValues: { leaveTypeId: '', from: today, to: today, reason: '' },
  });
  const [from, to] = useWatch({ control, name: ['from', 'to'] });
  const days = useLeaveDays(active?.staffId, from, to);

  const submit = (v: LeaveRequestInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    request.mutate(v, {
      onSuccess: () => router.back(),
      onError: (e) => setError(mapRpcError(e)),
      onSettled: () => (submitting.current = false),
    });
  };

  return (
    <Screen>
      <AppText variant="title">{t('leave.applyTitle')}</AppText>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="small">{t('leave.type')}</AppText>
        <Controller
          control={control}
          name="leaveTypeId"
          render={({ field }) => (
            <ChipGroup
              testID="leave-type"
              options={(types.data ?? []).map((ty) => ({ value: ty.id, label: ty.paid ? ty.name : `${ty.name} (${t('leave.unpaid')})` }))}
              value={field.value || undefined}
              onChange={field.onChange}
            />
          )}
        />
        {formState.errors.leaveTypeId ? <AppText variant="error">{t('leave.pickType')}</AppText> : null}
      </View>
      <Controller
        control={control}
        name="from"
        render={({ field }) => <DateField testID="leave-from" label={t('leave.from')} value={field.value} onChange={field.onChange} />}
      />
      <Controller
        control={control}
        name="to"
        render={({ field }) => <DateField testID="leave-to" label={t('leave.to')} value={field.value} onChange={field.onChange} />}
      />
      {formState.errors.to || formState.errors.from ? <AppText variant="error">{t('errors.leaveInvalidRange')}</AppText> : null}
      {typeof days.data === 'number' ? <AppText variant="muted">{t('leave.dayCount', { count: days.data })}</AppText> : null}
      <Controller
        control={control}
        name="reason"
        render={({ field }) => (
          <TextField
            testID="leave-reason"
            label={t('leave.reason')}
            value={(field.value as string | undefined) ?? ''}
            onChangeText={field.onChange}
            maxLength={200}
            multiline
          />
        )}
      />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button testID="submit-leave" label={t('leave.send')} loading={request.isPending} onPress={() => void handleSubmit(submit)()} />
    </Screen>
  );
}
