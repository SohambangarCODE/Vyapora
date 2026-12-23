import { StyleSheet, Text, type TextProps } from 'react-native';
import { colors, font } from '@/theme/tokens';

type Variant = 'body' | 'title' | 'heading' | 'muted' | 'error' | 'small';

export function AppText({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  return <Text {...rest} style={[styles.base, styles[variant], style]} />;
}

const styles = StyleSheet.create({
  base: { color: colors.text, fontSize: font.body },
  body: {},
  title: { fontSize: font.title, fontWeight: '700' },
  heading: { fontSize: font.heading, fontWeight: '600' },
  muted: { color: colors.textMuted },
  small: { fontSize: font.small, color: colors.textMuted },
  error: { color: colors.danger, fontSize: font.small },
});
