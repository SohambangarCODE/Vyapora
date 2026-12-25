import { FUEL_LEVELS, jobCardSchema } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useStaffList } from '@/staff/use-staff';
import { colors, radius, spacing } from '@/theme/tokens';
import { fullDate, km } from './format';
import { MechanicChips } from './mechanic-chips';
import { NO_PROMISE, PromisePicker, promisedAt, type PromiseValue } from './promise-picker';
import {
  carName,
  useCreateJob,
  useReworkCandidates,
  useVehicle,
  useVehicles,
  type Vehicle,
} from './use-workshop';
import { VehicleForm } from './vehicle-form-screen';

type Errors = {
  vehicle?: string;
  odometer?: string;
  complaint?: string;
  mechanics?: string;
  form?: string;
};
const NO_REWORK = 'none';

/**
 * Open a job card: the vehicle, then the check-in record written with the customer (odometer, fuel,
 * complaint, existing damage, belongings), mechanics, the promised time, and whether it is re-work.
 */
export function NewJobScreen({ vehicleId }: { vehicleId?: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const create = useCreateJob();
  const staff = useStaffList(active?.id);

  const [picked, setPicked] = useState<Vehicle | null>(null);
  const [savedId, setSavedId] = useState<string | undefined>(vehicleId);
  const loaded = useVehicle(picked ? undefined : savedId);
  const vehicle = picked ?? loaded.data ?? null;
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const found = useVehicles(vehicle || adding ? null : active?.id, search);
  const rework = useReworkCandidates(vehicle?.id);

  const [odometer, setOdometer] = useState('');
  const [fuel, setFuel] = useState('50');
  const [complaint, setComplaint] = useState('');
  const [condition, setCondition] = useState('');
  const [belongings, setBelongings] = useState('');
  const [mechanics, setMechanics] = useState<string[]>([]);
  const [promise, setPromise] = useState<PromiseValue>(NO_PROMISE);
  const [reworkOf, setReworkOf] = useState(NO_REWORK);
  const [errors, setErrors] = useState<Errors>({});

  if (!active) return <Screen>{null}</Screen>;
  const activeStaff = (staff.data ?? []).filter((s) => s.active);

  const changeVehicle = () => {
    setPicked(null);
    setSavedId(undefined);
    setReworkOf(NO_REWORK);
  };

  const submit = () => {
    if (create.isPending) return;
    const parsed = jobCardSchema.safeParse({
      vehicleId: vehicle?.id ?? '',
      odometerKm: odometer.trim() === '' ? undefined : odometer,
      fuelLevel: fuel,
      complaint,
      conditionNote: condition,
      belongings,
      promisedAt: promisedAt(promise) ?? '',
      mechanicIds: mechanics,
      reworkOf: reworkOf === NO_REWORK ? '' : reworkOf,
    });
    if (!parsed.success) {
      const e: Errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'vehicleId') e.vehicle = 'workshop.newJob.needVehicle';
        else if (field === 'odometerKm') e.odometer = 'workshop.newJob.invalidKm';
        else if (field === 'complaint')
          e.complaint = complaint.trim() ? 'billing.tooLong' : 'workshop.newJob.needComplaint';
        else if (field === 'mechanicIds') e.mechanics = 'workshop.newJob.tooManyMechanics';
        else e.form = 'billing.tooLong';
      }
      return setErrors(e);
    }
    setErrors({});
    create.mutate(
      { businessId: active.id, values: parsed.data, pricesIncludeGst: true },
      {
        onSuccess: (id) => router.replace(`/m/workshop/jobs/${id}`),
        onError: (err) => {
          const key = mapRpcError(err);
          if (key === 'errors.invalidKm') setErrors({ odometer: key });
          else if (key === 'errors.complaintRequired') setErrors({ complaint: key });
          else setErrors({ form: key === 'errors.network' ? 'billing.needsConnection' : key });
        },
      },
    );
  };

  return (
    <Screen>
      <AppText variant="title">{t('workshop.newJob.title')}</AppText>

      <AppText variant="heading">{t('workshop.newJob.vehicle')}</AppText>
      {vehicle ? (
        <View testID="newjob-vehicle" style={styles.box}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {vehicle.reg_no}
            </AppText>
            <Button variant="link" label={t('workshop.newJob.change')} onPress={changeVehicle} />
          </View>
          {carName(vehicle) ? <AppText>{carName(vehicle)}</AppText> : null}
          <AppText variant="small">
            {[vehicle.customer?.name, vehicle.customer?.phone].filter(Boolean).join(' · ')}
          </AppText>
        </View>
      ) : adding ? (
        <View style={styles.box}>
          <AppText variant="heading">{t('workshop.newJob.addVehicle')}</AppText>
          <VehicleForm
            businessId={active.id}
            onSaved={(id) => {
              setAdding(false);
              setSavedId(id);
            }}
            onCancel={() => setAdding(false)}
          />
        </View>
      ) : (
        <View style={styles.box}>
          <TextField
            testID="newjob-vehicle-search"
            label={t('workshop.newJob.searchVehicle')}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          {found.data && found.data.length === 0 ? (
            <AppText variant="muted">{t('workshop.newJob.noVehicles')}</AppText>
          ) : null}
          {(found.data ?? []).slice(0, 8).map((v) => (
            <Pressable
              key={v.id}
              testID={`newjob-pick-${v.id}`}
              accessibilityRole="button"
              onPress={() => setPicked(v)}
              style={styles.pick}
            >
              <AppText>{[v.reg_no, carName(v)].filter(Boolean).join(' · ')}</AppText>
              {v.customer ? <AppText variant="small">{v.customer.name}</AppText> : null}
            </Pressable>
          ))}
          <Button
            testID="newjob-add-vehicle"
            variant="secondary"
            label={t('workshop.newJob.addVehicle')}
            onPress={() => setAdding(true)}
          />
          {errors.vehicle ? <AppText variant="error">{t(errors.vehicle)}</AppText> : null}
        </View>
      )}

      {vehicle ? (
        <>
          <AppText variant="heading">{t('workshop.newJob.checkIn')}</AppText>
          <AppText variant="small">{t('workshop.newJob.checkInHint')}</AppText>
          <TextField
            testID="newjob-odometer"
            label={t('workshop.newJob.odometer')}
            value={odometer}
            onChangeText={setOdometer}
            keyboardType="number-pad"
            error={errors.odometer ? t(errors.odometer) : undefined}
          />
          {vehicle.last_km !== null ? (
            <AppText variant="small">
              {t('workshop.newJob.lastKm', { km: km(vehicle.last_km) })}
            </AppText>
          ) : null}
          <View style={{ gap: spacing.xs }}>
            <AppText variant="small">{t('workshop.newJob.fuelLevel')}</AppText>
            <ChipGroup
              testID="newjob-fuel"
              options={FUEL_LEVELS.map((f) => ({
                value: String(f),
                label: t(`workshop.fuelLevels.${f}`),
              }))}
              value={fuel}
              onChange={setFuel}
            />
          </View>
          <TextField
            testID="newjob-complaint"
            label={t('workshop.newJob.complaint')}
            value={complaint}
            onChangeText={setComplaint}
            multiline
            error={errors.complaint ? t(errors.complaint) : undefined}
          />
          <TextField
            testID="newjob-condition"
            label={t('workshop.newJob.condition')}
            value={condition}
            onChangeText={setCondition}
            multiline
          />
          <TextField
            testID="newjob-belongings"
            label={t('workshop.newJob.belongings')}
            value={belongings}
            onChangeText={setBelongings}
          />
          <AppText variant="small">{t('workshop.newJob.photosLater')}</AppText>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="small">{t('workshop.newJob.mechanics')}</AppText>
            {staff.data && activeStaff.length === 0 ? (
              <AppText variant="muted">{t('workshop.newJob.noStaff')}</AppText>
            ) : null}
            <MechanicChips
              staff={activeStaff}
              value={mechanics}
              onChange={setMechanics}
              testID="newjob-mech"
            />
            {errors.mechanics ? <AppText variant="error">{t(errors.mechanics)}</AppText> : null}
          </View>

          <PromisePicker value={promise} onChange={setPromise} testID="newjob" />

          {rework.data && rework.data.length > 0 ? (
            <View style={{ gap: spacing.xs }}>
              <AppText variant="small">{t('workshop.newJob.rework')}</AppText>
              <ChipGroup
                testID="newjob-rework"
                options={[
                  { value: NO_REWORK, label: t('workshop.newJob.reworkNone') },
                  ...rework.data.map((r) => ({
                    value: r.id,
                    label: `${r.number} · ${fullDate(r.delivered_at, i18n.language)}`,
                  })),
                ]}
                value={reworkOf}
                onChange={setReworkOf}
              />
            </View>
          ) : null}

          {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
          <Button
            testID="newjob-create"
            label={t('workshop.newJob.create')}
            loading={create.isPending}
            onPress={submit}
          />
        </>
      ) : null}
    </Screen>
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
