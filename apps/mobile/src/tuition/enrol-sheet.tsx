import { formatMoney } from '@vyapora/payroll';
import { FEE_PLANS, enrolSchema, splitInstalments, toLocalDateString, type FeePlan } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { TextField } from '@/components/text-field';
import { Card } from './card';
import { useBatches, useEnrol } from './use-tuition';

/** Put a student in a batch: from when, and how they pay (monthly, course fee in instalments, or free). */
export function EnrolSheet({
  businessId,
  studentId,
  exclude,
  onDone,
}: {
  businessId: string;
  studentId: string;
  /** Batches the student is already in. */
  exclude: string[];
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const batches = useBatches(businessId);
  const enrol = useEnrol();
  const options = (batches.data ?? []).filter((b) => !exclude.includes(b.id));
  const [batchId, setBatchId] = useState<string | undefined>();
  const [startsOn, setStartsOn] = useState(toLocalDateString(new Date()));
  const [plan, setPlan] = useState<FeePlan>('monthly');
  const [amount, setAmount] = useState('');
  const [instalments, setInstalments] = useState('');
  const [error, setError] = useState<string | null>(null);

  const pickBatch = (id: string) => {
    setBatchId(id);
    const fee = options.find((b) => b.id === id)?.monthly_fee;
    if (fee !== null && fee !== undefined && plan === 'monthly') setAmount(String(fee));
  };
  // The batch's monthly fee only fits the monthly plan; for a course fee start from an empty box.
  const changePlan = (p: FeePlan) => {
    setPlan(p);
    const fee = options.find((b) => b.id === batchId)?.monthly_fee;
    if (p === 'monthly' && !amount && fee !== null && fee !== undefined) setAmount(String(fee));
    else if (p !== 'monthly' && fee !== null && fee !== undefined && amount === String(fee)) setAmount('');
  };
  const n = Number(instalments);
  const preview =
    plan === 'course' && Number(amount) > 0 && Number.isInteger(n) && n >= 1 && n <= 24
      ? splitInstalments(Number(amount), n)
      : null;

  const save = () => {
    if (!batchId) return setError('tuition.enrol.needBatch');
    const parsed = enrolSchema.safeParse({ batchId, startsOn, plan, amount, instalments });
    if (!parsed.success) {
      const f = parsed.error.issues[0]?.path[0];
      return setError(f === 'instalments' ? (Number(amount) > 0 ? 'tuition.enrol.invalidInstalments' : 'tuition.enrol.invalidAmount') : 'tuition.enrol.invalidAmount');
    }
    setError(null);
    enrol.mutate({ studentId, values: parsed.data }, { onSuccess: onDone, onError: (e) => setError(mapRpcError(e)) });
  };

  return (
    <Card testID="enrol-sheet">
      <AppText variant="heading">{t('tuition.enrol.title')}</AppText>
      {batches.data && options.length === 0 ? <AppText variant="muted">{t('tuition.enrol.noBatches')}</AppText> : null}
      <ChipGroup testID="enrol-batch" options={options.map((b) => ({ value: b.id, label: b.name }))} value={batchId} onChange={pickBatch} />
      <DateField testID="enrol-start" label={t('tuition.enrol.startsOn')} value={startsOn} onChange={setStartsOn} />
      <AppText variant="small">{t('tuition.enrol.plan')}</AppText>
      <ChipGroup testID="enrol-plan" options={FEE_PLANS.map((p) => ({ value: p, label: t(`tuition.plans.${p}`) }))} value={plan} onChange={changePlan} />
      {plan !== 'free' ? (
        <TextField
          testID="enrol-amount"
          label={t(plan === 'course' ? 'tuition.enrol.amountCourse' : 'tuition.enrol.amountMonthly')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
        />
      ) : null}
      {plan === 'course' ? (
        <TextField testID="enrol-instalments" label={t('tuition.enrol.instalments')} value={instalments} onChangeText={setInstalments} keyboardType="number-pad" />
      ) : null}
      {preview ? (
        <AppText variant="small" testID="enrol-preview">
          {preview.every((x) => x === preview[0])
            ? t('tuition.enrol.preview', { count: preview.length, amount: formatMoney(preview[0]!) })
            : t('tuition.enrol.previewLast', { count: preview.length - 1, amount: formatMoney(preview[0]!), last: formatMoney(preview[preview.length - 1]!) })}
        </AppText>
      ) : null}
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <Button testID="enrol-save" label={t('tuition.enrol.save')} loading={enrol.isPending} onPress={save} />
      <Button variant="link" label={t('common.cancel')} onPress={onDone} />
    </Card>
  );
}
