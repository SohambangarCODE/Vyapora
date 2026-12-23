import { modulesForRole } from '@vyapora/modules';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { BusinessSwitcher } from '@/business/business-switcher';
import { ModuleCard } from '@/business/module-card';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';

export default function Home() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const modules = modulesForRole(useEnabledModules(active?.id ?? null), active?.role ?? 'staff');
  return (
    <Screen>
      <BusinessSwitcher />
      <View style={{ gap: spacing.sm }}>
        {modules.map((m) => (
          <ModuleCard key={m.key} module={m} />
        ))}
      </View>
      <Button variant="link" label={t('auth.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
