import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '@/theme/tokens';

/** A bordered box; pressable when `onPress` is given. */
export function Card({ children, onPress, testID, tone }: { children: ReactNode; onPress?: () => void; testID?: string; tone?: 'danger' }) {
  const style = [styles.card, tone === 'danger' && { borderColor: colors.danger }];
  return onPress ? (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={style}>
      {children}
    </Pressable>
  ) : (
    <View testID={testID} style={style}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
