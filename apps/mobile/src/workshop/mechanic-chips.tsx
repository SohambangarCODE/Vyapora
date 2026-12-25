import { MAX_MECHANICS } from '@vyapora/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { colors, radius, spacing } from '@/theme/tokens';

/** Choose up to five mechanics: each chip toggles; chip testIDs are `${testID}-${staffId}`. */
export function MechanicChips({
  staff,
  value,
  onChange,
  testID,
}: {
  staff: { id: string; name: string }[];
  value: string[];
  onChange: (ids: string[]) => void;
  testID: string;
}) {
  const toggle = (id: string) =>
    onChange(
      value.includes(id)
        ? value.filter((v) => v !== id)
        : value.length < MAX_MECHANICS
          ? [...value, id]
          : value,
    );
  return (
    <View style={styles.row}>
      {staff.map((s) => {
        const selected = value.includes(s.id);
        return (
          <Pressable
            key={s.id}
            testID={`${testID}-${s.id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            onPress={() => toggle(s.id)}
            style={[styles.chip, selected && styles.selected]}
          >
            <AppText style={selected ? styles.selectedText : undefined}>{s.name}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primary },
  selectedText: { color: colors.onPrimary, fontWeight: '600' },
});
