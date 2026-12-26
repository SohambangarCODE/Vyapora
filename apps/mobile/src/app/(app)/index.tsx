import { modulesForRole } from '@vyapora/modules';
import { useTranslation } from 'react-i18next';
import { WorkerHome } from '@/attendance/worker-home';
import { BusinessSwitcher } from '@/business/business-switcher';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { OwnerDashboard } from '@/dashboard/owner-dashboard';
import { StaffDashboard } from '@/dashboard/staff-dashboard';
import { supabase } from '@/lib/supabase';

/** Home: a dashboard made for the business's type, and for the member's role in it. */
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
      {active && role !== 'staff' ? (
        <OwnerDashboard businessId={active.id} type={active.type} modules={modules} />
      ) : null}
      {active && role === 'staff' ? <StaffDashboard businessId={active.id} modules={modules} /> : null}
      <Button variant="link" label={t('auth.signOut')} onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
