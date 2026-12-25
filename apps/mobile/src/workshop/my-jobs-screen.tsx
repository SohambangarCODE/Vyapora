import { formatQty } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { dateTime, km } from './format';
import { STATUS_COLOR } from './job-board-screen';
import { JobPhotos } from './job-photos';
import { carName, useMyJobs, useSetJobStatus, type MyJob } from './use-workshop';

const NEXT: Record<
  string,
  { status: 'in_progress' | 'ready'; key: string; id: string } | undefined
> = {
  open: { status: 'in_progress', key: 'workshop.mine.start', id: 'start' },
  in_progress: { status: 'ready', key: 'workshop.mine.ready', id: 'ready' },
  ready: { status: 'in_progress', key: 'workshop.mine.backToWork', id: 'back' },
};

/**
 * A mechanic's own open jobs: the car, what the customer complained of, the work agreed so far, and
 * one tap to say work started or the car is ready. No prices and no customer phone numbers.
 */
export function MyJobsScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const jobs = useMyJobs(active?.id);
  const setStatus = useSetJobStatus();
  const [error, setError] = useState<string | null>(null);
  const rows = jobs.data ?? [];

  const move = (j: MyJob) => {
    const next = NEXT[j.status];
    if (!next || setStatus.isPending) return;
    setError(null);
    setStatus.mutate(
      { jobId: j.id, status: next.status },
      { onError: (e) => setError(mapRpcError(e)) },
    );
  };

  return (
    <Screen onRefresh={() => void jobs.refetch()} refreshing={jobs.isRefetching}>
      <AppText variant="title">{t('workshop.mine.title')}</AppText>
      {jobs.isError ? <AppText variant="error">{t(mapRpcError(jobs.error))}</AppText> : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {jobs.data && rows.length === 0 ? (
        <AppText variant="muted">{t('workshop.mine.empty')}</AppText>
      ) : null}
      {rows.map((j) => {
        const next = NEXT[j.status];
        return (
          <View key={j.id} testID={`mine-${j.id}`} style={styles.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {j.number}
              </AppText>
              <AppText variant="small" style={{ color: STATUS_COLOR[j.status], fontWeight: '700' }}>
                {t(`workshop.status.${j.status}`)}
              </AppText>
            </View>
            <AppText variant="heading">
              {[j.reg_no, carName(j)].filter(Boolean).join(' · ')}
            </AppText>
            <AppText variant="small">
              {[
                t('workshop.job.odometer', { km: km(j.odometer_km) }),
                t('workshop.job.fuel', { level: t(`workshop.fuelLevels.${j.fuel_level}`) }),
                j.promised_at
                  ? t('workshop.job.promised', { when: dateTime(j.promised_at, i18n.language) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            <AppText variant="small">{t('workshop.job.complaint')}</AppText>
            <AppText>{j.complaint}</AppText>
            {j.condition_note ? (
              <AppText variant="small">{`${t('workshop.job.condition')}: ${j.condition_note}`}</AppText>
            ) : null}
            {j.belongings ? (
              <AppText variant="small">{`${t('workshop.job.belongings')}: ${j.belongings}`}</AppText>
            ) : null}
            {j.note ? <AppText variant="small">{j.note}</AppText> : null}
            <AppText variant="small" style={{ fontWeight: '700' }}>
              {t('workshop.mine.work')}
            </AppText>
            {j.lines.length === 0 ? (
              <AppText variant="muted">{t('workshop.mine.noWork')}</AppText>
            ) : null}
            {j.lines.map((l, i) => (
              <AppText key={i}>
                {[
                  l.description,
                  `${formatQty(Number(l.qty))}${l.unit ? ` ${t(`inventory.units.${l.unit}`)}` : ''}`,
                ].join(' · ')}
              </AppText>
            ))}
            {next ? (
              <Button
                testID={`mine-${next.id}-${j.id}`}
                variant={next.id === 'back' ? 'secondary' : 'primary'}
                label={t(next.key)}
                onPress={() => move(j)}
              />
            ) : null}
            {active ? (
              <JobPhotos businessId={active.id} jobId={j.id} photos={j.photos} canAdd />
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
