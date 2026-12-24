import { MODULES, MODULE_KEYS, type ModuleKey } from '@vyapora/modules';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/app-text';
import { Screen } from '@/components/screen';

const isModuleKey = (k: string | undefined): k is ModuleKey =>
  (MODULE_KEYS as readonly string[]).includes(k ?? '');

/** Placeholder for each module until its phase builds the real screens. */
export default function ModuleScreen() {
  const { t } = useTranslation();
  const { module } = useLocalSearchParams<{ module: string }>();
  if (!isModuleKey(module)) return <Redirect href="/" />;
  const manifest = MODULES[module];
  return (
    <Screen>
      <AppText variant="title">{t(manifest.titleKey)}</AppText>
      <AppText variant="muted">{t('home.comingInPhase', { phase: manifest.phase })}</AppText>
    </Screen>
  );
}
