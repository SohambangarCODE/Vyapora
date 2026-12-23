import { MODULES, type ModuleKey } from '@vyapora/modules';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Screen } from '@/components/screen';

/** Shown for a module until its screens are built. */
export function ModulePlaceholder({ module }: { module: ModuleKey }) {
  const { t } = useTranslation();
  const manifest = MODULES[module];
  return (
    <Screen>
      <AppText variant="title">{t(manifest.titleKey)}</AppText>
      <AppText variant="muted">{t('home.comingInPhase', { phase: manifest.phase })}</AppText>
    </Screen>
  );
}
