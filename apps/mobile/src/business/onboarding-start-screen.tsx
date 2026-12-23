import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { FailedPunches } from '@/attendance/failed-punches';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { supabase } from '@/lib/supabase';

/** First screen after sign-in for someone with no business: start one, or join an employer's. */
export function OnboardingStartScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <AppText variant="title">{t('start.title')}</AppText>
      <AppText variant="muted">{t('start.subtitle')}</AppText>
      <FailedPunches />
      <Button label={t('start.create')} onPress={() => router.push('/create-business')} />
      <AppText variant="muted">{t('start.joinHint')}</AppText>
      <Button variant="secondary" label={t('start.join')} onPress={() => router.push('/join')} />
      <Button variant="link" label={t('auth.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
