import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Share, StyleSheet, Switch, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { useAdvanceBalances, useCanPayroll } from '@/payroll/use-advances';
import { colors, radius, spacing } from '@/theme/tokens';
import {
  inviteMessage,
  openInvite,
  useCreateInvite,
  useSetMemberRole,
  useSetPayrollAccess,
  useSetStaffActive,
  useStaff,
} from './use-staff';

export function StaffDetailScreen({ staffId }: { staffId: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const isOwner = active?.role === 'owner';
  const staff = useStaff(staffId);
  const createInvite = useCreateInvite(staffId);
  const setActive = useSetStaffActive(staffId);
  const setRole = useSetMemberRole();
  const setPayrollAccess = useSetPayrollAccess();
  const canPayroll = useCanPayroll();
  const balances = useAdvanceBalances(active?.id, canPayroll);
  const advanceBalance = balances.data?.get(staffId)?.outstanding ?? 0;
  const [newCode, setNewCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onError = (e: Error) => setError(mapRpcError(e));

  const s = staff.data;
  if (!s) {
    return (
      <Screen>
        {staff.isError ? <AppText variant="error">{t(mapRpcError(staff.error))}</AppText> : <AppText variant="muted">{t('common.loading')}</AppText>}
      </Screen>
    );
  }

  const code = newCode ?? openInvite(s.invites)?.code ?? null;
  const membership = s.memberships.find((m) => m.status === 'active');

  const confirmActive = (next: boolean) =>
    Alert.alert(
      t(next ? 'staff.reactivateTitle' : 'staff.deactivateTitle', { name: s.name }),
      next || advanceBalance <= 0
        ? t(next ? 'staff.reactivateBody' : 'staff.deactivateBody')
        : `${t('staff.deactivateBody')}\n\n${t('advances.stillOutstanding', { amount: formatMoney(advanceBalance) })}`,
      [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t(next ? 'staff.reactivate' : 'staff.deactivate'),
        style: next ? 'default' : 'destructive',
        onPress: () => setActive.mutate(next, { onError }),
      },
      ],
    );

  return (
    <Screen>
      <AppText variant="title">{s.name}</AppText>
      {s.designation ? <AppText variant="muted">{s.designation}</AppText> : null}
      {!s.active ? <AppText variant="error">{t('staff.inactiveSince', { date: s.left_on ?? '' })}</AppText> : null}

      <View style={styles.card}>
        {s.phone ? <AppText>{t('staff.phone')}: {s.phone}</AppText> : null}
        <AppText>{t('staff.joinDate')}: {s.join_date}</AppText>
        {s.shift ? (
          <AppText>
            {t('staff.shift')}: {s.shift.name} {s.shift.start_time.slice(0, 5)}–{s.shift.end_time.slice(0, 5)}
          </AppText>
        ) : null}
        {canPayroll && s.staff_pay ? (
          <AppText>
            {t('staff.paySection')}: ₹{s.staff_pay.base_rate} / {t(`staff.payPer.${s.staff_pay.pay_type}`)}
          </AppText>
        ) : null}
      </View>

      {canPayroll ? (
        <View style={styles.card}>
          <AppText testID="advance-balance" variant="heading">
            {t('payroll.advanceBalance', { amount: formatMoney(advanceBalance) })}
          </AppText>
          {s.active ? (
            <Button testID="give-advance" label={t('advances.give')} onPress={() => router.push(`/m/staff/${staffId}/advance`)} />
          ) : null}
          <Button
            testID="view-advances"
            variant="secondary"
            label={t('advances.title')}
            onPress={() => router.push(`/m/staff/${staffId}/advances`)}
          />
        </View>
      ) : null}

      {isOwner && s.active && !s.user_id ? (
        <View style={styles.card}>
          <AppText variant="heading">{t('staff.inviteTitle')}</AppText>
          {code ? (
            <>
              <AppText testID="invite-code" style={styles.code}>
                {code}
              </AppText>
              <AppText variant="small">{t('staff.inviteHint')}</AppText>
              <Button
                testID="share-invite"
                label={t('staff.shareInvite')}
                onPress={() => void Share.share({ message: inviteMessage(t, active?.name ?? '', code) })}
              />
              <Button
                variant="link"
                label={t('staff.newCode')}
                loading={createInvite.isPending}
                onPress={() => createInvite.mutate('staff', { onSuccess: setNewCode, onError })}
              />
            </>
          ) : (
            <Button
              testID="create-invite"
              label={t('staff.createInvite')}
              loading={createInvite.isPending}
              onPress={() => createInvite.mutate('staff', { onSuccess: setNewCode, onError })}
            />
          )}
        </View>
      ) : null}

      {isOwner && membership && membership.role !== 'owner' ? (
        <View style={styles.card}>
          <AppText variant="heading">{t('staff.roleTitle')}</AppText>
          <AppText variant="small">{t(`staff.roleHint.${membership.role}`)}</AppText>
          <Button
            testID="toggle-role"
            variant="secondary"
            label={t(membership.role === 'staff' ? 'staff.makeManager' : 'staff.makeStaff')}
            loading={setRole.isPending}
            onPress={() =>
              setRole.mutate({ membershipId: membership.id, role: membership.role === 'staff' ? 'manager' : 'staff' }, { onError })
            }
          />
          {membership.role === 'manager' ? (
            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <AppText>{t('payroll.access')}</AppText>
                <AppText variant="small">{t('payroll.accessHint')}</AppText>
              </View>
              <Switch
                testID="payroll-access"
                accessibilityLabel={t('payroll.access')}
                value={membership.payroll_access}
                disabled={setPayrollAccess.isPending}
                onValueChange={(allow) => setPayrollAccess.mutate({ membershipId: membership.id, allow }, { onError })}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {error ? <AppText variant="error">{t(error)}</AppText> : null}

      {isOwner ? (
        <>
          <Button variant="secondary" label={t('staff.edit')} onPress={() => router.push(`/m/staff/${staffId}/edit`)} />
          <Button
            testID={s.active ? 'deactivate-staff' : 'reactivate-staff'}
            variant="link"
            label={t(s.active ? 'staff.deactivate' : 'staff.reactivate')}
            loading={setActive.isPending}
            onPress={() => confirmActive(!s.active)}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 6, textAlign: 'center', color: colors.primary },
});
