import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { colors, spacing } from '@/theme/tokens';
import { fullDate } from '@/workshop/format';
import { openWhatsApp } from '@/workshop/whatsapp';
import { Card } from './card';
import { monthLabel } from './format';
import { feeReminderText } from './messages';
import { useFeeDues, useMarkReminded, type DueStudent } from './use-tuition';

/** Who owes fees today, oldest first: a polite WhatsApp reminder to the parent, or collect now. */
export function FeeDuesScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const dues = useFeeDues(active?.id);
  const reminded = useMarkReminded();
  const [error, setError] = useState<string | null>(null);
  const rows = dues.data ?? [];
  const total = rows.reduce((s, r) => s + Number(r.balance), 0);

  const remind = async (r: DueStudent) => {
    setError(null);
    const ok = await openWhatsApp(
      r.guardian_phone,
      feeReminderText(
        { parent: r.guardian_name, student: r.name, business: active?.name ?? '', amount: Number(r.balance), periods: r.periods },
        t,
        i18n.language,
      ),
    );
    if (!ok) return setError(t('tuition.dues.noPhoneFor', { name: r.name }));
    reminded.mutate({ studentId: r.student_id });
  };

  return (
    <Screen onRefresh={() => void dues.refetch()} refreshing={dues.isRefetching}>
      <AppText variant="title">{t('tuition.dues.title')}</AppText>
      {rows.length > 0 ? (
        <AppText testID="dues-total" style={{ color: colors.danger }}>
          {t('tuition.dues.total', { amount: formatMoney(total), count: rows.length })}
        </AppText>
      ) : null}
      {dues.isError ? <AppText variant="error">{t(mapRpcError(dues.error))}</AppText> : null}
      {dues.data && rows.length === 0 ? <AppText variant="muted">{t('tuition.dues.empty')}</AppText> : null}
      {error ? <AppText variant="error">{error}</AppText> : null}
      {rows.map((r) => (
        <Card key={r.student_id} testID={`dues-row-${r.student_id}`}>
          <AppText variant="heading">
            {r.name} · {formatMoney(Number(r.balance))}
          </AppText>
          <AppText variant="small">
            {[r.class_label, r.periods.map((p) => monthLabel(p, i18n.language)).join(', ')].filter(Boolean).join(' · ')}
          </AppText>
          <AppText variant="small" style={{ color: colors.danger }}>
            {t('tuition.dues.since', { date: fullDate(r.oldest_due_on, i18n.language) })}
          </AppText>
          {r.reminded_on ? <AppText variant="small">{t('tuition.dues.reminded', { date: fullDate(r.reminded_on, i18n.language) })}</AppText> : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Button testID={`dues-remind-${r.student_id}`} variant="secondary" label={t('tuition.dues.remind')} onPress={() => void remind(r)} />
            <Button testID={`dues-collect-${r.student_id}`} variant="secondary" label={t('tuition.dues.collect')} onPress={() => router.push(`/m/tuition/students/${r.student_id}/collect`)} />
          </View>
        </Card>
      ))}
    </Screen>
  );
}
