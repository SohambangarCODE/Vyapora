import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Screen } from '@/components/screen';

// Placeholder until the onboarding task builds the form.
export default function CreateBusiness() {
  const { t } = useTranslation();
  return (
    <Screen>
      <AppText variant="title">{t('onboarding.title')}</AppText>
    </Screen>
  );
}
