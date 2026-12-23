import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { spacing } from '@/theme/tokens';

/** Front camera with one shutter button. Calls `onDenied` when camera permission is refused. */
export function SelfieCamera({
  onCapture,
  onDenied,
}: {
  onCapture: (uri: string) => void;
  onDenied: () => void;
}) {
  const { t } = useTranslation();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={{ gap: spacing.md }}>
        <AppText>{t('clock.cameraNeeded')}</AppText>
        <Button
          testID="allow-camera"
          label={t('clock.allowCamera')}
          onPress={async () => {
            const res = await requestPermission();
            if (!res.granted && !res.canAskAgain) onDenied();
          }}
        />
        <Button variant="link" label={t('clock.withoutPhoto')} onPress={onDenied} />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      <CameraView ref={camera} style={styles.camera} facing="front" />
      <Button
        testID="shutter"
        label={t('clock.capture')}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            const photo = await camera.current?.takePictureAsync({
              quality: 0.7,
              skipProcessing: true,
            });
            if (photo?.uri) onCapture(photo.uri);
          } finally {
            setBusy(false);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  camera: { width: '100%', aspectRatio: 3 / 4, borderRadius: 16, overflow: 'hidden' },
});
