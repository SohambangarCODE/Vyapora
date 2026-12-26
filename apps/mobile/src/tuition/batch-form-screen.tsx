import { WEEKDAYS, batchSchema } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { useStaffList } from '@/staff/use-staff';
import { colors, radius, spacing } from '@/theme/tokens';
import { useBatch, useSaveBatch, type BatchRow } from './use-tuition';

const NO_TEACHER = 'none';
type Errors = { name?: string; days?: string; time?: string; capacity?: string; fee?: string; form?: string };

/** Add or edit a batch: name, subject, teacher, days, time, seats and the usual monthly fee. */
export function BatchFormScreen({ batchId }: { batchId?: string }) {
  const { t } = useTranslation();
  const existing = useBatch(batchId);
  if (batchId && !existing.data) {
    return (
      <Screen>
        {existing.isError ? <AppText variant="error">{t(mapRpcError(existing.error))}</AppText> : <AppText variant="muted">{t('common.loading')}</AppText>}
      </Screen>
    );
  }
  return <BatchForm key={existing.data?.id ?? 'new'} batch={existing.data ?? null} />;
}

const hhmm = (time: string | undefined) => (time ? time.slice(0, 5) : '');

function BatchForm({ batch }: { batch: BatchRow | null }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const staff = useStaffList(active?.id);
  const save = useSaveBatch();
  const [name, setName] = useState(batch?.name ?? '');
  const [subject, setSubject] = useState(batch?.subject ?? '');
  const [teacher, setTeacher] = useState(batch?.teacher_staff_id ?? NO_TEACHER);
  const [days, setDays] = useState<number[]>(batch?.days ?? [1, 2, 3, 4, 5, 6]);
  const [start, setStart] = useState(hhmm(batch?.start_time));
  const [end, setEnd] = useState(hhmm(batch?.end_time));
  const [capacity, setCapacity] = useState(batch?.capacity ? String(batch.capacity) : '');
  const [fee, setFee] = useState(batch?.monthly_fee !== null && batch?.monthly_fee !== undefined ? String(batch.monthly_fee) : '');
  const [errors, setErrors] = useState<Errors>({});
  const teachers = (staff.data ?? []).filter((s) => s.active || s.id === batch?.teacher_staff_id);

  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));

  const submit = () => {
    if (save.isPending || !active) return;
    const parsed = batchSchema.safeParse({
      name,
      subject,
      teacherStaffId: teacher === NO_TEACHER ? '' : teacher,
      days,
      startTime: start.trim(),
      endTime: end.trim(),
      capacity,
      monthlyFee: fee,
    });
    if (!parsed.success) {
      const e: Errors = {};
      for (const issue of parsed.error.issues) {
        const f = issue.path[0];
        if (f === 'name') e.name = 'tuition.batch.invalidName';
        else if (f === 'days') e.days = 'tuition.batch.needDays';
        else if (f === 'startTime' || f === 'endTime') e.time = 'tuition.batch.invalidTime';
        else if (f === 'capacity') e.capacity = 'tuition.batch.invalidCapacity';
        else if (f === 'monthlyFee') e.fee = 'tuition.batch.invalidFee';
        else e.form = 'billing.tooLong';
      }
      return setErrors(e);
    }
    setErrors({});
    save.mutate(
      { businessId: active.id, batchId: batch?.id ?? null, values: parsed.data },
      { onSuccess: (id) => router.replace(`/m/tuition/batches/${id}`), onError: (err) => setErrors({ form: mapRpcError(err) }) },
    );
  };

  return (
    <Screen>
      <AppText variant="title">{t(batch ? 'tuition.batch.editTitle' : 'tuition.batch.newTitle')}</AppText>
      <TextField testID="batch-name" label={t('tuition.batch.name')} value={name} onChangeText={setName} error={errors.name ? t(errors.name) : undefined} />
      <TextField testID="batch-subject" label={t('tuition.batch.subject')} value={subject} onChangeText={setSubject} />
      <AppText variant="small">{t('tuition.batch.teacher')}</AppText>
      <ChipGroup
        testID="batch-teacher"
        options={[{ value: NO_TEACHER, label: t('tuition.batch.noTeacher') }, ...teachers.map((s) => ({ value: s.id, label: s.name }))]}
        value={teacher}
        onChange={setTeacher}
      />
      <AppText variant="small">{t('tuition.batch.days')}</AppText>
      <View style={styles.days}>
        {WEEKDAYS.map((d) => {
          const on = days.includes(d);
          return (
            <Pressable
              key={d}
              testID={`batch-day-${d}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => toggle(d)}
              style={[styles.day, on && styles.dayOn]}
            >
              <AppText style={on ? { color: colors.onPrimary } : undefined}>{t(`tuition.days.${d}`)}</AppText>
            </Pressable>
          );
        })}
      </View>
      {errors.days ? <AppText variant="error">{t(errors.days)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <TextField testID="batch-start" label={t('tuition.batch.start')} value={start} onChangeText={setStart} placeholder="17:00" />
        </View>
        <View style={{ flex: 1 }}>
          <TextField testID="batch-end" label={t('tuition.batch.end')} value={end} onChangeText={setEnd} placeholder="18:00" />
        </View>
      </View>
      {errors.time ? <AppText variant="error">{t(errors.time)}</AppText> : null}
      <TextField testID="batch-capacity" label={t('tuition.batch.capacity')} value={capacity} onChangeText={setCapacity} keyboardType="number-pad" error={errors.capacity ? t(errors.capacity) : undefined} />
      <TextField testID="batch-fee" label={t('tuition.batch.monthlyFee')} value={fee} onChangeText={setFee} keyboardType="decimal-pad" error={errors.fee ? t(errors.fee) : undefined} />
      {errors.form ? <AppText variant="error">{t(errors.form)}</AppText> : null}
      <Button testID="batch-save" label={t('tuition.batch.save')} loading={save.isPending} onPress={submit} />
      <Button variant="link" label={t('common.cancel')} onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  day: { paddingVertical: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  dayOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
