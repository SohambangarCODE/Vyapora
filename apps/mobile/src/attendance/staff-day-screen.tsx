import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatClock, formatWorked } from './format';
import { STATUS_COLOR } from './my-attendance-screen';
import { NotePrompt } from './note-prompt';
import { useActiveBusiness } from '@/business/use-active-business';
import { DAY_STATUSES, toTimestamp, useBoard, useReviewAction, useSelfieUrls, useStaffPunches, type DayStatus, type Punch } from './use-attendance';

type Prompt =
  | { type: 'reject'; punch: Punch }
  | { type: 'correct'; punch: Punch }
  | { type: 'add' }
  | { type: 'override' };

/** One worker's day for an owner/manager: punches with flags and selfies, and every correction. */
export function StaffDayScreen({ staffId, date }: { staffId: string; date: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const board = useBoard(active?.id, date);
  const day = board.data?.find((r) => r.staff_id === staffId);
  const punches = useStaffPunches(staffId, date);
  const paths = (punches.data ?? []).flatMap((p) => (p.selfie_path ? [p.selfie_path] : []));
  const selfies = useSelfieUrls(paths);
  const action = useReviewAction();
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [time, setTime] = useState('');
  const [kind, setKind] = useState<'in' | 'out'>('in');
  const [status, setStatus] = useState<DayStatus>('present');
  const [error, setError] = useState<string | null>(null);

  const open = (p: Prompt) => {
    setError(null);
    setTime(p.type === 'correct' ? formatClock(p.punch.punched_at) : '');
    setPrompt(p);
  };
  const close = () => setPrompt(null);
  const onError = (e: Error) => setError(t(mapRpcError(e)));

  const save = (note: string) => {
    if (!prompt) return;
    const done = { onSuccess: close, onError };
    const at = toTimestamp(date, time);
    if (prompt.type === 'reject') action.mutate({ type: 'reject', eventId: prompt.punch.id, note }, done);
    if (prompt.type === 'correct' && at) action.mutate({ type: 'correct', eventId: prompt.punch.id, punchedAt: at, note }, done);
    if (prompt.type === 'add' && at) action.mutate({ type: 'add', staffId, kind, punchedAt: at, note }, done);
    if (prompt.type === 'override') action.mutate({ type: 'override', staffId, date, status, note }, done);
  };

  const needsTime = prompt?.type === 'correct' || prompt?.type === 'add';
  const timeValid = !needsTime || toTimestamp(date, time) !== null;

  return (
    <Screen onRefresh={() => void punches.refetch()} refreshing={punches.isRefetching}>
      <AppText variant="title">{day?.name ?? ''}</AppText>
      <AppText variant="muted">{date}</AppText>
      {day ? (
        <View style={[styles.card, styles.row]}>
          <AppText style={{ flex: 1, color: STATUS_COLOR[day.status] ?? colors.text, fontWeight: '600' }}>
            {t(`attendance.status.${day.status}`)}
            {day.overridden ? `  ·  ${t('board.overridden')}` : ''}
          </AppText>
          {day.worked_minutes > 0 ? <AppText>{formatWorked(day.worked_minutes)}</AppText> : null}
        </View>
      ) : null}

      {punches.isError ? <AppText variant="error">{t(mapRpcError(punches.error))}</AppText> : null}
      {punches.data?.length === 0 ? <AppText variant="muted">{t('review.noPunches')}</AppText> : null}

      {punches.data?.map((p) => {
        const url = p.selfie_path ? selfies.data?.[p.selfie_path] : undefined;
        const rejected = p.status === 'rejected';
        return (
          <View key={p.id} style={[styles.card, { gap: spacing.sm, opacity: rejected ? 0.6 : 1 }]}>
            <View style={styles.row}>
              {url ? <Image testID={`selfie-${p.id}`} source={{ uri: url }} style={styles.selfie} contentFit="cover" /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                {p.selfie_deleted_at ? (
                  <AppText testID={`selfie-deleted-${p.id}`} variant="small">
                    {t('attendance.selfieDeleted')}
                  </AppText>
                ) : null}
                <AppText variant="heading">
                  {t(p.kind === 'in' ? 'clock.in' : 'clock.out')} · {formatClock(p.punched_at)}
                </AppText>
                <AppText variant="small">{t(`review.punchStatus.${p.status}`)}{p.source !== 'self' ? ` · ${t('review.addedByManager')}` : ''}</AppText>
                {p.flags.map((f) => (
                  <AppText key={f} variant="small" style={{ color: colors.warning }}>
                    {t(`punchFlags.${f}`)}
                  </AppText>
                ))}
                {p.note ? <AppText variant="small">“{p.note}”</AppText> : null}
              </View>
            </View>
            {!rejected ? (
              <View style={styles.actions}>
                {p.status === 'flagged' ? (
                  <Button testID={`approve-${p.id}`} label={t('review.approve')} onPress={() => action.mutate({ type: 'approve', eventId: p.id }, { onError })} />
                ) : null}
                <Button testID={`reject-${p.id}`} variant="secondary" label={t('review.reject')} onPress={() => open({ type: 'reject', punch: p })} />
                <Button testID={`correct-${p.id}`} variant="secondary" label={t('review.correctTime')} onPress={() => open({ type: 'correct', punch: p })} />
              </View>
            ) : null}
          </View>
        );
      })}

      {error && !prompt ? <AppText variant="error">{error}</AppText> : null}

      <Button testID="add-punch" variant="secondary" label={t('review.addPunch')} onPress={() => open({ type: 'add' })} />
      <Button testID="override-day" variant="secondary" label={t('review.overrideDay')} onPress={() => open({ type: 'override' })} />
      {day?.overridden ? (
        <Button variant="link" label={t('review.clearOverride')} onPress={() => action.mutate({ type: 'clearOverride', staffId, date }, { onError })} />
      ) : null}

      {prompt ? (
        <NotePrompt
          title={t(`review.prompt.${prompt.type}`)}
          onCancel={close}
          onSave={save}
          canSave={timeValid}
          saving={action.isPending}
          error={error}
        >
          {prompt.type === 'add' ? (
            <ChipGroup testID="punch-kind" options={[{ value: 'in', label: t('clock.in') }, { value: 'out', label: t('clock.out') }]} value={kind} onChange={setKind} />
          ) : null}
          {needsTime ? <TextField testID="punch-time" label={t('review.time')} value={time} onChangeText={setTime} placeholder="09:30" /> : null}
          {prompt.type === 'override' ? (
            <ChipGroup testID="day-status" options={DAY_STATUSES.map((s) => ({ value: s, label: t(`attendance.status.${s}`) }))} value={status} onChange={setStatus} />
          ) : null}
        </NotePrompt>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selfie: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.border },
});
