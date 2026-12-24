import { formatMoney } from '@vyapora/payroll';
import { formatQty, toLocalDateString } from '@vyapora/shared';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { shortDate } from '@/inventory/format';
import { monthLabel } from '@/payroll/month-label';
import { colors, radius, spacing } from '@/theme/tokens';
import { invoicesCsv } from './invoices-csv';
import {
  periodRange,
  rangeProblem,
  REPORT_PRESETS,
  type Period,
  type ReportPreset,
} from './report-period';
import { fetchInvoicesForCsv, useSalesReport } from './use-billing';

/** Sales, collections, GST, purchases and dues for a period, with a daily (or monthly) list, top items and a CSV. */
export function ReportsScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const today = toLocalDateString();
  const [preset, setPreset] = useState<ReportPreset>('month');
  const [custom, setCustom] = useState<Period>(() => periodRange('month', today));
  const [draft, setDraft] = useState<Period>(() => periodRange('month', today));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const period = preset === 'custom' ? custom : periodRange(preset, today);
  const report = useSalesReport(active?.id, period.from, period.to);
  const r = report.data;

  const apply = () => {
    const problem = rangeProblem(draft.from, draft.to);
    setRangeError(problem);
    if (!problem) setCustom(draft);
  };

  const exportCsv = async () => {
    if (!active) return;
    setExportError(null);
    setExporting(true);
    try {
      const rows = await fetchInvoicesForCsv(active.id, period.from, period.to);
      const file = new File(Paths.cache, `invoices-${period.from}-to-${period.to}.csv`);
      if (file.exists) file.delete();
      file.create();
      file.write(invoicesCsv(rows));
      await Sharing.shareAsync(file.uri, {
        mimeType: 'text/csv',
        UTI: 'public.comma-separated-values-text',
        dialogTitle: t('billing.reports.title'),
      });
    } catch (e) {
      const key = mapRpcError(e as { message?: string });
      setExportError(key === 'errors.network' ? 'billing.needsConnection' : 'errors.generic');
    } finally {
      setExporting(false);
    }
  };

  const periodName = (p: string) =>
    r?.bucket === 'month' ? monthLabel(p, i18n.language) : shortDate(p, i18n.language);
  const activeRows = (r?.series ?? []).filter((s) => s.sales !== 0 || s.collected !== 0);

  return (
    <Screen onRefresh={() => void report.refetch()} refreshing={report.isRefetching}>
      <AppText variant="title">{t('billing.reports.title')}</AppText>
      <ChipGroup
        testID="report-preset"
        options={REPORT_PRESETS.map((p) => ({
          value: p,
          label: t(`billing.reports.presets.${p}`),
        }))}
        value={preset}
        onChange={(p) => {
          setRangeError(null);
          setPreset(p);
        }}
      />
      {preset === 'custom' ? (
        <View style={styles.box}>
          <DateField
            testID="report-from"
            label={t('billing.reports.from')}
            value={draft.from}
            onChange={(from) => setDraft((d) => ({ ...d, from }))}
          />
          <DateField
            testID="report-to"
            label={t('billing.reports.to')}
            value={draft.to}
            onChange={(to) => setDraft((d) => ({ ...d, to }))}
          />
          {rangeError ? <AppText variant="error">{t(rangeError)}</AppText> : null}
          <Button testID="report-apply" label={t('billing.reports.apply')} onPress={apply} />
        </View>
      ) : null}
      <AppText variant="small">
        {period.from === period.to
          ? shortDate(period.from, i18n.language)
          : `${shortDate(period.from, i18n.language)} – ${shortDate(period.to, i18n.language)}`}
      </AppText>

      {report.isError ? <AppText variant="error">{t(mapRpcError(report.error))}</AppText> : null}

      {r ? (
        <>
          <Card
            testID="report-sales"
            label={t('billing.reports.sales')}
            value={formatMoney(r.sales)}
          >
            <AppText variant="small">
              {t('billing.reports.invoiceCount', { count: r.invoice_count })}
            </AppText>
          </Card>
          <Card
            testID="report-collected"
            label={t('billing.reports.collected')}
            value={formatMoney(r.collected)}
          />
          <Card
            testID="report-gst"
            label={t('billing.reports.gst')}
            value={formatMoney(Math.round((r.cgst + r.sgst) * 100) / 100)}
          >
            <AppText variant="small">
              {`CGST ${formatMoney(r.cgst)} · SGST ${formatMoney(r.sgst)}`}
            </AppText>
          </Card>
          <Card
            testID="report-purchases"
            label={t('billing.reports.purchases')}
            value={formatMoney(r.purchases)}
          />
          <Card
            testID="report-owed"
            label={t('billing.reports.owed')}
            value={formatMoney(r.owed_now)}
          >
            <AppText variant="small">{t('billing.reports.owedHint')}</AppText>
          </Card>

          <AppText variant="heading">
            {t(r.bucket === 'month' ? 'billing.reports.byMonth' : 'billing.reports.byDay')}
          </AppText>
          {activeRows.length === 0 ? (
            <AppText variant="muted">{t('billing.reports.noSales')}</AppText>
          ) : (
            <View style={styles.box}>
              <View style={styles.row}>
                <AppText variant="small" style={{ flex: 1 }} />
                <AppText variant="small" style={styles.num}>
                  {t('billing.reports.sales')}
                </AppText>
                <AppText variant="small" style={styles.num}>
                  {t('billing.reports.collected')}
                </AppText>
              </View>
              {activeRows.map((s) => (
                <View key={s.period} testID={`report-series-${s.period}`} style={styles.row}>
                  <AppText style={{ flex: 1 }}>{periodName(s.period)}</AppText>
                  <AppText style={styles.num}>{formatMoney(s.sales)}</AppText>
                  <AppText style={styles.num}>{formatMoney(s.collected)}</AppText>
                </View>
              ))}
            </View>
          )}

          {r.top_items.length > 0 ? (
            <>
              <AppText variant="heading">{t('billing.reports.topItems')}</AppText>
              <View style={styles.box}>
                {r.top_items.map((it, i) => (
                  <View
                    key={it.item_id ?? `${it.name}-${i}`}
                    testID={`report-top-${it.item_id ?? i}`}
                    style={styles.row}
                  >
                    <AppText style={{ flex: 1 }}>{it.name}</AppText>
                    <AppText variant="small">{formatQty(it.qty)}</AppText>
                    <AppText style={styles.num}>{formatMoney(it.amount)}</AppText>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {exportError ? <AppText variant="error">{t(exportError)}</AppText> : null}
          <Button
            testID="report-export"
            variant="secondary"
            label={t('billing.reports.exportCsv')}
            loading={exporting}
            onPress={() => void exportCsv()}
          />
        </>
      ) : null}
    </Screen>
  );
}

function Card({
  testID,
  label,
  value,
  children,
}: {
  testID: string;
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  return (
    <View testID={testID} style={styles.box}>
      <AppText variant="small">{label}</AppText>
      <AppText variant="title">{value}</AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  num: { minWidth: 96, textAlign: 'right' },
});
