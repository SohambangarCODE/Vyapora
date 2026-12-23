import { formatMoney } from '@vyapora/payroll';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { NotePrompt } from '@/attendance/note-prompt';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, radius, spacing } from '@/theme/tokens';
import { RepaymentForm } from './repayment-form';
import { useAdvances, useVoidAdvance, type Advance } from './use-advances';

/**
 * One person's advances with every recovery and repayment, plus repay and void.
 * `readOnly` is the worker's own view: same history, no actions.
 */
export function AdvancesList({
  staffId,
  readOnly = false,
}: {
  staffId: string;
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const advances = useAdvances(staffId);
  const voidAdvance = useVoidAdvance();
  const [repaying, setRepaying] = useState(false);
  const [voiding, setVoiding] = useState<Advance | null>(null);
  const [voidError, setVoidError] = useState<string | null>(null);

  const list = advances.data ?? [];
  const balance = list.reduce((sum, a) => sum + Math.round(a.outstanding * 100), 0) / 100;

  return (
    <Screen>
      <AppText variant="title">{t(readOnly ? 'advances.mine' : 'advances.title')}</AppText>
      {advances.isError ? (
        <AppText variant="error">{t(mapRpcError(advances.error))}</AppText>
      ) : null}
      {advances.data ? (
        <AppText testID="advances-balance" variant="heading">
          {t('advances.balance', { amount: formatMoney(balance) })}
        </AppText>
      ) : null}
      {balance > 0 && !readOnly ? (
        <Button
          testID="record-repayment"
          variant="secondary"
          label={t('advances.repay')}
          onPress={() => setRepaying(true)}
        />
      ) : null}
      {advances.data && list.length === 0 ? (
        <AppText variant="muted">{t('advances.none')}</AppText>
      ) : null}
      {list.map((a) => (
        <View key={a.id} testID={`advance-${a.id}`} style={styles.card}>
          <AppText variant="heading">
            {formatMoney(a.amount)} · {a.given_on}
          </AppText>
          <AppText variant="small">
            {t(`payroll.paidVia.${a.paid_via}`)} · {t(`advances.${a.recovery_mode}`)}
            {a.instalment_amount ? ` · ${formatMoney(Number(a.instalment_amount))}` : ''} ·{' '}
            {t(`advances.status.${a.status}`)}
          </AppText>
          {a.note ? <AppText variant="small">{a.note}</AppText> : null}
          {a.status === 'void' && a.void_reason ? (
            <AppText variant="small">{a.void_reason}</AppText>
          ) : null}
          {a.status !== 'void' ? (
            <AppText>{t('advances.outstanding', { amount: formatMoney(a.outstanding) })}</AppText>
          ) : null}
          {a.advance_transactions.map((tx) => (
            <AppText key={tx.id} variant="small">
              {tx.on_date} · {t(`advances.tx.${tx.kind}`)} · {formatMoney(Number(tx.amount))}
            </AppText>
          ))}
          {a.status === 'active' && !a.hasRecoveries && !readOnly ? (
            <Button
              testID={`void-${a.id}`}
              variant="link"
              label={t('advances.void')}
              onPress={() => setVoiding(a)}
            />
          ) : null}
        </View>
      ))}
      {repaying ? <RepaymentForm staffId={staffId} onClose={() => setRepaying(false)} /> : null}
      {voiding ? (
        <NotePrompt
          title={t('advances.voidTitle')}
          saving={voidAdvance.isPending}
          error={voidError ? t(voidError) : null}
          onCancel={() => {
            setVoiding(null);
            setVoidError(null);
          }}
          onSave={(reason) =>
            voidAdvance.mutate(
              { advanceId: voiding.id, reason },
              { onSuccess: () => setVoiding(null), onError: (e) => setVoidError(mapRpcError(e)) },
            )
          }
        >
          <AppText variant="small">{t('advances.voidBody')}</AppText>
        </NotePrompt>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
