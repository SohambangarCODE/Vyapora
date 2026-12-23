import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { supabase } from '@/lib/supabase';

// Placeholder until the app-shell task builds the module-driven home.
export default function Home() {
  const { t } = useTranslation();
  return (
    <Screen>
      <AppText variant="title">{t('home.greeting')}</AppText>
      <Button variant="secondary" label={t('auth.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
