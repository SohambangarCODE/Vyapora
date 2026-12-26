import { describe, expect, it } from 'vitest';
import { MODULE_KEYS, MODULES, modulesForRole, resolveEnabledModules } from './registry';

describe('module registry', () => {
  it('MODULE_KEYS is exactly the 11 spec modules', () => {
    expect([...MODULE_KEYS].sort()).toEqual([
      'attendance', 'customers', 'inventory', 'invoices', 'leave', 'payroll',
      'reports', 'salon', 'staff', 'tuition', 'workshop',
    ]);
  });

  it('every manifest uses the modules.<key>.title i18n key', () => {
    for (const k of MODULE_KEYS) expect(MODULES[k].titleKey).toBe(`modules.${k}.title`);
  });

  it('pins dependencies and plans from the spec', () => {
    expect(MODULES.payroll.dependsOn).toEqual(['attendance']);
    expect(MODULES.workshop.dependsOn).toEqual(['customers', 'inventory']);
    expect(MODULES.invoices.minPlan).toBe('pro');
    expect(MODULES.staff.minPlan).toBe('free');
  });

  it('ignores unknown keys', () => {
    expect(resolveEnabledModules(['staff', 'gym']).map((m) => m.key)).toEqual(['staff']);
  });

  it('drops modules with missing dependencies, transitively', () => {
    expect(resolveEnabledModules(['leave', 'attendance']).map((m) => m.key)).toEqual([]);
    expect(resolveEnabledModules(['payroll', 'staff']).map((m) => m.key)).toEqual(['staff']);
  });

  it('returns modules in MODULE_KEYS order regardless of input order', () => {
    expect(resolveEnabledModules(['customers', 'staff', 'attendance', 'salon']).map((m) => m.key)).toEqual([
      'salon', 'attendance', 'staff', 'customers',
    ]);
  });

  it('ignores duplicate keys', () => {
    expect(resolveEnabledModules(['staff', 'staff']).map((m) => m.key)).toEqual(['staff']);
  });
});

describe('modulesForRole', () => {
  const all = resolveEnabledModules([...MODULE_KEYS]);

  it('staff see only attendance, leave, payroll and their own trade module (workshop, tuition)', () => {
    expect(modulesForRole(all, 'staff').map((m) => m.key)).toEqual(['workshop', 'tuition', 'attendance', 'payroll', 'leave']);
  });

  it('owners and managers see everything enabled', () => {
    expect(modulesForRole(all, 'owner')).toEqual(all);
    expect(modulesForRole(all, 'manager')).toEqual(all);
  });
});
