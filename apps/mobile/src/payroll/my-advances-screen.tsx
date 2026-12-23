import { useTranslation } from 'react-i18next';
import { useActiveBusiness } from '@/business/use-active-business';
import { AppText } from '@/components/app-text';
import { Screen } from '@/components/screen';
import { AdvancesList } from './advances-list';

/** Worker: what they still owe and the history of every advance (read-only). */
export function MyAdvancesScreen() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  if (!active?.staffId) {
    return (
      <Screen>
        <AppText variant="muted">{t('advances.none')}</AppText>
      </Screen>
    );
  }
  return <AdvancesList staffId={active.staffId} readOnly />;
}
