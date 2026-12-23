import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { z } from 'zod';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { mapRpcError } from '@/business/map-rpc-error';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';
import { isGoogleSignInConfigured, signInWithGoogle } from './google';

const emailSchema = z.email();

export function SignInScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const sendCode = async () => {
    const normalized = email.trim().toLowerCase();
    if (!emailSchema.safeParse(normalized).success) {
      setError(t('auth.invalidEmail'));
      return;
    }
    setError(null);
    setSending(true);
    const { error: err } = await supabase.auth.signInWithOtp({ email: normalized, options: { shouldCreateUser: true } });
    setSending(false);
    if (err) {
      setError(t(mapRpcError(err)));
      return;
    }
    router.push({ pathname: '/verify', params: { email: normalized } });
  };

  const google = async () => {
    setGoogleBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(t(mapRpcError(e as { message?: string })));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ gap: spacing.sm, marginTop: spacing.xxl }}>
        <AppText variant="title">{t('common.appName')}</AppText>
        <AppText variant="heading">{t('auth.title')}</AppText>
        <AppText variant="muted">{t('auth.subtitle')}</AppText>
      </View>
      <TextField
        testID="email-input"
        label={t('auth.emailLabel')}
        placeholder={t('auth.emailPlaceholder')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        error={error ?? undefined}
      />
      <Button testID="send-code-button" label={t('auth.sendCode')} onPress={sendCode} loading={sending} />
      {isGoogleSignInConfigured() ? (
        <>
          <AppText variant="muted" style={{ textAlign: 'center' }}>
            {t('common.or')}
          </AppText>
          <Button variant="secondary" label={t('auth.google')} onPress={google} loading={googleBusy} />
        </>
      ) : null}
    </Screen>
  );
}
