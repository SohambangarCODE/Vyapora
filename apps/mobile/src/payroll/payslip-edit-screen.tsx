import { EARNING_CODES, formatMoney, totals, type PayLine } from '@vyapora/payroll';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { NotePrompt } from '@/attendance/note-prompt';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useAdvanceBalances, useCanPayroll } from './use-advances';
import { monthLabel, usePayrollRun, useSaveEditedPayslip } from './use-payroll';

const toPaise = (v: number) => Math.round(v * 100);

/** One person's draft payslip: their advance balance, every line, and hand edits (each with a reason). */
export function PayslipEditScreen({ month, staffId }: { month: string; staffId: string }) {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const canPayroll = useCanPayroll();
  const run = usePayrollRun(active?.id, month);
  const balances = useAdvanceBalances(active?.id, canPayroll);
  const save = useSaveEditedPayslip(active?.id ?? '', month);
  // Position of the line being edited: a payslip can hold several fines or bonuses.
  const [editing, setEditing] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  const payslip = run.data?.payslips.find((p) => p.staff_id === staffId);
  if (!run.data || !payslip) {
    return (
      <Screen>
        {run.isError ? (
          <AppText variant="error">{t(mapRpcError(run.error))}</AppText>
        ) : (
          <AppText variant="muted">{t('common.loading')}</AppText>
        )}
      </Screen>
    );
  }

  const outstanding = balances.data?.get(staffId)?.outstanding ?? 0;
  const draft = run.data.status === 'draft';
  // Manual-recovery advances have no line until someone sets one, so offer it whenever money is owed.
  const lines: PayLine[] =
    outstanding > 0 && !payslip.breakdown.lines.some((l) => l.code === 'advance')
      ? [...payslip.breakdown.lines, { code: 'advance', amount: 0, note: null }]
      : payslip.breakdown.lines;
  const sum = totals(payslip.breakdown.lines);

  const editingLine = editing === null ? null : lines[editing];
  /** "fine" for the first fine, "fine-2" for the second, and so on. */
  const lineId = (index: number) => {
    const code = lines[index]!.code;
    const n = lines.slice(0, index + 1).filter((l) => l.code === code).length;
    return n === 1 ? code : `${code}-${n}`;
  };

  const startEdit = (line: PayLine, index: number) => {
    setError(null);
    setAmount(String(line.amount));
    setEditing(index);
  };

  const saveEdit = (note: string) => {
    const value = Number(amount);
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      Math.abs(value * 100 - Math.round(value * 100)) > 1e-6
    ) {
      setError('advances.invalidAmount');
      return;
    }
    if (editingLine?.code === 'advance' && toPaise(value) > toPaise(outstanding)) {
      setError('errors.advanceRecoveryTooHigh');
      return;
    }
    const next: PayLine[] = lines
      .map((l, i) => (i === editing ? { code: l.code, amount: value, note, edited: true } : l))
      .filter((l) => l.code === 'base' || l.amount > 0 || l.edited);
    if (totals(next).net < 0) {
      setError('errors.payslipNegative');
      return;
    }
    save.mutate(
      { run: run.data!, staffId, lines: next },
      { onSuccess: () => setEditing(null), onError: (e) => setError(mapRpcError(e)) },
    );
  };

  return (
    <Screen>
      <AppText variant="title">{payslip.staff?.name ?? ''}</AppText>
      <AppText variant="muted">{monthLabel(month, i18n.language)}</AppText>
      {outstanding > 0 ? (
        <AppText testID="payslip-advance-balance" variant="heading">
          {t('payroll.advanceBalance', { amount: formatMoney(outstanding) })}
        </AppText>
      ) : null}
      <View style={styles.card}>
        {lines.map((l, index) => (
          <View key={index} testID={`line-${lineId(index)}`} style={styles.line}>
            <View style={{ flex: 1 }}>
              <AppText>
                {EARNING_CODES.includes(l.code) ? '' : '− '}
                {t(`payroll.lines.${l.code}`)}
              </AppText>
              {l.note ? <AppText variant="small">{l.note}</AppText> : null}
              {l.edited ? <AppText variant="small">{t('payroll.edited')}</AppText> : null}
            </View>
            <AppText>{formatMoney(l.amount)}</AppText>
            {draft ? (
              <Button
                testID={`edit-${lineId(index)}`}
                variant="link"
                label={t('payroll.editLine')}
                onPress={() => startEdit(l, index)}
              />
            ) : null}
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <AppText testID="payslip-gross">
          {t('payroll.gross')}: {formatMoney(sum.gross)}
        </AppText>
        <AppText testID="payslip-deductions">
          {t('payroll.deductions')}: {formatMoney(sum.deductions)}
        </AppText>
        <AppText testID="payslip-net" variant="heading">
          {t('payroll.net')}: {formatMoney(sum.net)}
        </AppText>
      </View>
      {error && editing === null ? <AppText variant="error">{t(error)}</AppText> : null}
      {editing !== null ? (
        <NotePrompt
          title={`${t('payroll.editLine')} · ${t(`payroll.lines.${editingLine?.code}`)}`}
          canSave={amount.trim() !== ''}
          saving={save.isPending}
          error={error ? t(error) : null}
          onCancel={() => {
            setEditing(null);
            setError(null);
          }}
          onSave={saveEdit}
        >
          <TextField
            testID="line-amount"
            label={t('advances.amount')}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <AppText variant="small">{t('payroll.lineNote')}</AppText>
        </NotePrompt>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
