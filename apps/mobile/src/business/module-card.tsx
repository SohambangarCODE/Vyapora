import Ionicons from '@expo/vector-icons/Ionicons';
import type { ModuleManifest } from '@vyapora/modules';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';

export function ModuleCard({ module }: { module: ModuleManifest }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.navigate(`/m/${module.key}`)}
      style={styles.card}
    >
      <Ionicons name={module.icon as keyof typeof Ionicons.glyphMap} size={24} color={colors.primary} />
      <AppText style={{ flex: 1 }}>{t(module.titleKey)}</AppText>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
