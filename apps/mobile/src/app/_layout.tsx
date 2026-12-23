import { QueryClientProvider } from '@tanstack/react-query';
import { SplashScreen, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SessionProvider, useSession } from '@/auth/session-provider';
import { i18n, initI18n } from '@/i18n';
import { queryClient } from '@/lib/query-client';
import { resolveRoute } from '@/navigation/resolve-route';

initI18n();
void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { session, loading } = useSession();
  // Phase 0 interim: the business count comes from useMyBusinesses in the app-shell task.
  const businessCount = session ? 0 : null;
  const route = resolveRoute({ loading, session, businessCount });

  useEffect(() => {
    if (route !== 'loading') void SplashScreen.hideAsync();
  }, [route]);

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
