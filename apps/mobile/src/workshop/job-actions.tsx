import { invoiceTotals, type TaxOptions } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { invoiceFileName } from '@/billing/invoice-file';
import { downloadInvoice, shareInvoice } from '@/billing/share-invoice';
import type { BillingSettings } from '@/billing/use-billing';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { spacing } from '@/theme/tokens';
import { DeliverSheet } from './deliver-sheet';
import { jobCardHtml } from './job-card-html';
import { estimateMessage, readyMessage } from './messages';
import type { JobDetail } from './use-workshop';
import { openWhatsApp } from './whatsapp';

/** Deliver into a bill, message the customer on WhatsApp, and share or download the job card PDF. */
export function JobActions({
  job,
  tax,
  settings,
}: {
  job: JobDetail;
  tax: TaxOptions;
  settings: BillingSettings;
}) {
  const { t } = useTranslation();
  const [delivering, setDelivering] = useState(false);
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const closed = job.status === 'delivered' || job.status === 'cancelled';
  const pending = job.lines.some((l) => !l.approval_id);
  const total = invoiceTotals(
    job.lines.map((l) => ({ qty: l.qty, rate: l.rate, discount: l.discount, gstRate: l.gst_rate })),
    tax,
  ).grandTotal;

  const whatsapp = async (text: string) => {
    setError(null);
    if (!(await openWhatsApp(job.customer_phone, text))) setError('workshop.job.noPhone');
  };

  const pdf = async (kind: 'share' | 'download') => {
    setError(null);
    setSaved(null);
    setBusy(kind);
    const fileName = invoiceFileName(job.number);
    try {
      const html = jobCardHtml(job, {
        business: {
          name: settings.name,
          address: settings.address,
          phone: settings.invoicePhone,
          gstin: settings.chargeGst ? settings.gstin : null,
        },
        tax,
        t,
      });
      if (kind === 'share') await shareInvoice(html, fileName);
      else {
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
    <View style={{ gap: spacing.sm }}>
      {!closed ? (
        job.lines.length === 0 || pending ? (
          <AppText testID="job-deliver-blocked" variant="small">
            {t(
              job.lines.length === 0
                ? 'workshop.job.deliverNoLines'
                : 'workshop.job.deliverBlocked',
            )}
          </AppText>
        ) : delivering ? (
          <DeliverSheet jobId={job.id} total={total} onCancel={() => setDelivering(false)} />
        ) : (
          <Button
            testID="job-deliver"
            label={t('workshop.job.deliver')}
            onPress={() => setDelivering(true)}
          />
        )
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {!closed && job.lines.length > 0 ? (
          <Button
            testID="job-send-estimate"
            variant="secondary"
            label={t('workshop.job.sendEstimate')}
            onPress={() => void whatsapp(estimateMessage(t, job, settings.name, tax))}
          />
        ) : null}
        {job.status === 'ready' ? (
          <Button
            testID="job-send-ready"
            variant="secondary"
            label={t('workshop.job.sendReady')}
            onPress={() => void whatsapp(readyMessage(t, job, settings.name, tax))}
          />
        ) : null}
        <Button
          testID="job-share-pdf"
          variant="secondary"
          label={t('workshop.job.sharePdf')}
          loading={busy === 'share'}
          onPress={() => void pdf('share')}
        />
        <Button
          testID="job-download-pdf"
          variant="secondary"
          label={t('workshop.job.downloadPdf')}
          loading={busy === 'download'}
          onPress={() => void pdf('download')}
        />
      </View>
      {saved ? <AppText variant="small">{saved}</AppText> : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
    </View>
  );
}
