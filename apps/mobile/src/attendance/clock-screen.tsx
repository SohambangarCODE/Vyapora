import { distanceM, punchWarnings, type PunchWarning } from '@vyapora/shared';
import { randomUUID } from 'expo-crypto';
import * as Network from 'expo-network';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/session-provider';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatClock } from './format';
import { getPosition, type PositionResult } from './get-position';
import { usePunchQueue } from './punch-queue';
import { saveSelfie } from './save-selfie';
import { SelfieCamera } from './selfie-camera';
import { useBusinessDetails } from './use-business-details';
import { usePunchSync } from './use-punch-sync';

type Step =
  'locating' | 'location-problem' | 'review' | 'camera' | 'camera-denied' | 'saving' | 'done';
type Fix = Extract<PositionResult, { ok: true }>;

/**
 * Clock in/out: position → warnings → selfie → queued punch. Nothing here blocks the punch: without
 * location or a photo the worker can still clock in, and the owner sees the flag.
 */
export function ClockScreen({ kind }: { kind: 'in' | 'out' }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const userId = useSession().session?.user.id;
  const details = useBusinessDetails(active?.id);
  const { syncNow } = usePunchSync(active?.id);
  const [step, setStep] = useState<Step>('locating');
  const [problem, setProblem] = useState<'denied' | 'timeout' | 'unavailable' | null>(null);
  const [fix, setFix] = useState<Fix | null>(null);
  const [doneAt, setDoneAt] = useState<Date | null>(null);

  // Locate when the screen opens; "Try again" runs it again.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void getPosition().then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setFix(res);
        setStep('review');
      } else {
        setProblem(res.reason);
        setStep('location-problem');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const d = details.data;
  const shop =
    d && d.lat !== null && d.lng !== null
      ? { lat: d.lat, lng: d.lng, radiusM: d.geofenceRadiusM }
      : null;
  const warnings: PunchWarning[] = details.isLoading ? [] : punchWarnings(shop, fix);
  const distance = shop && fix ? Math.round(distanceM(shop, fix)) : 0;

  const punch = async (photoUri: string | null) => {
    if (!active?.id || !active.staffId || !userId) return;
    setStep('saving');
    const clientUuid = randomUUID();
    const now = new Date();
    let selfieUri: string | null = null;
    if (photoUri) {
      try {
        selfieUri = await saveSelfie(photoUri, clientUuid);
      } catch {
        selfieUri = null; // A photo problem never blocks the punch.
      }
    }
    let offline = true;
    try {
      const net = await Network.getNetworkStateAsync();
      offline = !(net.isConnected && net.isInternetReachable !== false);
    } catch {
      offline = true;
    }
    usePunchQueue.getState().add({
      clientUuid,
      userId,
      businessId: active.id,
      staffId: active.staffId,
      kind,
      deviceTime: now.toISOString(),
      lat: fix?.lat ?? null,
      lng: fix?.lng ?? null,
      accuracyM: fix ? Math.round(fix.accuracyM) : null,
      mocked: fix?.mocked ?? false,
      offline,
      selfieUri,
      selfieUploaded: false,
      status: 'pending',
      attempts: 0,
      lastError: null,
    });
    setDoneAt(now);
    setStep('done');
    void syncNow();
  };

  const title = t(kind === 'in' ? 'clock.clockIn' : 'clock.clockOut');

  return (
    <Screen>
      <AppText variant="title">{title}</AppText>

      {step === 'locating' ? <AppText variant="muted">{t('clock.locating')}</AppText> : null}

      {step === 'location-problem' ? (
        <View style={styles.card}>
          <AppText>
            {t(problem === 'denied' ? 'clock.locationDenied' : 'clock.locationFailed')}
          </AppText>
          {problem === 'denied' ? (
            <Button
              testID="open-settings"
              variant="secondary"
              label={t('clock.openSettings')}
              onPress={() => void Linking.openSettings()}
            />
          ) : (
            <Button
              variant="secondary"
              label={t('clock.tryAgain')}
              onPress={() => {
                setStep('locating');
                setAttempt((n) => n + 1);
              }}
            />
          )}
          <Button
            testID="continue-without-location"
            variant="link"
            label={t('clock.withoutLocation')}
            onPress={() => setStep('review')}
          />
        </View>
      ) : null}

      {step === 'review' ? (
        <>
          {warnings.map((w) => (
            <View key={w} style={[styles.card, styles.warning]}>
              <AppText>{t(`clock.warning.${w}`, { distance })}</AppText>
            </View>
          ))}
          {warnings.length === 0 && fix ? (
            <AppText variant="muted">{t('clock.atShop')}</AppText>
          ) : null}
          <Button
            testID="take-selfie"
            label={t('clock.takeSelfie')}
            onPress={() => setStep('camera')}
          />
          <Button variant="link" label={t('clock.withoutPhoto')} onPress={() => void punch(null)} />
        </>
      ) : null}

      {step === 'camera' ? (
        <SelfieCamera
          onCapture={(uri) => void punch(uri)}
          onDenied={() => setStep('camera-denied')}
        />
      ) : null}

      {step === 'camera-denied' ? (
        <View style={styles.card}>
          <AppText>{t('clock.cameraDenied')}</AppText>
          <Button
            variant="secondary"
            label={t('clock.openSettings')}
            onPress={() => void Linking.openSettings()}
          />
          <Button
            testID="clock-without-photo"
            label={t('clock.withoutPhoto')}
            onPress={() => void punch(null)}
          />
        </View>
      ) : null}

      {step === 'saving' ? <AppText variant="muted">{t('clock.saving')}</AppText> : null}

      {step === 'done' && doneAt ? (
        <View testID="punch-done" style={styles.card}>
          <AppText variant="heading">
            {t(kind === 'in' ? 'clock.doneIn' : 'clock.doneOut', { time: formatClock(doneAt) })}
          </AppText>
          <AppText variant="small">{t('clock.doneHint')}</AppText>
          <Button label={t('common.done')} onPress={() => router.back()} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  warning: { borderColor: colors.warning },
});
