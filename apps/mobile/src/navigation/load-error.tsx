import { useTranslation } from 'react-i18next';
import { mapRpcError } from '@/business/map-rpc-error';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';

/** Shown when the business list can't be loaded and nothing is cached yet. */
export function LoadError({ error, onRetry }: { error: { message?: string } | null; onRetry: () => void }) {
  const { t } = useTranslation();
  const key = mapRpcError(error) === 'errors.network' ? 'errors.network' : 'errors.loadFailed';
  return (
    <Screen>
      <AppText>{t(key)}</AppText>
      <Button label={t('common.retry')} onPress={onRetry} />
    </Screen>
  );
}
