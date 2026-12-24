import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';
import { useLowStockCount } from './use-inventory';

/** Home-screen card for owners and managers: "N items low on stock", opening the low-stock list. Hidden at 0. */
export function LowStockCard() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const count = useLowStockCount(active?.id).data ?? 0;
  if (count === 0) return null;
  return (
    <Pressable
      testID="low-stock-card"
      accessibilityRole="button"
      onPress={() => router.navigate('/m/inventory?filter=low')}
      style={styles.card}
    >
      <AppText variant="heading" style={{ color: colors.danger }}>
        {t('inventory.lowCard', { count })}
      </AppText>
      <AppText variant="small">{t('inventory.lowCardHint')}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
});
