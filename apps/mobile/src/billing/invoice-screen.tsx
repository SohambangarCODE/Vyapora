import { formatMoney } from '@vyapora/payroll';
import { formatQty, invoiceTitle } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { shortDate } from '@/inventory/format';
import { colors, radius, spacing } from '@/theme/tokens';
import { invoiceHtml, invoiceLabels } from './invoice-html';
import { PaymentSheet, ReasonBox } from './payment-sheet';
import { downloadInvoice, invoiceFileName, shareInvoice } from './share-invoice';
import {
  invoiceBadge,
  useBillingSettings,
  useCancelInvoice,
  useInvoice,
  useVoidPayment,
  type InvoiceBadge,
} from './use-billing';

type Panel = { kind: 'pay' } | { kind: 'void'; paymentId: string } | { kind: 'cancel' } | null;

const BADGE_COLOR: Record<InvoiceBadge, string> = {
  paid: colors.success,
  part: colors.warning,
  unpaid: colors.danger,
  cancelled: colors.textMuted,
};

/** One invoice as the PDF shows it, with its payments; add or undo a payment, cancel, share the PDF. */
export function InvoiceScreen({ invoiceId }: { invoiceId: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const invoice = useInvoice(invoiceId);
  const settings = useBillingSettings(active?.id);
  const voidPayment = useVoidPayment();
  const cancel = useCancelInvoice();
  const [panel, setPanel] = useState<Panel>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const inv = invoice.data;
  if (invoice.isError) {
    return (
      <Screen>
        <AppText variant="error">{t(mapRpcError(invoice.error))}</AppText>
      </Screen>
    );
  }
  if (!inv) return <Screen>{null}</Screen>;

  const badge = invoiceBadge(inv);
  const isActive = inv.status === 'active';
  const walkIn = inv.customer_id === null;
  const activePayments = inv.payments.filter((p) => !p.voided);
  const canCancel = isActive && (walkIn || activePayments.length === 0);
  const gst = inv.charge_gst;
  const open = (p: Panel) => {
    setPanelError(null);
    setPanel(p);
  };
  const failed = (e: unknown) => {
    const key = mapRpcError(e as { message?: string });
    setPanelError(key === 'errors.network' ? 'billing.needsConnection' : key);
  };

  /** Builds the invoice PDF and hands it to `send` (share sheet or download). */
  const makePdf = async (kind: 'share' | 'download') => {
    setError(null);
    setSaved(null);
    setBusy(kind);
    const fileName = invoiceFileName(inv.number);
    try {
      const html = invoiceHtml(inv, {
        upiId: settings.data?.upiId ?? null,
        labels: invoiceLabels(t, inv),
      });
      if (kind === 'share') {
        await shareInvoice(html, fileName);
      } else {
        const result = await downloadInvoice(html, fileName);
        if (result === 'saved') setSaved(t('billing.pdf.saved', { name: fileName }));
        if (result === 'cancelled') setSaved(t('billing.pdf.notSaved'));
      }
    } catch {
      setError('billing.pdf.shareFailed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen onRefresh={() => void invoice.refetch()} refreshing={invoice.isRefetching}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <AppText testID="invoice-title" variant="small" style={{ flex: 1 }}>
          {t(`billing.pdf.titles.${invoiceTitle({ chargeGst: gst, gstin: inv.biz_gstin })}`)}
        </AppText>
        <AppText
          testID="invoice-badge"
          variant="small"
          style={{ color: BADGE_COLOR[badge], fontWeight: '700' }}
        >
          {t(`billing.status.${badge}`)}
        </AppText>
      </View>
      <AppText variant="title">{inv.number}</AppText>
      <AppText variant="small">{shortDate(inv.invoice_date, i18n.language)}</AppText>
      {!isActive ? (
        <View testID="invoice-cancelled" style={styles.cancelled}>
          <AppText variant="heading" style={{ color: colors.danger }}>
            {t('billing.invoices.cancelledBanner')}
          </AppText>
          {inv.cancel_reason ? <AppText variant="small">{inv.cancel_reason}</AppText> : null}
        </View>
      ) : null}

      <View testID="invoice-bill-to" style={styles.box}>
        <AppText variant="small">{t('billing.pdf.billTo')}</AppText>
        <AppText variant="heading">{inv.customer_name ?? t('billing.invoices.walkIn')}</AppText>
        {[
          inv.customer_phone,
          inv.customer_gstin ? `GSTIN: ${inv.customer_gstin}` : null,
          inv.customer_address,
        ]
          .filter(Boolean)
          .map((line) => (
            <AppText key={line} variant="small">
              {line}
            </AppText>
          ))}
      </View>

      <View style={styles.box}>
        {inv.lines.map((l) => (
          <View key={l.position} testID={`invoice-line-${l.position}`} style={styles.line}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <AppText style={{ flex: 1 }}>{l.description}</AppText>
              <AppText>{formatMoney(l.line_total)}</AppText>
            </View>
            <AppText variant="small">
              {[
                `${formatQty(l.qty)}${l.unit ? ` ${t(`inventory.units.${l.unit}`)}` : ''} × ${formatMoney(l.rate)}`,
                l.discount > 0
                  ? t('billing.invoices.lessDiscount', { amount: formatMoney(l.discount) })
                  : null,
                gst ? `GST ${l.gst_rate}%` : null,
                gst && l.hsn ? `HSN ${l.hsn}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
          </View>
        ))}
      </View>

      <View testID="invoice-totals" style={styles.box}>
        <Row label={t('billing.invoices.subtotal')} value={formatMoney(inv.subtotal)} />
        {gst ? (
          <>
            <Row label={t('billing.invoices.cgst')} value={formatMoney(inv.cgst)} />
            <Row label={t('billing.invoices.sgst')} value={formatMoney(inv.sgst)} />
          </>
        ) : null}
        {inv.round_off !== 0 ? (
          <Row label={t('billing.invoices.roundOff')} value={formatMoney(inv.round_off)} />
        ) : null}
        <Row label={t('billing.invoices.total')} value={formatMoney(inv.grand_total)} strong />
        <Row label={t('billing.pdf.paid')} value={formatMoney(inv.paid_amount)} />
        <View style={styles.row}>
          <AppText variant="heading" style={{ flex: 1 }}>
            {t('billing.customers.balanceDue')}
          </AppText>
          <AppText
            testID="invoice-balance"
            variant="heading"
            style={inv.balance_due > 0 ? { color: colors.danger } : undefined}
          >
            {formatMoney(inv.balance_due)}
          </AppText>
        </View>
      </View>
      {inv.note ? <AppText variant="small">{inv.note}</AppText> : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {isActive && !walkIn && inv.balance_due > 0 ? (
          <Button
            testID="invoice-add-payment"
            label={t('billing.payments.add')}
            onPress={() => open({ kind: 'pay' })}
          />
        ) : null}
        <Button
          testID="invoice-download"
          variant="secondary"
          label={t('billing.pdf.download')}
          loading={busy === 'download'}
          disabled={!settings.data || busy !== null}
          onPress={() => void makePdf('download')}
        />
        <Button
          testID="invoice-share"
          variant="secondary"
          label={t('billing.pdf.share')}
          loading={busy === 'share'}
          disabled={!settings.data || busy !== null}
          onPress={() => void makePdf('share')}
        />
      </View>
      {settings.isError ? (
        <AppText variant="error">{t('billing.settingsUnavailable')}</AppText>
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      {saved ? (
        <AppText testID="invoice-downloaded" variant="muted">
          {saved}
        </AppText>
      ) : null}

      {panel?.kind === 'pay' ? (
        <PaymentSheet invoice={inv} onDone={() => setPanel(null)} onCancel={() => setPanel(null)} />
      ) : null}

      <AppText variant="heading">{t('billing.payments.title')}</AppText>
      {inv.payments.length === 0 ? (
        <AppText variant="muted">{t('billing.customers.noPayments')}</AppText>
      ) : null}
      {inv.payments.map((p) => (
        <View key={p.id} style={{ gap: spacing.sm }}>
          <View testID={`payment-${p.id}`} style={styles.box}>
            <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
              <AppText
                variant="heading"
                style={[{ flex: 1 }, p.voided ? { textDecorationLine: 'line-through' } : null]}
              >
                {formatMoney(p.amount)}
              </AppText>
              <AppText variant="small">{t(`billing.methods.${p.method}`)}</AppText>
            </View>
            <AppText variant="small">
              {[
                shortDate(p.paid_on, i18n.language),
                p.created_by_name ? t('billing.payments.by', { name: p.created_by_name }) : null,
                p.note,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {p.voided ? (
              <AppText variant="small" style={{ color: colors.danger }}>
                {[t('billing.payments.voided'), p.void_reason].filter(Boolean).join(': ')}
              </AppText>
            ) : null}
            {isActive && !walkIn && !p.voided ? (
              <Button
                testID={`payment-undo-${p.id}`}
                variant="link"
                label={t('billing.payments.undo')}
                onPress={() => open({ kind: 'void', paymentId: p.id })}
              />
            ) : null}
          </View>
          {panel?.kind === 'void' && panel.paymentId === p.id ? (
            <ReasonBox
              testID="void"
              title={t('billing.payments.undoTitle')}
              confirmLabel={t('billing.payments.undo')}
              loading={voidPayment.isPending}
              serverError={panelError}
              onConfirm={(reason) =>
                voidPayment.mutate(
                  { paymentId: p.id, reason },
                  { onSuccess: () => setPanel(null), onError: failed },
                )
              }
              onCancel={() => setPanel(null)}
            />
          ) : null}
        </View>
      ))}

      {canCancel ? (
        panel?.kind === 'cancel' ? (
          <ReasonBox
            testID="cancel"
            title={t('billing.invoices.cancelTitle')}
            hint={t(walkIn ? 'billing.invoices.cancelHintWalkIn' : 'billing.invoices.cancelHint')}
            confirmLabel={t('billing.invoices.cancel')}
            loading={cancel.isPending}
            serverError={panelError}
            onConfirm={(reason) =>
              cancel.mutate(
                { invoiceId: inv.id, reason },
                { onSuccess: () => setPanel(null), onError: failed },
              )
            }
            onCancel={() => setPanel(null)}
          />
        ) : (
          <Button
            testID="invoice-cancel"
            variant="link"
            label={t('billing.invoices.cancel')}
            onPress={() => open({ kind: 'cancel' })}
          />
        )
      ) : isActive ? (
        <AppText testID="invoice-cancel-hint" variant="small">
          {t('billing.invoices.cancelNeedsUndo')}
        </AppText>
      ) : null}
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant={strong ? 'heading' : undefined} style={{ flex: 1 }}>
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : undefined}>{value}</AppText>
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
  line: {
    gap: 2,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cancelled: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.danger,
  },
});
