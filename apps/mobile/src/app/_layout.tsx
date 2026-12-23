import { QueryClientProvider } from '@tanstack/react-query';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { SessionProvider, useSession } from '@/auth/session-provider';
import { useMyBusinesses } from '@/business/use-my-businesses';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { i18n, initI18n } from '@/i18n';
import { queryClient } from '@/lib/query-client';
import { resolveRoute } from '@/navigation/resolve-route';

initI18n();
void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading } = useSession();
  const businesses = useMyBusinesses();
  const businessCount = session && businesses.data ? businesses.data.length : null;
  const route = resolveRoute({ loading, session, businessCount });
  const failed = !!session && businesses.isError;

  useEffect(() => {
    if (route !== 'loading' || failed) void SplashScreen.hideAsync();
  }, [route, failed]);

  if (failed) return <LoadError onRetry={() => void businesses.refetch()} />;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={route === 'app'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && route !== 'loading'}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Screen>
      <AppText>{t('errors.network')}</AppText>
      <Button label={t('common.retry')} onPress={onRetry} />
    </Screen>
  );
}

export default function RootLayout() {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </SessionProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
