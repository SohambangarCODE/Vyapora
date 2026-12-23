import Ionicons from '@expo/vector-icons/Ionicons';
import { buildTabs, type ModuleManifest } from '@vyapora/modules';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing } from '@/theme/tokens';

interface Tab {
  path: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

interface ModuleTabBarProps {
  modules: ModuleManifest[];
  activePath: string;
  onNavigate: (path: string) => void;
}

/** Bottom tabs built from the business's enabled modules: Home, up to 3 modules, then More. */
export function ModuleTabBar({ modules, activePath, onNavigate }: ModuleTabBarProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { visible, overflow } = buildTabs(modules);

  const tabs: Tab[] = [
    { path: '/', label: t('home.homeTab'), icon: 'home-outline' },
    ...visible.map((m) => ({
      path: `/m/${m.key}`,
      label: t(m.titleKey),
      icon: m.icon as keyof typeof Ionicons.glyphMap,
    })),
    ...(overflow.length > 0 ? [{ path: '/more', label: t('home.more'), icon: 'ellipsis-horizontal' as const }] : []),
  ];

  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {tabs.map((tab) => {
        const selected = tab.path === activePath || (tab.path !== '/' && activePath.startsWith(`${tab.path}/`));
        const color = selected ? colors.primary : colors.textMuted;
        return (
          <Pressable
            key={tab.path}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            onPress={() => onNavigate(tab.path)}
            style={styles.tab}
          >
            <Ionicons name={tab.icon} size={22} color={color} />
            <Text numberOfLines={1} style={[styles.label, { color }]}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    paddingTop: spacing.sm,
  },
  tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: 44 },
  label: { fontSize: 12 },
});
