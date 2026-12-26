import type { ModuleManifest } from '@vyapora/modules';
import type { BusinessType } from '@vyapora/shared';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { BillingTodayCard } from '@/billing/billing-today-card';
import { ModuleCard } from '@/business/module-card';
import { AppText } from '@/components/app-text';
import { LowStockCard } from '@/inventory/low-stock-card';
import { spacing } from '@/theme/tokens';
import { TuitionTodayCard } from '@/tuition/tuition-today-card';
import { WorkshopTodayCard } from '@/workshop/workshop-today-card';
import { QuickActions, type QuickAction } from './quick-actions';
import { StaffTodayCard } from './staff-today-card';

/**
 * The owner's or manager's Home, made for their kind of business: that trade's today card and everyday
 * actions first, then money, stock and staff, then every tool. Only modules the business has switched on
 * appear.
 */
export function OwnerDashboard({
  businessId,
  type,
  modules,
}: {
  businessId: string;
  type: BusinessType;
  modules: ModuleManifest[];
}) {
  const { t } = useTranslation();
  const on = (k: string) => modules.some((m) => m.key === k);
  const actions: QuickAction[] = [];
  if (on('workshop')) {
    actions.push(
      { key: 'new-job', label: t('dashboard.ws.newJob'), onPress: () => router.push('/m/workshop/new') },
      { key: 'job-board', label: t('dashboard.ws.board'), onPress: () => router.navigate('/m/workshop') },
      { key: 'service-due', label: t('dashboard.ws.serviceDue'), onPress: () => router.push('/m/workshop/service-due') },
    );
  }
  if (on('tuition')) {
    actions.push(
      { key: 'mark', label: t('dashboard.tu.mark'), onPress: () => router.navigate('/m/tuition') },
      { key: 'collect', label: t('dashboard.tu.collect'), onPress: () => router.push('/m/tuition/dues') },
      { key: 'add-student', label: t('dashboard.tu.addStudent'), onPress: () => router.push('/m/tuition/students/new') },
    );
  }
  if (on('invoices') && type !== 'tuition') {
    actions.push({ key: 'new-invoice', label: t('dashboard.newInvoice'), onPress: () => router.push('/m/invoices/new') });
  }
  return (
    <View style={{ gap: spacing.sm }} testID={`dashboard-${type}`}>
      {on('workshop') ? <WorkshopTodayCard /> : null}
      {on('tuition') ? <TuitionTodayCard businessId={businessId} /> : null}
      <QuickActions actions={actions} />
      {on('invoices') ? <BillingTodayCard /> : null}
      {on('inventory') ? <LowStockCard /> : null}
      {on('attendance') ? <StaffTodayCard businessId={businessId} /> : null}
      <AppText variant="heading">{t('dashboard.allTools')}</AppText>
      {modules.map((m) => (
        <ModuleCard key={m.key} module={m} />
      ))}
    </View>
  );
}
