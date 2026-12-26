import type { PlanKey, Role } from '@vyapora/shared';

/** Display order: vertical modules first so a business's own flow is most prominent. */
export const MODULE_KEYS = [
  'workshop', 'tuition', 'salon',
  'attendance', 'staff', 'payroll', 'leave',
  'inventory', 'customers', 'invoices', 'reports',
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export interface ModuleManifest {
  key: ModuleKey;
  /** i18n key: modules.<key>.title */
  titleKey: string;
  /** Ionicons glyph name */
  icon: string;
  dependsOn: ModuleKey[];
  minPlan: PlanKey;
  /** Build phase in which the module's real screens arrive. */
  phase: number;
  /** Shown to staff (workers see only their own attendance, leave and salary). */
  forStaff: boolean;
}

const m = (
  key: ModuleKey,
  icon: string,
  dependsOn: ModuleKey[],
  minPlan: PlanKey,
  phase: number,
): ModuleManifest => ({ key, titleKey: `modules.${key}.title`, icon, dependsOn, minPlan, phase, forStaff: STAFF_MODULES.includes(key) });

// Mechanics see their own jobs (no prices; my_jobs, migration 23); teachers their own batches (no fees;
// my_batches, migration 26).
const STAFF_MODULES: readonly ModuleKey[] = ['attendance', 'leave', 'payroll', 'workshop', 'tuition'];

export const MODULES: Record<ModuleKey, ModuleManifest> = {
  staff: m('staff', 'people-outline', [], 'free', 1),
  attendance: m('attendance', 'finger-print-outline', ['staff'], 'free', 1),
  leave: m('leave', 'calendar-outline', ['attendance'], 'free', 1),
  payroll: m('payroll', 'wallet-outline', ['attendance'], 'free', 2),
  inventory: m('inventory', 'cube-outline', [], 'free', 3),
  customers: m('customers', 'person-circle-outline', [], 'free', 3),
  invoices: m('invoices', 'receipt-outline', ['customers'], 'pro', 3),
  reports: m('reports', 'bar-chart-outline', [], 'pro', 3),
  workshop: m('workshop', 'car-sport-outline', ['customers', 'inventory'], 'pro', 4),
  tuition: m('tuition', 'school-outline', [], 'pro', 4),
  salon: m('salon', 'cut-outline', ['customers'], 'pro', 4),
};

const isModuleKey = (k: string): k is ModuleKey => (MODULE_KEYS as readonly string[]).includes(k);

export function resolveEnabledModules(keys: readonly string[]): ModuleManifest[] {
  const enabled = new Set<ModuleKey>(keys.filter(isModuleKey));
  let changed = true;
  while (changed) {
    changed = false;
    for (const k of enabled) {
      if (!MODULES[k].dependsOn.every((d) => enabled.has(d))) {
        enabled.delete(k);
        changed = true;
      }
    }
  }
  return MODULE_KEYS.filter((k) => enabled.has(k)).map((k) => MODULES[k]);
}

/** The modules a member with this role works with: owners and managers get all, staff only their own. */
export function modulesForRole(modules: ModuleManifest[], role: Role): ModuleManifest[] {
  return role === 'staff' ? modules.filter((m) => m.forStaff) : modules;
}
