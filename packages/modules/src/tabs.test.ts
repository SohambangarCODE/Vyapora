import { describe, expect, it } from 'vitest';
import { resolveEnabledModules } from './registry';
import { buildTabs } from './tabs';

describe('buildTabs', () => {
  it('splits into 3 visible and the rest overflow', () => {
    const mods = resolveEnabledModules(['salon', 'customers', 'staff', 'attendance', 'payroll', 'leave']);
    const { visible, overflow } = buildTabs(mods);
    expect(visible.map((m) => m.key)).toEqual(['salon', 'attendance', 'staff']);
    expect(overflow.map((m) => m.key)).toEqual(['payroll', 'leave', 'customers']);
  });

  it('puts everything in visible when there are few modules', () => {
    const { visible, overflow } = buildTabs(resolveEnabledModules(['staff']));
    expect(visible.map((m) => m.key)).toEqual(['staff']);
    expect(overflow).toEqual([]);
  });
});
