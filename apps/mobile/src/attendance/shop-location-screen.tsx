import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';
import { getPosition } from './get-position';
import { businessDetailsKey, useBusinessDetails } from './use-business-details';

const MIN_RADIUS = 50;
const MAX_RADIUS = 1000;
const STEP = 50;

/** Owner sets where the shop is (from where they stand) and how far away a punch still counts as "at the shop". */
export function ShopLocationScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const queryClient = useQueryClient();
  const details = useBusinessDetails(active?.id);
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null);
  const [radius, setRadius] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const d = details.data;
  const current = picked ?? (d && d.lat !== null && d.lng !== null ? { lat: d.lat, lng: d.lng } : null);
  const r = radius ?? d?.geofenceRadiusM ?? 150;

  const locate = async () => {
    setLocating(true);
    setError(null);
    const pos = await getPosition();
    setLocating(false);
    if (pos.ok) setPicked({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
    else setError(t(pos.reason === 'denied' ? 'clock.locationDenied' : 'clock.locationFailed'));
  };

  const save = async () => {
    if (!active?.id || !current) return;
    setSaving(true);
    const { error: e } = await supabase
      .from('businesses')
      .update({ lat: current.lat, lng: current.lng, geofence_radius_m: r })
      .eq('id', active.id);
    setSaving(false);
    if (e) return setError(t(mapRpcError(e)));
    await queryClient.invalidateQueries({ queryKey: businessDetailsKey(active.id) });
    router.back();
  };

  return (
    <Screen>
      <AppText variant="title">{t('shop.title')}</AppText>
      <AppText variant="muted">{t('shop.hint')}</AppText>
      <AppText>{current ? t('shop.saved', { lat: current.lat.toFixed(5), lng: current.lng.toFixed(5) }) : t('shop.notSet')}</AppText>
      <Button testID="use-current-location" variant="secondary" label={t('shop.useCurrent')} loading={locating} onPress={() => void locate()} />

      <AppText variant="heading">{t('shop.radius')}</AppText>
      <View style={styles.row}>
        <Button testID="radius-minus" variant="secondary" label="−" disabled={r <= MIN_RADIUS} onPress={() => setRadius(Math.max(MIN_RADIUS, r - STEP))} />
        <AppText variant="heading" style={{ flex: 1, textAlign: 'center' }}>{`${r} m`}</AppText>
        <Button testID="radius-plus" variant="secondary" label="+" disabled={r >= MAX_RADIUS} onPress={() => setRadius(Math.min(MAX_RADIUS, r + STEP))} />
      </View>
      <AppText variant="small">{t('shop.radiusHint')}</AppText>

      {error ? <AppText variant="error">{error}</AppText> : null}
      <Button testID="save-location" label={t('common.save')} disabled={!current || active?.role !== 'owner'} loading={saving} onPress={() => void save()} />
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md } });
