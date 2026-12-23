import { buildTabs } from '@vyapora/modules';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ModuleCard } from '@/business/module-card';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { AppText } from '@/components/app-text';
import { Screen } from '@/components/screen';
import { spacing } from '@/theme/tokens';

export default function More() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const { overflow } = buildTabs(useEnabledModules(active?.id ?? null));
  return (
    <Screen>
      <AppText variant="title">{t('home.more')}</AppText>
      <View style={{ gap: spacing.sm }}>
        {overflow.map((m) => (
          <ModuleCard key={m.key} module={m} />
        ))}
      </View>
    </Screen>
  );
}
