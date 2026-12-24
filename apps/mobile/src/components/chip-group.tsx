import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '@/theme/tokens';
import { AppText } from './app-text';

interface Option<T extends string> {
  value: T;
  label: string;
}

/** A row of pill buttons for choosing one value. Each chip's testID is `${testID}-${value}`; `disabled` chips can't be chosen. */
export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  testID,
  disabled = [],
}: {
  options: Option<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  testID: string;
  disabled?: readonly T[];
}) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        const off = disabled.includes(o.value);
        return (
          <Pressable
            key={o.value}
            testID={`${testID}-${o.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: off }}
            disabled={off}
            onPress={() => onChange(o.value)}
            style={[styles.chip, selected && styles.selected, off && styles.off]}
          >
            <AppText style={selected ? styles.selectedText : undefined}>{o.label}</AppText>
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
  off: { opacity: 0.4 },
});
