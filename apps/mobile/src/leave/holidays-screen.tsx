import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatRange } from './leave-status';
import { useAddHoliday, useHolidays, useRemoveHoliday } from './use-leave';

/** This year's holidays. Owners and managers add and remove them; staff can look. */
export function HolidaysScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const year = new Date().getFullYear();
  const holidays = useHolidays(active?.id, year);
  const add = useAddHoliday(active?.id ?? '');
  const remove = useRemoveHoliday();
  const canEdit = active?.role === 'owner' || active?.role === 'manager';
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onError = (e: Error) => setError((e as Error & { code?: string }).code === '23505' ? t('holidays.duplicate') : t(mapRpcError(e)));

  const submit = () => {
    const n = name.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || n.length < 1 || n.length > 60) return setError(t('holidays.invalid'));
    setError(null);
    add.mutate(
      { onDate: date, name: n },
      {
        onSuccess: () => {
          setDate('');
          setName('');
        },
        onError,
      },
    );
  };

  const confirmRemove = (h: { id: string; name: string; on_date: string }) =>
    Alert.alert(t('holidays.removeTitle', { name: h.name }), t('holidays.removeBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('holidays.remove'), style: 'destructive', onPress: () => remove.mutate(h.id, { onError }) },
    ]);

  return (
    <Screen>
      <AppText variant="title">{t('holidays.title')}</AppText>
      <AppText variant="muted">{t('holidays.hint', { year })}</AppText>
      {holidays.data?.length === 0 ? <AppText variant="muted">{t('holidays.empty')}</AppText> : null}
      {holidays.data?.map((h) => (
        <View key={h.id} style={[styles.card, styles.row]}>
          <View style={{ flex: 1 }}>
            <AppText style={{ fontWeight: '600' }}>{h.name}</AppText>
            <AppText variant="small">{formatRange(h.on_date, h.on_date, i18n.language)}</AppText>
          </View>
          {canEdit ? <Button testID={`remove-holiday-${h.id}`} variant="link" label={t('holidays.remove')} onPress={() => confirmRemove(h)} /> : null}
        </View>
      ))}
      {canEdit ? (
        <View style={[styles.card, { gap: spacing.md }]}>
          <AppText variant="heading">{t('holidays.add')}</AppText>
          <DateField testID="holiday-date" label={t('holidays.date')} value={date} onChange={setDate} />
          <TextField testID="holiday-name" label={t('holidays.name')} value={name} onChangeText={setName} maxLength={60} />
          {error ? <AppText variant="error">{error}</AppText> : null}
          <Button testID="add-holiday" label={t('holidays.add')} loading={add.isPending} onPress={submit} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
