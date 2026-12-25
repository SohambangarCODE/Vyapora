import { formatMoney } from '@vyapora/payroll';
import { APPROVAL_METHODS, approvalSchema, type ApprovalMethod } from '@vyapora/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipGroup } from '@/components/chip-group';
import { TextField } from '@/components/text-field';
import { colors, radius, spacing } from '@/theme/tokens';
import { useApproveEstimate } from './use-workshop';

/** Write down the customer's OK for the extra work: how they agreed and who agreed. */
export function ApprovalSheet({
  jobId,
  amount,
  customerName,
  onDone,
}: {
  jobId: string;
  amount: number;
  customerName: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const approve = useApproveEstimate();
  const [method, setMethod] = useState<ApprovalMethod>('phone');
  const [by, setBy] = useState(customerName);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const parsed = approvalSchema.safeParse({ method, approvedBy: by, note });
    if (!parsed.success)
      return setError(by.trim() ? 'billing.tooLong' : 'workshop.job.needApprovedBy');
    setError(null);
    approve.mutate(
      {
        jobId,
        method: parsed.data.method,
        approvedBy: parsed.data.approvedBy,
        note: parsed.data.note ?? null,
      },
      { onSuccess: onDone, onError: (e) => setError(mapRpcError(e)) },
    );
  };

  return (
    <View style={styles.box}>
      <AppText variant="heading">
        {t('workshop.job.approveTitle', { amount: formatMoney(amount) })}
      </AppText>
      <AppText variant="small">{t('workshop.job.approveHint')}</AppText>
      <AppText variant="small">{t('workshop.job.method')}</AppText>
      <ChipGroup
        testID="approval-method"
        options={APPROVAL_METHODS.map((m) => ({ value: m, label: t(`workshop.methods.${m}`) }))}
        value={method}
        onChange={setMethod}
      />
      <TextField
        testID="approval-by"
        label={t('workshop.job.approvedBy')}
        value={by}
        onChangeText={setBy}
      />
      <TextField
        testID="approval-note"
        label={t('workshop.job.approvalNote')}
        value={note}
        onChangeText={setNote}
      />
      {error ? <AppText variant="error">{t(error)}</AppText> : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button
          testID="approval-save"
          label={t('workshop.job.saveApproval')}
          loading={approve.isPending}
          onPress={save}
        />
        <Button variant="link" label={t('common.cancel')} onPress={onDone} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
});
