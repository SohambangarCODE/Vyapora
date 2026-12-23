import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { supabase } from '@/lib/supabase';
import { useCountdown } from './use-countdown';
import { mapAuthError } from './map-auth-error';

export const RESEND_WAIT_SECONDS = 60;

export function VerifyCodeScreen() {
  const { t } = useTranslation();
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const { remaining, restart } = useCountdown(RESEND_WAIT_SECONDS);

  const verify = async () => {
    setVerifying(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    setVerifying(false);
    // On success the session provider receives the new session and the root layout navigates.
    if (err) setError(t(mapAuthError(err)));
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    setResending(false);
    if (err) setError(t(mapAuthError(err)));
    restart();
  };

  return (
    <Screen>
      <AppText variant="title">{t('auth.codeTitle')}</AppText>
      <AppText variant="muted">{t('auth.codeSent', { email })}</AppText>
      <TextField
        testID="code-input"
        label={t('auth.codeLabel')}
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        error={error ?? undefined}
      />
      <Button
        testID="verify-button"
        label={t('auth.verify')}
        onPress={verify}
        loading={verifying}
        disabled={code.length !== 6}
      />
      <Button
        testID="resend-button"
        variant="link"
        label={remaining > 0 ? t('auth.resendIn', { seconds: remaining }) : t('auth.resend')}
        onPress={resend}
        loading={resending}
        disabled={remaining > 0}
      />
      <Button variant="link" label={t('auth.changeEmail')} onPress={() => router.back()} />
    </Screen>
  );
}
