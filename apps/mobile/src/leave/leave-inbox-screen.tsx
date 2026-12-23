import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { NotePrompt } from '@/attendance/note-prompt';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatRange, LEAVE_STATUS_COLOR } from './leave-status';
import { useDecideLeave, useLeaveRequests, type LeaveRequestRow } from './use-leave';

/** Owner/manager: pending requests to decide, and what was decided. */
export function LeaveInboxScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const requests = useLeaveRequests(active?.id);
  const decide = useDecideLeave();
  const [tab, setTab] = useState<'pending' | 'decided'>('pending');
  const [rejecting, setRejecting] = useState<LeaveRequestRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onError = (e: Error) => setError(t(mapRpcError(e)));

  const rows = (requests.data ?? []).filter((r) => (tab === 'pending' ? r.status === 'pending' : r.status !== 'pending'));

  return (
    <Screen onRefresh={() => void requests.refetch()} refreshing={requests.isRefetching}>
      <AppText variant="title">{t('modules.leave.title')}</AppText>
      <ChipGroup
        testID="leave-tab"
        options={[
          { value: 'pending', label: t('leave.pending') },
          { value: 'decided', label: t('leave.decided') },
        ]}
        value={tab}
        onChange={setTab}
      />
      {error && !rejecting ? <AppText variant="error">{error}</AppText> : null}
      {rows.length === 0 && requests.data ? <AppText variant="muted">{t(tab === 'pending' ? 'leave.nothingPending' : 'leave.noRequests')}</AppText> : null}
      {rows.map((r) => {
        const mine = !!active?.staffId && r.staff_id === active.staffId;
        return (
          <View key={r.id} style={[styles.card, { gap: spacing.xs }]}>
            <View style={styles.row}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {r.staff?.name}
              </AppText>
              <AppText variant="small" style={{ color: LEAVE_STATUS_COLOR[r.status], fontWeight: '600' }}>
                {t(`leave.status.${r.status}`)}
              </AppText>
            </View>
            <AppText>
              {r.leave_type?.name} · {formatRange(r.from_date, r.to_date, i18n.language)}
            </AppText>
            {r.reason ? <AppText variant="small">{r.reason}</AppText> : null}
            {r.decision_note ? <AppText variant="small">{t('leave.ownerNote', { note: r.decision_note })}</AppText> : null}
            {r.status === 'pending' && mine ? <AppText variant="small">{t('leave.ownRequest')}</AppText> : null}
            {r.status === 'pending' && !mine ? (
              <View style={styles.row}>
                <Button testID={`approve-${r.id}`} label={t('review.approve')} onPress={() => decide.mutate({ id: r.id, approve: true }, { onError })} />
                <Button
                  testID={`reject-${r.id}`}
                  variant="secondary"
                  label={t('review.reject')}
                  onPress={() => {
                    setError(null);
                    setRejecting(r);
                  }}
                />
              </View>
            ) : null}
          </View>
        );
      })}

      {active?.staffId ? <Button variant="secondary" label={t('clock.myLeave')} onPress={() => router.push('/m/leave/mine')} /> : null}
      <Button variant="secondary" label={t('holidays.title')} onPress={() => router.push('/m/leave/holidays')} />

      {rejecting ? (
        <NotePrompt
          title={t('leave.rejectTitle', { name: rejecting.staff?.name ?? '' })}
          onCancel={() => setRejecting(null)}
          saving={decide.isPending}
          error={error}
          onSave={(note) => decide.mutate({ id: rejecting.id, approve: false, note }, { onSuccess: () => setRejecting(null), onError })}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
