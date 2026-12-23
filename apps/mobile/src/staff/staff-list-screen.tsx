import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { useAdvanceBalances, useCanPayroll } from '@/payroll/use-advances';
import { colors, radius, spacing } from '@/theme/tokens';
import { staffBadge, useStaffList, type StaffBadge } from './use-staff';

const BADGE_COLOR: Record<StaffBadge, string> = {
  joined: colors.success,
  invited: colors.warning,
  notInvited: colors.textMuted,
  inactive: colors.danger,
};

export function StaffListScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const list = useStaffList(active?.id);
  const isOwner = active?.role === 'owner';
  const canPayroll = useCanPayroll();
  const balances = useAdvanceBalances(active?.id, canPayroll);

  return (
    <Screen>
      <View style={styles.header}>
        <AppText variant="title" style={{ flex: 1 }}>
          {t('modules.staff.title')}
        </AppText>
        {isOwner ? <Button testID="add-staff" label={t('staff.add')} onPress={() => router.push('/m/staff/new')} /> : null}
      </View>
      {list.isError ? <AppText variant="error">{t(mapRpcError(list.error))}</AppText> : null}
      {list.data?.length === 0 ? <AppText variant="muted">{t('staff.empty')}</AppText> : null}
      {list.data?.map((s) => {
        const badge = staffBadge(s);
        const owed = balances.data?.get(s.id)?.outstanding;
        return (
          <Pressable
            key={s.id}
            testID={`staff-row-${s.id}`}
            accessibilityRole="button"
            onPress={() => router.push(`/m/staff/${s.id}`)}
            style={styles.row}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="heading">{s.name}</AppText>
              {s.designation ? <AppText variant="small">{s.designation}</AppText> : null}
              {owed ? (
                <AppText testID={`advance-badge-${s.id}`} variant="small" style={{ color: colors.warning, fontWeight: '600' }}>
                  {t('advances.badge', { amount: formatMoney(owed) })}
                </AppText>
              ) : null}
            </View>
            <AppText testID="staff-badge" variant="small" style={{ color: BADGE_COLOR[badge], fontWeight: '600' }}>
              {t(`staff.badge.${badge}`)}
            </AppText>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
