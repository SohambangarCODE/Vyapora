import { modulesForRole } from '@vyapora/modules';
import { router, Tabs, usePathname } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { ModuleTabBar } from '@/navigation/module-tab-bar';

function ConnectedTabBar() {
  const active = useActiveBusiness();
  const modules = modulesForRole(useEnabledModules(active?.id ?? null), active?.role ?? 'staff');
  const pathname = usePathname();
  return (
    <ModuleTabBar
      modules={modules}
      activePath={pathname}
      onNavigate={(path) => router.navigate(path as never)}
    />
  );
}

export default function AppLayout() {
  return (
    <Tabs tabBar={() => <ConnectedTabBar />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="m/staff" />
      <Tabs.Screen name="m/attendance" />
      <Tabs.Screen name="m/leave" />
      <Tabs.Screen name="m/payroll" />
      <Tabs.Screen name="m/inventory" />
      <Tabs.Screen name="m/customers" />
      <Tabs.Screen name="m/invoices" />
      <Tabs.Screen name="m/reports" />
      <Tabs.Screen name="m/workshop" />
      <Tabs.Screen name="m/tuition" />
      <Tabs.Screen name="m/[module]" />
      <Tabs.Screen name="more" />
      <Tabs.Screen name="billing-settings" />
    </Tabs>
  );
}
