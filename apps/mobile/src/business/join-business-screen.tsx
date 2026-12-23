import { isInviteCode, normalizeInviteCode } from '@vyapora/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { mapRpcError } from './map-rpc-error';
import { INVITE_INVALID, useJoinBusiness } from './use-join-business';

/** A worker types the code their employer shared and becomes a member of that business. */
export function JoinBusinessScreen() {
  const { t } = useTranslation();
  const join = useJoinBusiness();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (join.isPending) return;
    if (!isInviteCode(normalizeInviteCode(code))) {
      setError('join.invalidCode');
      return;
    }
    setError(null);
    join.mutate(code, {
      onSuccess: () => router.replace('/'),
      onError: (e) => setError(e.message === INVITE_INVALID ? 'join.invalidCode' : mapRpcError(e)),
    });
  };

  return (
    <Screen>
      <AppText variant="title">{t('join.title')}</AppText>
      <AppText variant="muted">{t('join.subtitle')}</AppText>
      <TextField
        testID="invite-code-input"
        label={t('join.codeLabel')}
        placeholder="K7P2QX"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
        value={code}
        onChangeText={(v) => {
          setCode(v);
          setError(null);
        }}
        onSubmitEditing={submit}
        error={error ? t(error) : undefined}
        style={{ fontSize: 24, letterSpacing: 4 }}
      />
      <Button testID="join-button" label={t('join.submit')} loading={join.isPending} onPress={submit} />
      {router.canGoBack() ? <Button variant="link" label={t('common.cancel')} onPress={() => router.back()} /> : null}
    </Screen>
  );
}
