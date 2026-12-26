import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { colors } from '@/theme/tokens';
import { Card } from './card';
import { useTuitionToday } from './use-tuition';

/** Home card for tuition owners: batches today and how many aren't marked; fees due and collected this month. */
export function TuitionTodayCard({ businessId }: { businessId: string }) {
  const { t } = useTranslation();
  const today = useTuitionToday(businessId);
  const d = today.data;
  if (!d) return null;
  return (
    <>
      <Card testID="tuition-today-card" onPress={() => router.navigate('/m/tuition')} tone={d.unmarked > 0 ? 'danger' : undefined}>
        <AppText variant="heading" style={d.unmarked > 0 ? { color: colors.danger } : undefined}>
          {d.holiday ? t('tuition.hub.holiday', { name: d.holiday }) : t('tuition.todayCard', { batches: d.batches.length, unmarked: d.unmarked })}
        </AppText>
        <AppText variant="small">{t('tuition.todayCardHint', { students: d.students })}</AppText>
      </Card>
      <Card testID="tuition-fees-card" onPress={() => router.push('/m/tuition/dues')} tone={Number(d.due_total) > 0 ? 'danger' : undefined}>
        <AppText variant="heading">
          {t('tuition.feesCard', { due: formatMoney(Number(d.due_total)), count: d.due_students })}
        </AppText>
        <AppText variant="small">{t('tuition.feesCardHint', { collected: formatMoney(Number(d.collected_month)) })}</AppText>
      </Card>
    </>
  );
}
