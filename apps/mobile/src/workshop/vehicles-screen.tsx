import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { km } from './format';
import { carName, useVehicles, type VehicleFilter } from './use-workshop';

/** The business's vehicles: search by number, make or model; Active / Archived. */
export function VehiclesScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<VehicleFilter>('active');
  const [search, setSearch] = useState('');
  const vehicles = useVehicles(active?.id, search, filter);
  const rows = vehicles.data ?? [];

  return (
    <Screen onRefresh={() => void vehicles.refetch()} refreshing={vehicles.isRefetching}>
      <AppText variant="title">{t('workshop.vehicle.title')}</AppText>
      <Button
        testID="vehicles-add"
        label={t('workshop.vehicle.add')}
        onPress={() => router.push('/m/workshop/vehicles/new')}
      />
      <TextField
        testID="vehicles-search"
        label={t('workshop.vehicle.search')}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <ChipGroup
        testID="vehicles-filter"
        options={[
          { value: 'active', label: t('workshop.vehicle.active') },
          { value: 'archived', label: t('workshop.vehicle.archived') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {vehicles.isError ? (
        <AppText variant="error">{t(mapRpcError(vehicles.error))}</AppText>
      ) : null}
      {vehicles.data && rows.length === 0 ? (
        <AppText variant="muted">
          {t(search.trim() ? 'workshop.vehicle.noMatch' : 'workshop.vehicle.empty')}
        </AppText>
      ) : null}
      {rows.map((v) => (
        <Pressable
          key={v.id}
          testID={`vehicle-row-${v.id}`}
          accessibilityRole="button"
          onPress={() => router.push(`/m/workshop/vehicles/${v.id}`)}
          style={styles.row}
        >
          <AppText variant="heading">{v.reg_no}</AppText>
          {carName(v) ? <AppText>{carName(v)}</AppText> : null}
          <AppText variant="small">
            {[v.customer?.name, v.last_km !== null ? `${km(v.last_km)} km` : null]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
