import { formatMoney } from '@vyapora/payroll';
import { adjustDueSchema } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { Card } from './card';
import { useAdjustDue, type FeeDue } from './use-tuition';

/** Change one month's fee (a discount, a waiver at 0, a correction) with a reason. */
export function AdjustSheet({ due, onDone }: { due: FeeDue; onDone: () => void }) {
  const { t } = useTranslation();
  const adjust = useAdjustDue();
  const [amount, setAmount] = useState(String(due.amount));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const parsed = adjustDueSchema.safeParse({ amount, reason });
    if (!parsed.success) return setError(parsed.error.issues[0]?.path[0] === 'reason' ? 'tuition.adjust.needReason' : 'tuition.enrol.invalidAmount');
    if (parsed.data.amount < due.paid) return setError('errors.belowPaid');
    setError(null);
    adjust.mutate({ dueId: due.id, values: parsed.data }, { onSuccess: onDone, onError: (e) => setError(mapRpcError(e)) });
  };

  return (
    <Card testID="adjust-sheet">
      <AppText variant="heading">{t('tuition.adjust.title')}</AppText>
      <AppText variant="small">{t('tuition.adjust.hint', { paid: formatMoney(due.paid) })}</AppText>
      <TextField testID="adjust-amount" label={t('tuition.adjust.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <TextField testID="adjust-reason" label={t('tuition.adjust.reason')} value={reason} onChangeText={setReason} />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button testID="adjust-save" label={t('common.save')} loading={adjust.isPending} onPress={save} />
      <Button variant="link" label={t('common.cancel')} onPress={onDone} />
    </Card>
  );
}
