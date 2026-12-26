import { formatMoney } from '@vyapora/payroll';
import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { spacing } from '@/theme/tokens';
import { fullDate } from '@/workshop/format';
import { Card } from './card';
import { monthLabel } from './format';
import { useReceipts } from './use-tuition';

const shift = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Receipts month by month, with the month's total collected (cancelled ones shown but not counted). */
export function ReceiptsScreen() {
  const { t, i18n } = useTranslation();
  const active = useActiveBusiness();
  const thisMonth = toLocalDateString(new Date()).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const receipts = useReceipts(active?.id, month);
  const rows = receipts.data ?? [];
  const live = rows.filter((r) => r.status === 'active');
  const total = live.reduce((s, r) => s + r.amount, 0);
  return (
    <Screen onRefresh={() => void receipts.refetch()} refreshing={receipts.isRefetching}>
      <AppText variant="title">{t('tuition.receipt.listTitle')}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Button testID="receipts-prev" variant="secondary" label="‹" onPress={() => setMonth(shift(month, -1))} />
        <AppText variant="heading">{monthLabel(`${month}-01`, i18n.language)}</AppText>
        <Button testID="receipts-next" variant="secondary" label="›" disabled={month >= thisMonth} onPress={() => setMonth(shift(month, 1))} />
      </View>
      <AppText testID="receipts-total">{t('tuition.receipt.monthTotal', { count: live.length, amount: formatMoney(total) })}</AppText>
      {receipts.isError ? <AppText variant="error">{t(mapRpcError(receipts.error))}</AppText> : null}
      {receipts.data && rows.length === 0 ? <AppText variant="muted">{t('tuition.receipt.empty')}</AppText> : null}
      {rows.map((r) => (
        <Card key={r.id} testID={`receipt-row-${r.id}`} onPress={() => router.push(`/m/tuition/receipts/${r.id}`)}>
          <AppText>
            {r.number} · {r.student_name}
          </AppText>
          <AppText variant="small">
            {[formatMoney(r.amount), fullDate(r.paid_on, i18n.language), t(`billing.methods.${r.method}`), r.status === 'cancelled' ? t('tuition.receipt.cancelledBadge') : null]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </Card>
      ))}
    </Screen>
  );
}
