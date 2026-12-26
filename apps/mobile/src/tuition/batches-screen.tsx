import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { Card } from './card';
import { scheduleLabel } from './format';
import { useBatches, type ActiveFilter } from './use-tuition';

/** Batches with schedule, teacher, seats taken and fee. */
export function BatchesScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<ActiveFilter>('active');
  const batches = useBatches(active?.id, filter);
  const rows = batches.data ?? [];
  return (
    <Screen onRefresh={() => void batches.refetch()} refreshing={batches.isRefetching}>
      <AppText variant="title">{t('tuition.batch.title')}</AppText>
      <Button testID="batches-add" label={t('tuition.batch.add')} onPress={() => router.push('/m/tuition/batches/new')} />
      <ChipGroup
        testID="batches-filter"
        options={[
          { value: 'active', label: t('tuition.student.active') },
          { value: 'archived', label: t('tuition.student.archived') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {batches.isError ? <AppText variant="error">{t(mapRpcError(batches.error))}</AppText> : null}
      {batches.data && rows.length === 0 ? <AppText variant="muted">{t('tuition.batch.empty')}</AppText> : null}
      {rows.map((b) => (
        <Card key={b.id} testID={`batch-row-${b.id}`} onPress={() => router.push(`/m/tuition/batches/${b.id}`)}>
          <AppText variant="heading">{b.name}</AppText>
          <AppText variant="small">{scheduleLabel(b, t)}</AppText>
          <AppText variant="small">
            {[
              b.teacher_name ? t('tuition.batch.teacherLine', { name: b.teacher_name }) : null,
              b.capacity
                ? t('tuition.batch.seats', { enrolled: b.enrolled, capacity: b.capacity })
                : t('tuition.batch.enrolledCount', { count: b.enrolled }),
              b.monthly_fee !== null ? t('tuition.batch.feeEach', { amount: formatMoney(b.monthly_fee) }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </Card>
      ))}
    </Screen>
  );
}
