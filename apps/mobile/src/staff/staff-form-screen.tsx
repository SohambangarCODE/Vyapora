import { zodResolver } from '@hookform/resolvers/zod';
import { PAY_TYPES, staffFormSchema, toLocalDateString, type StaffFormInput, type StaffFormValues } from '@vyapora/shared';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, type FieldPath } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/tokens';
import { useCreateStaff, useShifts, useStaff, useUpdateStaff } from './use-staff';

const str = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : String(v));

/** Add a staff member, or edit one when `staffId` is given. Pay fields are owner-only. */
export function StaffFormScreen({ staffId }: { staffId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const isOwner = active?.role === 'owner';
  const shifts = useShifts(active?.id);
  const existing = useStaff(staffId);
  const create = useCreateStaff(active?.id ?? '');
  const update = useUpdateStaff(staffId ?? '');
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const { control, handleSubmit, reset, formState } = useForm<StaffFormValues, unknown, StaffFormInput>({
    resolver: zodResolver(staffFormSchema),
    defaultValues: {
      name: '', phone: '', designation: '', joinDate: toLocalDateString(), shiftId: '',
      payType: 'monthly', baseRate: '', otRate: '', commissionPct: '',
    },
  });

  const loaded = existing.data;
  useEffect(() => {
    if (!loaded) return;
    reset({
      name: loaded.name,
      phone: str(loaded.phone),
      designation: str(loaded.designation),
      joinDate: loaded.join_date,
      shiftId: str(loaded.shift_id),
      payType: loaded.staff_pay?.pay_type ?? 'monthly',
      baseRate: str(loaded.staff_pay?.base_rate),
      otRate: str(loaded.staff_pay?.ot_rate),
      commissionPct: str(loaded.staff_pay?.commission_pct),
    });
  }, [loaded, reset]);

  const submit = (values: StaffFormInput) => {
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    const done = { onSettled: () => (submitting.current = false), onError: (e: Error) => setError(mapRpcError(e)) };
    if (staffId) update.mutate(values, { ...done, onSuccess: () => router.back() });
    else create.mutate(values, { ...done, onSuccess: (id) => router.replace(`/m/staff/${id}`) });
  };

  const field = (name: FieldPath<StaffFormValues>, label: string, testID: string, errorKey: string, numeric = false) => (
    <Controller
      control={control}
      name={name}
      render={({ field: f }) => (
        <TextField
          testID={testID}
          label={label}
          value={str(f.value as string)}
          onChangeText={f.onChange}
          onBlur={f.onBlur}
          keyboardType={numeric ? 'decimal-pad' : 'default'}
          error={formState.errors[name] ? t(errorKey) : undefined}
        />
      )}
    />
  );

  const shiftOptions = (shifts.data ?? []).map((s) => ({ value: s.id, label: `${s.name} ${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)}` }));
  const defaultShift = shifts.data?.find((s) => s.is_default)?.id;

  return (
    <Screen>
      <AppText variant="title">{t(staffId ? 'staff.editTitle' : 'staff.addTitle')}</AppText>
      {field('name', t('staff.name'), 'staff-name', 'staff.nameInvalid')}
      {field('phone', t('staff.phone'), 'staff-phone', 'staff.phoneInvalid')}
      {field('designation', t('staff.designation'), 'staff-designation', 'staff.designationInvalid')}
      {field('joinDate', t('staff.joinDate'), 'staff-join-date', 'staff.dateInvalid')}
      {shiftOptions.length > 1 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="small">{t('staff.shift')}</AppText>
          <Controller
            control={control}
            name="shiftId"
            render={({ field: f }) => (
              <ChipGroup testID="shift" options={shiftOptions} value={(f.value as string) || defaultShift} onChange={f.onChange} />
            )}
          />
        </View>
      ) : null}
      {isOwner ? (
        <View style={{ gap: spacing.lg }}>
          <AppText variant="heading">{t('staff.paySection')}</AppText>
          <Controller
            control={control}
            name="payType"
            render={({ field: f }) => (
              <ChipGroup
                testID="pay-type"
                options={PAY_TYPES.map((p) => ({ value: p, label: t(`staff.payType.${p}`) }))}
                value={f.value as StaffFormInput['payType']}
                onChange={f.onChange}
              />
            )}
          />
          {field('baseRate', t('staff.baseRate'), 'staff-base-rate', 'staff.rateInvalid', true)}
          {field('otRate', t('staff.otRate'), 'staff-ot-rate', 'staff.rateInvalid', true)}
          {field('commissionPct', t('staff.commissionPct'), 'staff-commission', 'staff.commissionInvalid', true)}
        </View>
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="save-staff"
        label={t('common.save')}
        loading={create.isPending || update.isPending}
        onPress={() => void handleSubmit(submit)()}
      />
    </Screen>
  );
}
