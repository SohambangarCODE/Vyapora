import { router } from 'expo-router';
import { toLocalDateString } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { formatRange, LEAVE_STATUS_COLOR } from './leave-status';
import { useCancelLeave, useLeaveBalances, useLeaveRequests, type LeaveRequestRow } from './use-leave';

/** Matches cancel_leave: pending, or approved and not started yet. */
const canCancel = (r: LeaveRequestRow, today: string) => r.status === 'pending' || (r.status === 'approved' && r.from_date > today);

/** A worker's balances and requests, with "Apply for leave". */
export function MyLeaveScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const balances = useLeaveBalances(active?.staffId);
  const requests = useLeaveRequests(active?.id, active?.staffId ?? null);
  const cancel = useCancelLeave();
  const [error, setError] = useState<string | null>(null);
  const today = toLocalDateString();

  const confirmCancel = (r: LeaveRequestRow) =>
    Alert.alert(t('leave.cancelTitle'), formatRange(r.from_date, r.to_date, i18n.language), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('leave.cancelRequest'), style: 'destructive', onPress: () => cancel.mutate(r.id, { onError: (e) => setError(mapRpcError(e)) }) },
    ]);

  return (
    <Screen onRefresh={() => void Promise.all([balances.refetch(), requests.refetch()])} refreshing={requests.isRefetching}>
      <AppText variant="title">{t('clock.myLeave')}</AppText>
      <Button testID="apply-leave" label={t('leave.apply')} disabled={!active?.staffId} onPress={() => router.push('/m/leave/new')} />

      <AppText variant="heading">{t('leave.balances')}</AppText>
      <View style={styles.balances}>
        {balances.data?.map((b) => (
          <View key={b.leave_type_id} style={styles.card}>
            <AppText style={{ fontWeight: '600' }}>{b.name}</AppText>
            <AppText variant="small">
              {b.annual_quota === null
                ? t('leave.usedOnly', { used: Number(b.used) })
                : t('leave.balance', { left: Math.max(0, Number(b.annual_quota) - Number(b.used)), quota: Number(b.annual_quota) })}
            </AppText>
          </View>
        ))}
      </View>

      <AppText variant="heading">{t('leave.requests')}</AppText>
      {requests.data?.length === 0 ? <AppText variant="muted">{t('leave.noRequests')}</AppText> : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {requests.data?.map((r) => (
        <View key={r.id} testID={`request-${r.id}`} style={[styles.card, { gap: spacing.xs }]}>
          <View style={styles.row}>
            <AppText style={{ flex: 1, fontWeight: '600' }}>
              {r.leave_type?.name} · {formatRange(r.from_date, r.to_date, i18n.language)}
            </AppText>
            <AppText variant="small" style={{ color: LEAVE_STATUS_COLOR[r.status], fontWeight: '600' }}>
              {t(`leave.status.${r.status}`)}
            </AppText>
          </View>
          {r.reason ? <AppText variant="small">{r.reason}</AppText> : null}
          {r.decision_note ? <AppText variant="small">{t('leave.ownerNote', { note: r.decision_note })}</AppText> : null}
          {canCancel(r, today) ? (
            <Button testID={`cancel-${r.id}`} variant="link" label={t('leave.cancelRequest')} onPress={() => confirmCancel(r)} />
          ) : null}
        </View>
      ))}
      <Button variant="secondary" label={t('holidays.title')} onPress={() => router.push('/m/leave/holidays')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  balances: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  card: { padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
