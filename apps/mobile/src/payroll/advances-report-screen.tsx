import { formatMoney } from '@vyapora/payroll';
import { toLocalDateString } from '@vyapora/shared';
import { useQuery } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { supabase } from '@/lib/supabase';
import { colors, radius, spacing } from '@/theme/tokens';
import { advancesCsv } from './advances-csv';
import { useAdvanceBalances, useCanPayroll } from './use-advances';

function useStaffNames(businessId: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['staff', businessId, 'names'],
    enabled: !!businessId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('staff')
        .select('id, name')
        .eq('business_id', businessId!);
      if (error) throw Object.assign(new Error(error.message), error);
      return new Map((data ?? []).map((s) => [s.id, s.name]));
    },
  });
}

/** Everyone who still owes an advance, largest first, with the total and a CSV export. */
export function AdvancesReportScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const canPayroll = useCanPayroll();
  const balances = useAdvanceBalances(active?.id, canPayroll);
  const names = useStaffNames(active?.id, canPayroll);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  if (!canPayroll) {
    return (
      <Screen>
        <AppText variant="title">{t('advances.report')}</AppText>
        <AppText variant="muted">{t('payroll.noAccess')}</AppText>
      </Screen>
    );
  }

  const rows = [...(balances.data ?? new Map()).entries()]
    .map(([staffId, b]) => ({
      staffId,
      name: names.data?.get(staffId) ?? '',
      outstanding: b.outstanding,
      openCount: b.openCount,
    }))
    .sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));
  const total = rows.reduce((sum, r) => sum + Math.round(r.outstanding * 100), 0) / 100;
  const loaded = balances.data !== undefined && names.data !== undefined;

  const exportCsv = async () => {
    setError(null);
    setExporting(true);
    try {
      const file = new File(Paths.cache, `advances-${toLocalDateString()}.csv`);
      if (file.exists) file.delete();
      file.create();
      file.write(advancesCsv(rows));
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/csv',
        UTI: 'public.comma-separated-values-text',
        dialogTitle: t('advances.report'),
      });
    } catch {
      setError('errors.generic');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen>
      <AppText variant="title">{t('advances.report')}</AppText>
      {balances.isError ? (
        <AppText variant="error">{t(mapRpcError(balances.error))}</AppText>
      ) : null}
      {loaded && rows.length === 0 ? (
        <AppText variant="muted">{t('advances.reportEmpty')}</AppText>
      ) : null}
      {loaded
        ? rows.map((r) => (
            <Pressable
              key={r.staffId}
              testID={`report-${r.staffId}`}
              accessibilityRole="button"
              onPress={() => router.push(`/m/staff/${r.staffId}/advances`)}
              style={styles.row}
            >
              <View style={{ flex: 1, gap: spacing.xs }}>
                <AppText variant="heading">{r.name}</AppText>
                <AppText variant="small">{t('advances.openCount', { count: r.openCount })}</AppText>
              </View>
              <AppText variant="heading">{formatMoney(r.outstanding)}</AppText>
            </Pressable>
          ))
        : null}
      {loaded && rows.length > 0 ? (
        <>
          <View style={styles.row}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {t('payroll.total')}
            </AppText>
            <AppText testID="report-total" variant="heading">
              {formatMoney(total)}
            </AppText>
          </View>
          {error ? <AppText variant="error">{t(error)}</AppText> : null}
          <Button
            testID="export-csv"
            variant="secondary"
            label={t('advances.exportCsv')}
            loading={exporting}
            onPress={() => void exportCsv()}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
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
