import Ionicons from '@expo/vector-icons/Ionicons';
import { buildTabs } from '@vyapora/modules';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { ModuleCard } from '@/business/module-card';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { AppText } from '@/components/app-text';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';

export default function More() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const enabled = useEnabledModules(active?.id ?? null);
  const { overflow } = buildTabs(enabled);
  const billing = active?.role === 'owner' && enabled.some((m) => m.key === 'invoices');
  return (
    <Screen>
      <AppText variant="title">{t('home.more')}</AppText>
      <View style={{ gap: spacing.sm }}>
        {overflow.map((m) => (
          <ModuleCard key={m.key} module={m} />
        ))}
        {billing ? (
          <Pressable
            testID="more-billing-settings"
            accessibilityRole="button"
            onPress={() => router.navigate('/billing-settings')}
            style={styles.card}
          >
            <Ionicons name="settings-outline" size={24} color={colors.primary} />
            <AppText style={{ flex: 1 }}>{t('billing.settings.title')}</AppText>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
    </Screen>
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
