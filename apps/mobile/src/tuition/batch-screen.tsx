import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors } from '@/theme/tokens';
import { fullDate } from '@/workshop/format';
import { Card } from './card';
import { openAttendance } from './day-batches';
import { scheduleLabel } from './format';
import { useBatch, useSetBatchActive } from './use-tuition';

/** One batch: schedule, teacher, the students in it, and Mark attendance. */
export function BatchScreen({ batchId }: { batchId: string }) {
  const { t, i18n } = useTranslation();
  const batch = useBatch(batchId);
  const setActive = useSetBatchActive();
  const [error, setError] = useState<string | null>(null);
  if (!batch.data) {
    return (
      <Screen>
        {batch.isError ? <AppText variant="error">{t(mapRpcError(batch.error))}</AppText> : <AppText variant="muted">{t('common.loading')}</AppText>}
      </Screen>
    );
  }
  const b = batch.data;
  return (
    <Screen onRefresh={() => void batch.refetch()} refreshing={batch.isRefetching}>
      <AppText variant="title">{b.name}</AppText>
      {!b.active ? <AppText style={{ color: colors.danger }}>{t('tuition.student.archivedBadge')}</AppText> : null}
      <Card>
        {b.subject ? <AppText>{b.subject}</AppText> : null}
        <AppText variant="small">{scheduleLabel(b, t)}</AppText>
        <AppText variant="small">{b.teacher_name ? t('tuition.batch.teacherLine', { name: b.teacher_name }) : t('tuition.batch.noTeacher')}</AppText>
        <AppText variant="small">
          {[
            b.capacity ? t('tuition.batch.seats', { enrolled: b.enrolled, capacity: b.capacity }) : t('tuition.batch.enrolledCount', { count: b.enrolled }),
            b.monthly_fee !== null ? t('tuition.batch.feeEach', { amount: formatMoney(b.monthly_fee) }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      </Card>
      {b.active ? (
        <Button testID="batch-mark" label={t('tuition.attendance.mark')} onPress={() => openAttendance(b)} />
      ) : null}
      <Button testID="batch-edit" variant="secondary" label={t('tuition.batch.edit')} onPress={() => router.push(`/m/tuition/batches/${b.id}/edit`)} />
      <AppText variant="heading">{t('tuition.batch.students')}</AppText>
      {b.students.length === 0 ? <AppText variant="muted">{t('tuition.batch.noStudents')}</AppText> : null}
      {b.students.map((s) => (
        <Card key={s.enrollment_id} testID={`batch-student-${s.student_id}`} onPress={() => router.push(`/m/tuition/students/${s.student_id}`)}>
          <AppText>{s.name}</AppText>
          <AppText variant="small">
            {[s.class_label, t('tuition.student.since', { date: fullDate(s.starts_on, i18n.language) })].filter(Boolean).join(' · ')}
          </AppText>
        </Card>
      ))}
      <AppText variant="small">{t('tuition.batch.addHint')}</AppText>
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button
        testID="batch-archive"
        variant="link"
        label={t(b.active ? 'tuition.batch.archive' : 'tuition.batch.restore')}
        loading={setActive.isPending}
        onPress={() => setActive.mutate({ batchId: b.id, active: !b.active }, { onError: (e) => setError(mapRpcError(e)) })}
      />
    </Screen>
  );
}
