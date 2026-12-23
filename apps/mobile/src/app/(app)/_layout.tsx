import { router, Tabs, usePathname } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { ModuleTabBar } from '@/navigation/module-tab-bar';

function ConnectedTabBar() {
  const active = useActiveBusiness();
  const modules = useEnabledModules(active?.id ?? null);
  const pathname = usePathname();
  return <ModuleTabBar modules={modules} activePath={pathname} onNavigate={(path) => router.navigate(path as never)} />;
}

export default function AppLayout() {
  return (
    <Tabs tabBar={() => <ConnectedTabBar />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="m/[module]" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
