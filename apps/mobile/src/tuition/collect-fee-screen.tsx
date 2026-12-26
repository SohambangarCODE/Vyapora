import { formatMoney } from '@vyapora/payroll';
import { PAYMENT_METHODS, collectFeeSchema, toLocalDateString, type PaymentMethod } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { DateField } from '@/components/date-field';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { fullDate } from '@/workshop/format';
import { monthLabel } from './format';
import { useCollectFee, useStudent, type StudentDetail } from './use-tuition';

/** Take a fee payment: tick the months it pays (all due ones to start), amount, how, when; opens the receipt. */
export function CollectFeeScreen({ studentId }: { studentId: string }) {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const student = useStudent(active?.id, studentId);
  if (!student.data || !active) {
    return (
      <Screen>
        {student.isError ? <AppText variant="error">{t(mapRpcError(student.error))}</AppText> : <AppText variant="muted">{t('common.loading')}</AppText>}
      </Screen>
    );
  }
  return <CollectForm businessId={active.id} student={student.data} />;
}

function CollectForm({ businessId, student }: { businessId: string; student: StudentDetail }) {
  const { t, i18n } = useTranslation();
  const collect = useCollectFee();
  const today = toLocalDateString(new Date());
  const open = student.dues.filter((d) => d.paid < d.amount);
  const batchName = new Map(student.enrollments.map((e) => [e.id, e.batch?.name ?? '']));
  // Start with every due already payable ticked, and the amount set to their total.
  const [picked, setPicked] = useState<string[]>(() => open.filter((d) => d.due_on <= today).map((d) => d.id));
  const [amount, setAmount] = useState(() => String(sum(open.filter((d) => d.due_on <= today))));
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const chosen = open.filter((d) => picked.includes(d.id));
  const chosenTotal = sum(chosen);
  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(next);
    setAmount(String(sum(open.filter((d) => next.includes(d.id)))));
  };

  const save = () => {
    if (collect.isPending) return;
    const parsed = collectFeeSchema.safeParse({ amount, method, paidOn, note, dueIds: picked });
    if (!parsed.success || chosen.length === 0) return setError(chosen.length === 0 ? 'tuition.collect.pickOne' : 'tuition.collect.invalidAmount');
    if (parsed.data.amount > chosenTotal + 0.001) return setError('tuition.collect.tooMuch');
    setError(null);
    collect.mutate(
      { businessId, studentId: student.id, values: parsed.data },
      { onSuccess: (id) => router.replace(`/m/tuition/receipts/${id}`), onError: (e) => setError(mapRpcError(e)) },
    );
  };

  return (
    <Screen>
      <AppText variant="title">{t('tuition.collect.title')}</AppText>
      <AppText>{t('tuition.collect.from', { name: student.name })}</AppText>
      {open.length === 0 ? <AppText variant="muted">{t('tuition.collect.nothingDue')}</AppText> : <AppText variant="small">{t('tuition.collect.choose')}</AppText>}
      {open.map((d) => {
        const on = picked.includes(d.id);
        return (
          <Pressable
            key={d.id}
            testID={`collect-due-${d.id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            onPress={() => toggle(d.id)}
            style={[styles.due, on && styles.dueOn]}
          >
            <AppText>
              {on ? '☑' : '☐'} {monthLabel(d.period, i18n.language)} · {batchName.get(d.enrollment_id)} · {formatMoney(d.amount - d.paid)}
            </AppText>
            <AppText variant="small">{t('tuition.student.dueOn', { date: fullDate(d.due_on, i18n.language) })}</AppText>
          </Pressable>
        );
      })}
      {open.length > 0 ? (
        <>
          <AppText testID="collect-selected">{t('tuition.collect.selected', { amount: formatMoney(chosenTotal) })}</AppText>
          <TextField testID="collect-amount" label={t('tuition.collect.amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
          <AppText variant="small">{t('tuition.collect.method')}</AppText>
          <ChipGroup testID="collect-method" options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`billing.methods.${m}`) }))} value={method} onChange={setMethod} />
          <DateField testID="collect-date" label={t('tuition.collect.paidOn')} value={paidOn} onChange={setPaidOn} />
          <TextField testID="collect-note" label={t('tuition.collect.note')} value={note} onChangeText={setNote} />
          {error ? <AppText variant="error">{t(error, { amount: formatMoney(chosenTotal) })}</AppText> : null}
          <Button testID="collect-save" label={t('tuition.collect.save')} loading={collect.isPending} onPress={save} />
        </>
      ) : null}
      <Button variant="link" label={t('common.cancel')} onPress={() => router.back()} />
    </Screen>
  );
}

const sum = (dues: { amount: number; paid: number }[]) => Math.round(dues.reduce((s, d) => s + d.amount - d.paid, 0) * 100) / 100;

const styles = StyleSheet.create({
  due: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dueOn: { borderColor: colors.primary },
});
