import Ionicons from '@expo/vector-icons/Ionicons';
import { BUSINESS_TYPES, type BusinessType } from '@vyapora/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';

const ICONS: Record<BusinessType, keyof typeof Ionicons.glyphMap> = {
  workshop: 'car-sport-outline',
  tuition: 'school-outline',
  salon: 'cut-outline',
  generic: 'storefront-outline',
};

export function BusinessTypeCards({ value, onChange }: { value?: BusinessType; onChange: (t: BusinessType) => void }) {
  const { t } = useTranslation();
  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {BUSINESS_TYPES.map((type) => {
        const selected = value === type;
        return (
          <Pressable
            key={type}
            testID={`type-${type}`}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(type)}
            style={[styles.card, selected && styles.cardSelected]}
          >
            <Ionicons name={ICONS[type]} size={28} color={selected ? colors.primary : colors.textMuted} />
            <View style={styles.text}>
              <AppText variant="heading">{t(`businessTypes.${type}.label`)}</AppText>
              <AppText variant="small">{t(`businessTypes.${type}.description`)}</AppText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardSelected: { borderColor: colors.primary, borderWidth: 2 },
  text: { flex: 1, gap: 2 },
});
