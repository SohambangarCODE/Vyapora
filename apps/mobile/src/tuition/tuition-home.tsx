import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mapRpcError } from '@/business/map-rpc-error';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';
import { DayBatches } from './day-batches';
import { useMyBatches, useTuitionToday } from './use-tuition';

/** The Tuition tab: teachers see their batches today; owners and managers the day plus every tuition tool. */
export function TuitionHome() {
  const active = useActiveBusiness();
  return active?.role === 'staff' ? <MyBatchesScreen /> : <TuitionHub />;
}

export function MyBatchesScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const mine = useMyBatches(active?.id);
  return (
    <Screen onRefresh={() => void mine.refetch()} refreshing={mine.isRefetching}>
      <AppText variant="title">{t('tuition.mine.title')}</AppText>
      {mine.isError ? <AppText variant="error">{t(mapRpcError(mine.error))}</AppText> : null}
      {mine.data && mine.data.length === 0 ? <AppText variant="muted">{t('tuition.mine.empty')}</AppText> : null}
      <DayBatches batches={mine.data ?? []} />
    </Screen>
  );
}

function TuitionHub() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const today = useTuitionToday(active?.id);
  const d = today.data;
  return (
    <Screen onRefresh={() => void today.refetch()} refreshing={today.isRefetching}>
      <AppText variant="title">{t('tuition.title')}</AppText>
      {today.isError ? <AppText variant="error">{t(mapRpcError(today.error))}</AppText> : null}
      {d ? (
        <AppText testID="tuition-hub-fees">
          {t('tuition.hub.fees', { due: formatMoney(Number(d.due_total)), count: d.due_students, collected: formatMoney(Number(d.collected_month)) })}
        </AppText>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Button testID="tuition-students" variant="secondary" label={t('tuition.hub.students')} onPress={() => router.push('/m/tuition/students')} />
        <Button testID="tuition-batches" variant="secondary" label={t('tuition.hub.batches')} onPress={() => router.push('/m/tuition/batches')} />
        <Button testID="tuition-dues" variant="secondary" label={t('tuition.hub.dues')} onPress={() => router.push('/m/tuition/dues')} />
        <Button testID="tuition-receipts" variant="secondary" label={t('tuition.hub.receipts')} onPress={() => router.push('/m/tuition/receipts')} />
      </View>
      <AppText variant="heading">{t('tuition.hub.today')}</AppText>
      {d?.holiday ? <AppText>{t('tuition.hub.holiday', { name: d.holiday })}</AppText> : null}
      {d && d.batches.length === 0 ? <AppText variant="muted">{t('tuition.hub.noBatchesToday')}</AppText> : null}
      <DayBatches batches={d?.batches ?? []} showTeacher />
      {active?.role === 'owner' ? <DueDaySetting businessId={active.id} /> : null}
    </Screen>
  );
}

/** The day of the month monthly fees fall due (the 10th until the owner picks one). */
function DueDaySetting({ businessId }: { businessId: string }) {
  const current = useQuery({
    queryKey: ['tuition', businessId, 'settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tuition_settings').select('fee_due_day').eq('business_id', businessId).maybeSingle();
      if (error) throw Object.assign(new Error(error.message), error);
      return data?.fee_due_day ?? 10;
    },
  });
  if (current.data === undefined) return null;
  return <DueDayForm businessId={businessId} initial={current.data} />;
}

function DueDayForm({ businessId, initial }: { businessId: string; initial: number }) {
  const { t } = useTranslation();
  const [day, setDay] = useState(String(initial));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | string>('idle');
  const save = async () => {
    const n = Number(day);
    if (!Number.isInteger(n) || n < 1 || n > 28) return setState('tuition.settings.invalid');
    setState('saving');
    const { error } = await supabase.rpc('save_tuition_settings', { p_business_id: businessId, p_fee_due_day: n });
    setState(error ? mapRpcError(error) : 'saved');
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="heading">{t('tuition.settings.title')}</AppText>
      <TextField testID="tuition-due-day" label={t('tuition.settings.dueDay')} value={day} onChangeText={setDay} keyboardType="number-pad" placeholder="10" />
      <Button testID="tuition-due-day-save" variant="secondary" label={t('common.save')} loading={state === 'saving'} onPress={() => void save()} />
      {state === 'saved' ? <AppText variant="small">{t('tuition.settings.saved')}</AppText> : null}
      {state !== 'idle' && state !== 'saving' && state !== 'saved' ? <AppText variant="error">{t(state)}</AppText> : null}
    </View>
  );
}
