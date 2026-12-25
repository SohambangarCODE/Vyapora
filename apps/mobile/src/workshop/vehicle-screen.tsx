import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { fullDate, km } from './format';
import { carName, useSetVehicleActive, useVehicle } from './use-workshop';

/** One vehicle: owner, readings, next service, and every job it has had (re-work marked). */
export function VehicleScreen({ vehicleId }: { vehicleId: string }) {
  const { t, i18n } = useTranslation();
  const vehicle = useVehicle(vehicleId);
  const setActive = useSetVehicleActive();
  const [error, setError] = useState<string | null>(null);
  const v = vehicle.data;

  if (vehicle.isError) {
    return (
      <Screen>
        <AppText variant="error">{t(mapRpcError(vehicle.error))}</AppText>
      </Screen>
    );
  }
  if (!v) return <Screen>{null}</Screen>;

  const toggle = (on: boolean) => {
    setError(null);
    setActive.mutate({ vehicleId: v.id, active: on }, { onError: (e) => setError(mapRpcError(e)) });
  };

  return (
    <Screen onRefresh={() => void vehicle.refetch()} refreshing={vehicle.isRefetching}>
      <AppText variant="title">{v.reg_no}</AppText>
      {carName(v) ? <AppText variant="heading">{carName(v)}</AppText> : null}
      {!v.active ? (
        <AppText variant="heading" style={{ color: colors.danger }}>
          {t('workshop.vehicle.archivedBanner')}
        </AppText>
      ) : null}
      <View style={styles.box}>
        <AppText testID="vehicle-owner">
          {[v.customer?.name, v.customer?.phone].filter(Boolean).join(' · ')}
        </AppText>
        {v.last_km !== null ? (
          <AppText variant="small">{t('workshop.vehicle.lastKm', { km: km(v.last_km) })}</AppText>
        ) : null}
        {v.next_service_on || v.next_service_km !== null ? (
          <AppText testID="vehicle-next-service" variant="small">
            {[
              v.next_service_on
                ? t('workshop.vehicle.nextService', {
                    date: fullDate(v.next_service_on, i18n.language),
                  })
                : null,
              v.next_service_km !== null
                ? t('workshop.vehicle.nextServiceKm', { km: km(v.next_service_km) })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        ) : null}
        {v.note ? <AppText variant="small">{v.note}</AppText> : null}
      </View>
      {v.active ? (
        <Button
          testID="vehicle-new-job"
          label={t('workshop.vehicle.newJob')}
          onPress={() => router.push(`/m/workshop/new?vehicleId=${v.id}`)}
        />
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button
          testID="vehicle-edit"
          variant="secondary"
          label={t('workshop.vehicle.edit')}
          onPress={() => router.push(`/m/workshop/vehicles/${v.id}/edit`)}
        />
        {v.active ? (
          <Button
            testID="vehicle-archive"
            variant="secondary"
            label={t('workshop.vehicle.archive')}
            loading={setActive.isPending}
            onPress={() => toggle(false)}
          />
        ) : (
          <Button
            testID="vehicle-restore"
            variant="secondary"
            label={t('workshop.vehicle.restore')}
            loading={setActive.isPending}
            onPress={() => toggle(true)}
          />
        )}
      </View>
      {error ? <AppText variant="error">{t(error)}</AppText> : null}

      <AppText variant="heading">{t('workshop.vehicle.history')}</AppText>
      {v.jobs.length === 0 ? (
        <AppText variant="muted">{t('workshop.vehicle.noJobs')}</AppText>
      ) : null}
      {v.jobs.map((j) => (
        <Pressable
          key={j.id}
          testID={`vehicle-job-${j.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/workshop/jobs/${j.id}`)}
          style={styles.box}
        >
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {j.number}
            </AppText>
            {j.rework_number ? (
              <AppText variant="small" style={{ color: colors.warning, fontWeight: '700' }}>
                {t('workshop.board.rework')}
              </AppText>
            ) : null}
            <AppText variant="small">{t(`workshop.status.${j.status}`)}</AppText>
          </View>
          <AppText variant="small">
            {[fullDate(j.created_at, i18n.language), `${km(j.odometer_km)} km`, j.complaint].join(
              ' · ',
            )}
          </AppText>
          {j.estimate_total > 0 ? (
            <AppText variant="small">{formatMoney(j.estimate_total)}</AppText>
          ) : null}
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
