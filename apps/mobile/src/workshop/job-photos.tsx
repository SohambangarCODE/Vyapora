import { MAX_JOB_PHOTOS, type PhotoStage } from '@vyapora/shared';
import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { colors, radius, spacing } from '@/theme/tokens';
import { takeJobPhoto, uploadJobPhoto } from './job-photo-file';
import { useAddJobPhoto, useJobPhotoUrls } from './use-workshop';

/**
 * The car's photos: at check-in (dents and scratches before work starts, so nobody argues later) and
 * of the work. Photos are kept for a while after delivery, then removed to save space.
 */
export function JobPhotos({
  businessId,
  jobId,
  photos,
  canAdd,
}: {
  businessId: string;
  jobId: string;
  photos: { id: string; path: string; stage: PhotoStage }[];
  canAdd: boolean;
}) {
  const { t } = useTranslation();
  const urls = useJobPhotoUrls(photos.map((p) => p.path));
  const add = useAddJobPhoto();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = photos.length >= MAX_JOB_PHOTOS;

  const take = async (stage: PhotoStage) => {
    setError(null);
    const uri = await takeJobPhoto();
    if (!uri) return;
    setBusy(true);
    const path = `${businessId}/${jobId}/${randomUUID()}.jpg`;
    const up = await uploadJobPhoto(path, uri);
    if (up.error) {
      setBusy(false);
      return setError('workshop.job.photoFailed');
    }
    add.mutate(
      { jobId, path, stage },
      {
        onError: (e) => setError(mapRpcError(e)),
        onSettled: () => setBusy(false),
      },
    );
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {t('workshop.job.photos')}
        </AppText>
        <AppText testID="job-photos-count" variant="small">
          {t('workshop.job.photoCount', { count: photos.length })}
        </AppText>
      </View>
      {photos.length > 0 ? (
        <View style={styles.grid}>
          {photos.map((p) =>
            urls.data?.[p.path] ? (
              <Image
                key={p.id}
                testID={`job-photo-${p.id}`}
                source={{ uri: urls.data[p.path] }}
                style={styles.thumb}
                accessibilityLabel={t(
                  p.stage === 'check_in'
                    ? 'workshop.job.takeCheckInPhoto'
                    : 'workshop.job.takeWorkPhoto',
                )}
              />
            ) : (
              <View key={p.id} testID={`job-photo-${p.id}`} style={styles.thumb} />
            ),
          )}
        </View>
      ) : null}
      {canAdd && !full ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Button
            testID="job-photo-add-check_in"
            variant="secondary"
            label={t('workshop.job.takeCheckInPhoto')}
            loading={busy}
            onPress={() => void take('check_in')}
          />
          <Button
            testID="job-photo-add-work"
            variant="secondary"
            label={t('workshop.job.takeWorkPhoto')}
            loading={busy}
            onPress={() => void take('work')}
          />
        </View>
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  thumb: {
    width: 96,
    height: 96,
    borderRadius: radius.md,
    backgroundColor: colors.border,
  },
});
