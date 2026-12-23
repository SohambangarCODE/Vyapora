import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { toLocalDateString } from '@vyapora/shared';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '@/theme/tokens';
import { AppText } from './app-text';
import { TextField } from './text-field';

const parse = (v: string) => {
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  return v ? new Date(y, m - 1, d) : new Date();
};

/** A date as YYYY-MM-DD. Native date picker on phones; a text box on web, where the picker isn't available. */
export function DateField({
  label,
  value,
  onChange,
  testID,
  minimumDate,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  testID?: string;
  minimumDate?: Date;
}) {
  if (Platform.OS === 'web') {
    return <TextField testID={testID} label={label} value={value} onChangeText={onChange} placeholder="YYYY-MM-DD" />;
  }

  const picked = (e: DateTimePickerEvent, d?: Date) => {
    if (e.type === 'set' && d) onChange(toLocalDateString(d));
  };

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.iosRow}>
        <AppText style={{ flex: 1 }}>{label}</AppText>
        <DateTimePicker testID={testID} value={parse(value)} mode="date" display="compact" minimumDate={minimumDate} onChange={picked} />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="small">{label}</AppText>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={styles.box}
        onPress={() => DateTimePickerAndroid.open({ value: parse(value), mode: 'date', minimumDate, onChange: picked })}
      >
        <AppText>{value || '—'}</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  iosRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  box: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
