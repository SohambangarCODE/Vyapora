import { VEHICLE_FUELS, vehicleSchema, type VehicleFuel } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { CustomerPicker, type PickedCustomer } from '@/billing/customer-picker';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { spacing } from '@/theme/tokens';
import { useSaveVehicle, useVehicle, type Vehicle } from './use-workshop';

const NO_FUEL = 'none';

type Errors = { regNo?: string; customer?: string; year?: string; form?: string };

/**
 * Add or edit a vehicle: its number (saved without spaces), its owner, make, model, fuel and year.
 * Used on its own screen and inside the new job card.
 */
export function VehicleForm({
  businessId,
  vehicle,
  initialCustomer = null,
  onSaved,
  onCancel,
}: {
  businessId: string;
  vehicle?: Vehicle | null;
  initialCustomer?: PickedCustomer | null;
  onSaved: (id: string) => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const save = useSaveVehicle();
  const [customer, setCustomer] = useState<PickedCustomer | null>(
    vehicle ? { id: vehicle.customer_id, name: vehicle.customer?.name ?? '' } : initialCustomer,
  );
  const [regNo, setRegNo] = useState(vehicle?.reg_no ?? '');
  const [make, setMake] = useState(vehicle?.make ?? '');
  const [model, setModel] = useState(vehicle?.model ?? '');
  const [fuel, setFuel] = useState<string>(vehicle?.fuel ?? NO_FUEL);
  const [year, setYear] = useState(vehicle?.year ? String(vehicle.year) : '');
  const [note, setNote] = useState(vehicle?.note ?? '');
  const [errors, setErrors] = useState<Errors>({});

  const submit = () => {
    if (save.isPending) return;
    const parsed = vehicleSchema.safeParse({
      customerId: customer?.id ?? '',
      regNo,
      make,
      model,
      fuel: fuel === NO_FUEL ? '' : fuel,
      year,
      note,
    });
    if (!parsed.success) {
      const e: Errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'regNo') e.regNo = 'workshop.vehicle.invalidReg';
        else if (issue.path[0] === 'customerId') e.customer = 'workshop.vehicle.needOwner';
        else if (issue.path[0] === 'year') e.year = 'workshop.vehicle.invalidYear';
        else e.form = 'billing.tooLong';
      }
      return setErrors(e);
    }
    setErrors({});
    save.mutate(
      { businessId, vehicleId: vehicle?.id ?? null, values: parsed.data },
      {
        onSuccess: (id) => onSaved(id),
        onError: (err) => {
          const key = mapRpcError(err);
          setErrors(
            key === 'errors.regNoTaken' || key === 'errors.regNoInvalid'
              ? { regNo: key }
              : { form: key },
          );
        },
      },
    );
  };

  return (
    <View style={{ gap: spacing.md }}>
      <TextField
        testID="vehicle-reg"
        label={t('workshop.vehicle.regNo')}
        placeholder={t('workshop.vehicle.regNoHint')}
        value={regNo}
        onChangeText={setRegNo}
        autoCapitalize="characters"
        autoCorrect={false}
        error={errors.regNo ? t(errors.regNo) : undefined}
      />
      <CustomerPicker
        businessId={businessId}
        value={customer}
        onChange={setCustomer}
        allowWalkIn={false}
        label={t('workshop.vehicle.owner')}
        error={errors.customer ? t(errors.customer) : undefined}
      />
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField
            testID="vehicle-make"
            label={t('workshop.vehicle.make')}
            value={make}
            onChangeText={setMake}
          />
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            testID="vehicle-model"
            label={t('workshop.vehicle.model')}
            value={model}
            onChangeText={setModel}
          />
        </View>
      </View>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="small">{t('workshop.vehicle.fuel')}</AppText>
        <ChipGroup
          testID="vehicle-fuel"
          options={[
            { value: NO_FUEL, label: '—' },
            ...VEHICLE_FUELS.map((f: VehicleFuel) => ({
              value: f,
              label: t(`workshop.fuels.${f}`),
            })),
          ]}
          value={fuel}
          onChange={setFuel}
        />
      </View>
      <TextField
        testID="vehicle-year"
        label={t('workshop.vehicle.year')}
        value={year}
        onChangeText={setYear}
        keyboardType="number-pad"
        maxLength={4}
        error={errors.year ? t(errors.year) : undefined}
      />
      <TextField
        testID="vehicle-note"
        label={t('workshop.vehicle.note')}
        value={note}
        onChangeText={setNote}
      />
      {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="vehicle-save"
          label={t('workshop.vehicle.save')}
          loading={save.isPending}
          onPress={submit}
        />
        {onCancel ? <Button variant="link" label={t('common.cancel')} onPress={onCancel} /> : null}
      </View>
    </View>
  );
}

/** The add / edit vehicle screen. */
export function VehicleFormScreen({ vehicleId }: { vehicleId?: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const existing = useVehicle(vehicleId);
  // The form copies the vehicle into its fields once, so it waits for the vehicle when editing.
  const ready = !vehicleId || !!existing.data;

  if (!active) return <Screen>{null}</Screen>;
  return (
    <Screen>
      <AppText variant="title">
        {t(vehicleId ? 'workshop.vehicle.editTitle' : 'workshop.vehicle.newTitle')}
      </AppText>
      {existing.isError ? (
        <AppText variant="error">{t(mapRpcError(existing.error))}</AppText>
      ) : null}
      {ready ? (
        <VehicleForm
          businessId={active.id}
          vehicle={existing.data ?? null}
          onSaved={(id) =>
            vehicleId ? router.back() : router.replace(`/m/workshop/vehicles/${id}`)
          }
        />
      ) : null}
    </Screen>
  );
}
