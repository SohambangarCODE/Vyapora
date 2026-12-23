import type { ModuleManifest } from './registry';

export function buildTabs(
  modules: ModuleManifest[],
  maxModuleTabs = 3,
): { visible: ModuleManifest[]; overflow: ModuleManifest[] } {
  return { visible: modules.slice(0, maxModuleTabs), overflow: modules.slice(maxModuleTabs) };
}
