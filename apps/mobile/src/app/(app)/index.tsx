import { modulesForRole } from '@vyapora/modules';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { WorkerHome } from '@/attendance/worker-home';
import { BillingTodayCard } from '@/billing/billing-today-card';
import { BusinessSwitcher } from '@/business/business-switcher';
import { ModuleCard } from '@/business/module-card';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { LowStockCard } from '@/inventory/low-stock-card';
import { supabase } from '@/lib/supabase';
import { spacing } from '@/theme/tokens';
import { WorkshopTodayCard } from '@/workshop/workshop-today-card';

export default function Home() {
  const { t } = useTranslation();
  const active = useActiveBusiness();
  const enabled = useEnabledModules(active?.id ?? null);
  const role = active?.role ?? 'staff';
  const modules = modulesForRole(enabled, role);
  const canClock = !!active?.staffId && enabled.some((m) => m.key === 'attendance');
  return (
    <Screen>
      {/* Anyone with a staff record (workers, and managers or owners who also work shifts) gets the clock. */}
      {canClock ? <WorkerHome /> : <BusinessSwitcher />}
      {role !== 'staff' ? (
        <View style={{ gap: spacing.sm }}>
          {enabled.some((m) => m.key === 'workshop') ? <WorkshopTodayCard /> : null}
          {enabled.some((m) => m.key === 'invoices') ? <BillingTodayCard /> : null}
          {enabled.some((m) => m.key === 'inventory') ? <LowStockCard /> : null}
          {modules.map((m) => (
            <ModuleCard key={m.key} module={m} />
          ))}
        </View>
      ) : null}
      <Button variant="link" label={t('auth.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
