import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';
import { useWorkshopToday } from './use-workshop';

/** Home-screen card for owners and managers: "In workshop N · Ready M · Overdue K", opening the job board. */
export function WorkshopTodayCard() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const enabled = useEnabledModules(active?.id ?? null);
  const show = !!active && active.role !== 'staff' && enabled.some((m) => m.key === 'workshop');
  const today = useWorkshopToday(active?.id, show);
  if (!show || !today.data) return null;
  const d = today.data;
  return (
    <Pressable
      testID="workshop-today-card"
      accessibilityRole="button"
      onPress={() => router.navigate('/m/workshop')}
      style={[styles.card, d.overdue > 0 && { borderColor: colors.danger }]}
    >
      <AppText variant="heading" style={d.overdue > 0 ? { color: colors.danger } : undefined}>
        {t('workshop.todayCard', { inWorkshop: d.inWorkshop, ready: d.ready, overdue: d.overdue })}
      </AppText>
      <AppText variant="small">{t('workshop.todayCardHint')}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
