import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { downloadInvoice, shareInvoice } from '@/billing/share-invoice';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, spacing } from '@/theme/tokens';
import { fullDate } from '@/workshop/format';
import { openWhatsApp } from '@/workshop/whatsapp';
import { Card } from './card';
import { monthLabel } from './format';
import { receiptText } from './messages';
import { receiptHtml } from './receipt-html';
import { useCancelReceipt, useReceipt } from './use-tuition';

const fileName = (number: string) => `${number.replace(/\//g, '-')}.pdf`;

/** A fee receipt: what it paid, share or download the PDF, WhatsApp the parent, or cancel it with a reason. */
export function ReceiptScreen({ receiptId }: { receiptId: string }) {
  const { t, i18n } = useTranslation();
  const receipt = useReceipt(receiptId);
  const cancel = useCancelReceipt();
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const lang = i18n.language;

  if (!receipt.data) {
    return (
      <Screen>
        {receipt.isError ? <AppText variant="error">{t(mapRpcError(receipt.error))}</AppText> : <AppText variant="muted">{t('common.loading')}</AppText>}
      </Screen>
    );
  }
  const r = receipt.data;
  const cancelled = r.status === 'cancelled';

  const pdf = async (kind: 'share' | 'download') => {
    setBusy(kind);
    setError(null);
    setMessage(null);
    try {
      const html = receiptHtml(r, t);
      if (kind === 'share') await shareInvoice(html, fileName(r.number));
      else {
        const result = await downloadInvoice(html, fileName(r.number));
        if (result === 'saved') setMessage(t('billing.pdf.saved', { name: fileName(r.number) }));
        if (result === 'cancelled') setMessage(t('billing.pdf.notSaved'));
      }
    } catch {
      setError('billing.pdf.shareFailed');
    } finally {
      setBusy(null);
    }
  };

  const whatsapp = async () => {
    setError(null);
    const ok = await openWhatsApp(
      r.guardian_phone,
      receiptText({ parent: r.guardian_name, student: r.student_name, business: r.biz_name, amount: r.amount, date: r.paid_on, number: r.number }, t, lang),
    );
    if (!ok) setError('tuition.student.noPhone');
  };

  return (
    <Screen>
      <AppText variant="small">{t('tuition.receipt.title')}</AppText>
      <AppText variant="title">{r.number}</AppText>
      {cancelled ? (
        <Card tone="danger" testID="receipt-cancelled">
          <AppText style={{ color: colors.danger }}>{t('tuition.receipt.cancelled')}</AppText>
          {r.cancel_reason ? <AppText variant="small">{r.cancel_reason}</AppText> : null}
        </Card>
      ) : null}
      <Card>
        <AppText variant="heading">{r.student_name}</AppText>
        {r.class_label ? <AppText variant="small">{r.class_label}</AppText> : null}
        {r.guardian_name || r.guardian_phone ? (
          <AppText variant="small">{t('tuition.student.parentLine', { value: [r.guardian_name, r.guardian_phone].filter(Boolean).join(' · ') })}</AppText>
        ) : null}
      </Card>
      <Card>
        {r.lines.map((l, i) => (
          <AppText key={i}>
            {monthLabel(l.period, lang)} · {l.batch_name} · {formatMoney(l.amount)}
          </AppText>
        ))}
        <AppText variant="heading" testID="receipt-total">{t('tuition.receipt.total', { amount: formatMoney(r.amount) })}</AppText>
        <AppText variant="small">
          {fullDate(r.paid_on, lang)} · {t('tuition.receipt.paidBy', { method: t(`billing.methods.${r.method}`) })}
        </AppText>
        {r.note ? <AppText variant="small">{t('tuition.receipt.note', { note: r.note })}</AppText> : null}
      </Card>
      <View style={{ gap: spacing.sm }}>
        {!cancelled ? <Button testID="receipt-whatsapp" label={t('tuition.receipt.whatsapp')} onPress={() => void whatsapp()} /> : null}
        <Button testID="receipt-share" variant="secondary" label={t('billing.pdf.share')} loading={busy === 'share'} onPress={() => void pdf('share')} />
        <Button testID="receipt-download" variant="secondary" label={t('billing.pdf.download')} loading={busy === 'download'} onPress={() => void pdf('download')} />
      </View>
      {message ? <AppText variant="small">{message}</AppText> : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button testID="receipt-student" variant="link" label={t('tuition.receipt.openStudent')} onPress={() => router.push(`/m/tuition/students/${r.student_id}`)} />
      {!cancelled && !cancelling ? (
        <Button testID="receipt-cancel" variant="link" label={t('tuition.receipt.cancel')} onPress={() => setCancelling(true)} />
      ) : null}
      {cancelling ? (
        <Card>
          <AppText variant="heading">{t('tuition.receipt.cancelTitle')}</AppText>
          <AppText variant="small">{t('tuition.receipt.cancelHint')}</AppText>
          <TextField testID="receipt-cancel-reason" label={t('tuition.receipt.reason')} value={reason} onChangeText={setReason} />
          <Button
            testID="receipt-cancel-confirm"
            label={t('tuition.receipt.cancel')}
            loading={cancel.isPending}
            onPress={() => {
              setError(null);
              if (!reason.trim()) return setError('tuition.receipt.needReason');
              cancel.mutate({ receiptId: r.id, reason: reason.trim() }, { onSuccess: () => setCancelling(false), onError: (e) => setError(mapRpcError(e)) });
            }}
          />
          <Button variant="link" label={t('common.cancel')} onPress={() => setCancelling(false)} />
        </Card>
      ) : null}
    </Screen>
  );
}
