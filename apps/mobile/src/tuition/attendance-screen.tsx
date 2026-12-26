import { toLocalDateString } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { openWhatsApp } from '@/workshop/whatsapp';
import { absentText } from './messages';
import { useMarkAttendance, useRoster, type RosterStudent } from './use-tuition';

const dayBefore = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return toLocalDateString(new Date(y, m - 1, d - 1));
};

/**
 * Mark a batch's attendance: everyone starts present, tap the absentees, save. Then message each absent
 * student's parent on WhatsApp. Teachers can mark today or yesterday; owners and managers any past date.
 */
export function AttendanceScreen({ batchId, batchName }: { batchId: string; batchName?: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const isTeacher = active?.role === 'staff';
  const today = toLocalDateString(new Date());
  const [date, setDay] = useState(today);
  const roster = useRoster(batchId, date);
  const mark = useMarkAttendance();
  // The taps so far; until the first tap, the day's saved marks (if any), else everyone present.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<RosterStudent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string[]>([]);

  const students = roster.data ?? [];
  const wasMarked = students.some((s) => s.present !== null);
  const absent = draft ?? students.filter((s) => s.present === false).map((s) => s.student_id);
  const toggle = (id: string) => setDraft(absent.includes(id) ? absent.filter((x) => x !== id) : [...absent, id]);
  const setDate = (d: string) => {
    setDay(d);
    setDraft(null);
    setSaved(null);
    setSent([]);
    setError(null);
  };

  const save = () => {
    setError(null);
    mark.mutate(
      { batchId, date, absentIds: absent },
      {
        onSuccess: () => setSaved(students.filter((s) => absent.includes(s.student_id))),
        onError: (e) => setError(mapRpcError(e)),
      },
    );
  };

  const alert = async (s: RosterStudent) => {
    const ok = await openWhatsApp(
      s.guardian_phone,
      absentText({ parent: s.guardian_name, student: s.name, batch: batchName ?? '', business: active?.name ?? '', date }, t, i18n.language),
    );
    if (ok) setSent((cur) => [...cur, s.student_id]);
    else setError(t('tuition.attendance.noPhone', { name: s.name }));
  };

  return (
    <Screen onRefresh={() => void roster.refetch()} refreshing={roster.isRefetching}>
      <AppText variant="title">{t('tuition.attendance.title')}</AppText>
      {batchName ? <AppText variant="heading">{batchName}</AppText> : null}
      {isTeacher ? (
        <ChipGroup
          testID="attendance-day"
          options={[
            { value: today, label: t('tuition.attendance.today') },
            { value: dayBefore(today), label: t('tuition.attendance.yesterday') },
          ]}
          value={date}
          onChange={setDate}
        />
      ) : (
        <DateField testID="attendance-date" label={t('tuition.attendance.date')} value={date} onChange={setDate} />
      )}
      {roster.isError ? <AppText variant="error">{t(mapRpcError(roster.error))}</AppText> : null}
      {roster.data && students.length === 0 ? <AppText variant="muted">{t('tuition.attendance.noStudents')}</AppText> : null}
      {students.length > 0 ? (
        <AppText variant="small">{t(wasMarked ? 'tuition.attendance.alreadyMarked' : 'tuition.attendance.allPresent')}</AppText>
      ) : null}
      {students.map((s) => {
        const off = absent.includes(s.student_id);
        return (
          <Pressable
            key={s.student_id}
            testID={`attendance-student-${s.student_id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !off }}
            onPress={() => toggle(s.student_id)}
            style={[styles.row, off && styles.off]}
          >
            <AppText>{s.name}</AppText>
            <AppText style={{ color: off ? colors.danger : colors.success, fontWeight: '600' }}>
              {t(off ? 'tuition.attendance.absent' : 'tuition.attendance.present')}
            </AppText>
          </Pressable>
        );
      })}
      {students.length > 0 ? (
        <Button testID="attendance-save" label={t('tuition.attendance.save')} loading={mark.isPending} onPress={save} />
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {saved ? (
        <View style={{ gap: spacing.sm }} testID="attendance-saved">
          <AppText>{t('tuition.attendance.saved', { count: saved.length })}</AppText>
          {saved.length > 0 ? <AppText variant="small">{t('tuition.attendance.alertHint')}</AppText> : null}
          {saved.map((s) => (
            <Button
              key={s.student_id}
              testID={`attendance-alert-${s.student_id}`}
              variant="secondary"
              label={sent.includes(s.student_id) ? t('tuition.attendance.sent', { name: s.name }) : t('tuition.attendance.sendAlert', { name: s.name })}
              onPress={() => void alert(s)}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  off: { borderColor: colors.danger },
});
