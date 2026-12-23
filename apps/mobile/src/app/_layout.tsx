import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { BackgroundPunchSync } from '@/attendance/use-punch-sync';
import { SessionProvider, useSession } from '@/auth/session-provider';
import { useMyBusinesses } from '@/business/use-my-businesses';
import { i18n, initI18n } from '@/i18n';
import { queryClient } from '@/lib/query-client';
import { persistOptions } from '@/lib/query-persist';
import { resolveRoute } from '@/navigation/resolve-route';
import { LoadError } from '@/navigation/load-error';

initI18n();
void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading } = useSession();
  const businesses = useMyBusinesses();
  const businessCount = session && businesses.data ? businesses.data.length : null;
  const route = resolveRoute({ loading, session, businessCount, loadFailed: businesses.isError });

  useEffect(() => {
    if (route !== 'loading') void SplashScreen.hideAsync();
  }, [route]);

  if (route === 'error')
    return <LoadError error={businesses.error} onRetry={() => void businesses.refetch()} />;

  return (
    <>
      {/* Waiting punches go out from any screen, even after the worker loses access to a business. */}
      {session ? <BackgroundPunchSync /> : null}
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
    </>
  );
}

export default function RootLayout() {
  return (
    <I18nextProvider i18n={i18n}>
      {/* A saved copy of the key data lets a worker open the app and clock in with no signal. */}
      <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
        <SessionProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </SessionProvider>
      </PersistQueryClientProvider>
    </I18nextProvider>
  );
}
