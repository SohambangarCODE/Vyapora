import type { ModuleManifest } from '@vyapora/modules';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AppText } from '@/components/app-text';
import { spacing } from '@/theme/tokens';
import { Card } from '@/tuition/card';
import { DayBatches } from '@/tuition/day-batches';
import { useMyBatches } from '@/tuition/use-tuition';
import { useMyJobs } from '@/workshop/use-workshop';

/** A worker's Home below the clock: their own day in their trade (a mechanic's jobs, a teacher's batches). */
export function StaffDashboard({ businessId, modules }: { businessId: string; modules: ModuleManifest[] }) {
  const on = (k: string) => modules.some((m) => m.key === k);
  return (
    <View style={{ gap: spacing.sm }}>
      {on('workshop') ? <MyJobsCard businessId={businessId} /> : null}
      {on('tuition') ? <MyBatchesToday businessId={businessId} /> : null}
    </View>
  );
}

function MyJobsCard({ businessId }: { businessId: string }) {
  const { t } = useTranslation();
  const jobs = useMyJobs(businessId);
  if (!jobs.data) return null;
  return (
    <Card testID="my-jobs-card" onPress={() => router.navigate('/m/workshop')}>
      <AppText variant="heading">
        {jobs.data.length > 0 ? t('dashboard.myJobs', { count: jobs.data.length }) : t('dashboard.myJobsEmpty')}
      </AppText>
      <AppText variant="small">{t('dashboard.myJobsHint')}</AppText>
    </Card>
  );
}

function MyBatchesToday({ businessId }: { businessId: string }) {
  const { t } = useTranslation();
  const mine = useMyBatches(businessId);
  if (!mine.data) return null;
  return (
    <View style={{ gap: spacing.sm }} testID="my-batches-today">
      <AppText variant="heading">{t('tuition.mine.title')}</AppText>
      {mine.data.length === 0 ? <AppText variant="muted">{t('tuition.mine.empty')}</AppText> : null}
      <DayBatches batches={mine.data} />
    </View>
  );
}
