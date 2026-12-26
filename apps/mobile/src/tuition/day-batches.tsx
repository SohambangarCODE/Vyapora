import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { colors } from '@/theme/tokens';
import { Card } from './card';
import { timeRange } from './format';
import type { DayBatch } from './use-tuition';

/** Opens the attendance screen for a batch (the name is shown there and used in parent messages). */
export const openAttendance = (b: { id: string; name: string }) =>
  router.push(`/m/tuition/batches/${b.id}/attendance?name=${encodeURIComponent(b.name)}`);

/** Today's batches with whether attendance is marked, and a button to mark or change it. */
export function DayBatches({ batches, showTeacher = false }: { batches: DayBatch[]; showTeacher?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      {batches.map((b) => (
        <Card key={b.id} testID={`day-batch-${b.id}`} tone={!b.marked && b.students > 0 ? 'danger' : undefined}>
          <AppText variant="heading">
            {timeRange(b)} · {b.name}
          </AppText>
          <AppText variant="small">
            {[showTeacher && b.teacher_name ? t('tuition.batch.teacherLine', { name: b.teacher_name }) : null, t('tuition.batch.enrolledCount', { count: b.students })]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          <AppText variant="small" style={{ color: b.marked ? colors.success : colors.danger }}>
            {b.marked ? t('tuition.attendance.markedAbsent', { count: b.absent }) : t('tuition.attendance.notMarked')}
          </AppText>
          {b.students > 0 ? (
            <Button
              testID={`day-batch-mark-${b.id}`}
              variant={b.marked ? 'secondary' : 'primary'}
              label={t(b.marked ? 'tuition.attendance.change' : 'tuition.attendance.mark')}
              onPress={() => openAttendance(b)}
            />
          ) : null}
        </Card>
      ))}
    </>
  );
}
