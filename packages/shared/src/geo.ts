export interface LatLng {
  lat: number;
  lng: number;
}

/** Warnings shown before a punch. Names and thresholds match the server's flags (record_punch). */
export type PunchWarning = 'no_shop_location' | 'no_location' | 'outside_geofence' | 'low_accuracy' | 'mock_location';

/** Accuracy (metres) beyond which a position is flagged as unreliable. */
export const LOW_ACCURACY_M = 100;

/** Great-circle distance in metres (haversine, same formula as public.distance_m). */
export function distanceM(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export function punchWarnings(
  shop: { lat: number; lng: number; radiusM: number } | null,
  pos: { lat: number; lng: number; accuracyM: number; mocked: boolean } | null,
): PunchWarning[] {
  const warnings: PunchWarning[] = [];
  if (!shop) warnings.push('no_shop_location');
  if (!pos) warnings.push('no_location');
  else if (shop && distanceM(shop, pos) > shop.radiusM) warnings.push('outside_geofence');
  if (pos && pos.accuracyM > LOW_ACCURACY_M) warnings.push('low_accuracy');
  if (pos?.mocked) warnings.push('mock_location');
  return warnings;
}
