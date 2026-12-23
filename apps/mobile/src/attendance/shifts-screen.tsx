import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { supabase } from '@/lib/supabase';
import { useShifts } from '@/staff/use-staff';
import { colors, radius, spacing } from '@/theme/tokens';

type Shift = NonNullable<ReturnType<typeof useShifts>['data']>[number];

interface Draft {
  name: string;
  start: string;
  end: string;
  grace: string;
  brk: string;
  full: string;
  half: string;
  weeklyOff: number[];
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const toDraft = (s: Shift): Draft => ({
  name: s.name,
  start: s.start_time.slice(0, 5),
  end: s.end_time.slice(0, 5),
  grace: String(s.grace_minutes),
  brk: String(s.break_minutes),
  full: String(s.min_full_day_minutes),
  half: String(s.min_half_day_minutes),
  weeklyOff: [...s.weekly_off],
});

/** Same limits as the shifts table; returns the row to save, or an i18n key for what's wrong. */
function validate(d: Draft) {
  const n = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
  const row = {
    name: d.name.trim(),
    start_time: d.start.trim(),
    end_time: d.end.trim(),
    grace_minutes: n(d.grace),
    break_minutes: n(d.brk),
    min_full_day_minutes: n(d.full),
    min_half_day_minutes: n(d.half),
    weekly_off: [...d.weeklyOff].sort((a, b) => a - b),
  };
  if (row.name.length < 1 || row.name.length > 40) return { error: 'shifts.nameInvalid' } as const;
  if (!TIME.test(row.start_time) || !TIME.test(row.end_time) || row.end_time <= row.start_time) return { error: 'shifts.timesInvalid' } as const;
  if (!(row.grace_minutes <= 120) || !(row.break_minutes <= 240)) return { error: 'shifts.minutesInvalid' } as const;
  if (!(row.min_full_day_minutes >= 1 && row.min_full_day_minutes <= 1440) || !(row.min_half_day_minutes < row.min_full_day_minutes))
    return { error: 'shifts.dayInvalid' } as const;
  return { row } as const;
}

export function ShiftsScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const queryClient = useQueryClient();
  const shifts = useShifts(active?.id);
  const isOwner = active?.role === 'owner';
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Sunday = 0, as stored. Labels follow the app language.
  const weekday = (i: number) => new Date(2026, 0, 4 + i).toLocaleDateString(i18n.language, { weekday: 'short' });

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const save = async () => {
    if (!draft || !editing) return;
    const v = validate(draft);
    if (!v.row) return setError(t(v.error));
    setSaving(true);
    const { error: e } = await supabase.from('shifts').update(v.row).eq('id', editing);
    setSaving(false);
    if (e) return setError(t(mapRpcError(e)));
    setEditing(null);
    await queryClient.invalidateQueries({ queryKey: ['shifts', active?.id] });
  };

  return (
    <Screen>
      <AppText variant="title">{t('shifts.title')}</AppText>
      <AppText variant="muted">{t('shifts.hint')}</AppText>
      {shifts.data?.map((s) =>
        editing === s.id && draft ? (
          <View key={s.id} style={styles.card}>
            <TextField testID="shift-name" label={t('shifts.name')} value={draft.name} onChangeText={(name) => set({ name })} />
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <TextField testID="shift-start" label={t('shifts.start')} value={draft.start} onChangeText={(start) => set({ start })} placeholder="09:00" />
              </View>
              <View style={{ flex: 1 }}>
                <TextField testID="shift-end" label={t('shifts.end')} value={draft.end} onChangeText={(end) => set({ end })} placeholder="18:00" />
              </View>
            </View>
            <TextField testID="shift-grace" label={t('shifts.grace')} value={draft.grace} onChangeText={(grace) => set({ grace })} keyboardType="number-pad" />
            <TextField testID="shift-break" label={t('shifts.break')} value={draft.brk} onChangeText={(brk) => set({ brk })} keyboardType="number-pad" />
            <TextField testID="shift-full" label={t('shifts.fullDay')} value={draft.full} onChangeText={(full) => set({ full })} keyboardType="number-pad" />
            <TextField testID="shift-half" label={t('shifts.halfDay')} value={draft.half} onChangeText={(half) => set({ half })} keyboardType="number-pad" />
            <AppText variant="small">{t('shifts.weeklyOff')}</AppText>
            <View style={styles.days}>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                const on = draft.weeklyOff.includes(i);
                return (
                  <Pressable
                    key={i}
                    testID={`weekday-${i}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    onPress={() => set({ weeklyOff: on ? draft.weeklyOff.filter((x) => x !== i) : [...draft.weeklyOff, i] })}
                    style={[styles.day, on && styles.dayOn]}
                  >
                    <AppText style={on ? { color: colors.onPrimary } : undefined}>{weekday(i)}</AppText>
                  </Pressable>
                );
              })}
            </View>
            {error ? <AppText variant="error">{error}</AppText> : null}
            <Button testID="save-shift" label={t('common.save')} loading={saving} onPress={() => void save()} />
            <Button variant="link" label={t('common.cancel')} onPress={() => setEditing(null)} />
          </View>
        ) : (
          <View key={s.id} style={styles.card}>
            <AppText variant="heading">
              {s.name} · {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}
            </AppText>
            <AppText variant="small">
              {t('shifts.summary', { grace: s.grace_minutes, brk: s.break_minutes })} ·{' '}
              {s.weekly_off.length ? s.weekly_off.map(weekday).join(', ') : t('shifts.noWeeklyOff')}
            </AppText>
            {isOwner ? (
              <Button
                testID={`edit-shift-${s.id}`}
                variant="secondary"
                label={t('shifts.edit')}
                onPress={() => {
                  setError(null);
                  setDraft(toDraft(s));
                  setEditing(s.id);
                }}
              />
            ) : null}
          </View>
        ),
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', gap: spacing.md },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  day: { minHeight: 40, minWidth: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
