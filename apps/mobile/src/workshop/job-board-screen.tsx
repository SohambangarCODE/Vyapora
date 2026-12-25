import { formatMoney } from '@vyapora/payroll';
import { isOverdue } from '@vyapora/shared';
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
import { colors, radius, spacing } from '@/theme/tokens';
import { dateTime } from './format';
import { carName, useJobBoard, type JobFilter } from './use-workshop';

export const STATUS_COLOR: Record<string, string> = {
  open: colors.textMuted,
  in_progress: colors.primary,
  ready: colors.success,
  delivered: colors.textMuted,
  cancelled: colors.danger,
};

/** Every car in the workshop at a glance: what's late, what needs the customer's OK, what's ready. */
export function JobBoardScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const [filter, setFilter] = useState<JobFilter>('active');
  const [search, setSearch] = useState('');
  const board = useJobBoard(active?.id, filter, search);
  const rows = board.data ?? [];
  const now = new Date();

  return (
    <Screen onRefresh={() => void board.refetch()} refreshing={board.isRefetching}>
      <AppText variant="title">{t('workshop.board.title')}</AppText>
      <Button
        testID="board-new-job"
        label={t('workshop.board.newJob')}
        onPress={() => router.push('/m/workshop/new')}
      />
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button
          testID="board-vehicles"
          variant="secondary"
          label={t('workshop.board.vehicles')}
          onPress={() => router.push('/m/workshop/vehicles')}
        />
        <Button
          testID="board-service-due"
          variant="secondary"
          label={t('workshop.board.serviceDue')}
          onPress={() => router.push('/m/workshop/service-due')}
        />
      </View>
      <TextField
        testID="board-search"
        label={t('workshop.board.search')}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
      />
      <ChipGroup
        testID="board-filter"
        options={[
          { value: 'active', label: t('workshop.board.active') },
          { value: 'ready', label: t('workshop.board.ready') },
          { value: 'closed', label: t('workshop.board.closed') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {board.isError ? <AppText variant="error">{t(mapRpcError(board.error))}</AppText> : null}
      {board.data && rows.length === 0 ? (
        <AppText variant="muted">
          {t(search.trim() ? 'workshop.board.noMatch' : 'workshop.board.empty')}
        </AppText>
      ) : null}
      {rows.map((j) => {
        const late = isOverdue(j.promised_at, j.status, now);
        return (
          <Pressable
            key={j.id}
            testID={`job-row-${j.id}`}
            accessibilityRole="button"
            onPress={() => router.push(`/m/workshop/jobs/${j.id}`)}
            style={[styles.row, late && styles.late]}
          >
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {j.number}
              </AppText>
              <AppText variant="small" style={{ color: STATUS_COLOR[j.status], fontWeight: '700' }}>
                {t(`workshop.status.${j.status}`)}
              </AppText>
            </View>
            <AppText variant="heading">
              {[j.reg_no, carName(j)].filter(Boolean).join(' · ')}
            </AppText>
            <AppText variant="small">
              {[
                j.customer_name,
                j.mechanic_names.length
                  ? j.mechanic_names.join(', ')
                  : t('workshop.board.noMechanic'),
              ].join(' · ')}
            </AppText>
            <View
              style={{
                flexDirection: 'row',
                gap: spacing.sm,
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              {late ? (
                <AppText
                  testID={`job-overdue-${j.id}`}
                  variant="small"
                  style={[styles.badge, styles.badgeLate]}
                >
                  {t('workshop.board.overdue')}
                </AppText>
              ) : null}
              {j.needs_ok > 0 ? (
                <AppText
                  testID={`job-needs-ok-${j.id}`}
                  variant="small"
                  style={[styles.badge, styles.badgeOk]}
                >
                  {t('workshop.board.needsOk')}
                </AppText>
              ) : null}
              {j.rework_number ? (
                <AppText variant="small" style={[styles.badge, styles.badgeOk]}>
                  {t('workshop.board.rework')}
                </AppText>
              ) : null}
              {j.promised_at && j.status !== 'delivered' && j.status !== 'cancelled' ? (
                <AppText variant="small" style={late ? { color: colors.danger } : undefined}>
                  {t('workshop.board.promised', { when: dateTime(j.promised_at, i18n.language) })}
                </AppText>
              ) : null}
              {j.estimate_total > 0 ? (
                <AppText variant="small" style={{ marginLeft: 'auto' }}>
                  {formatMoney(j.estimate_total)}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  late: { borderColor: colors.danger, borderLeftWidth: 4 },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
    fontWeight: '700',
    color: colors.onPrimary,
  },
  badgeLate: { backgroundColor: colors.danger },
  badgeOk: { backgroundColor: colors.warning },
});
