import * as Location from 'expo-location';

export type PositionResult =
  | { ok: true; lat: number; lng: number; accuracyM: number; mocked: boolean }
  | { ok: false; reason: 'denied' | 'timeout' | 'unavailable' };

const TIMEOUT_MS = 15_000;

/** The worker's current position for a punch. Never throws; gives up after 15 s. */
export async function getPosition(): Promise<PositionResult> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { ok: false, reason: 'denied' };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), TIMEOUT_MS);
    });
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      timeout,
    ]);
    clearTimeout(timer);
    if (pos === 'timeout') return { ok: false, reason: 'timeout' };
    return {
      ok: true,
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: pos.coords.accuracy ?? 9999,
      mocked: pos.mocked === true,
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
