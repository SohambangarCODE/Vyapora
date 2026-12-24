import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/**
 * Every screen under app/(app) must be declared in its Tabs layout. A folder that isn't declared
 * renders nothing when navigated to (router.navigate silently does nothing on web), which is how
 * Inventory, Salary and the billing screens went unreachable.
 */
const APP = join(__dirname, '..', 'app', '(app)');
const routeName = (file: string) => file.replace(/\.tsx$/, '');

function routesIn(dir: string, prefix: string): string[] {
  return readdirSync(dir)
    .filter((name) => name !== '_layout.tsx')
    .flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory())
        return name === 'm' ? routesIn(full, 'm/') : [`${prefix}${name}`];
      return name.endsWith('.tsx') ? [`${prefix}${routeName(name)}`] : [];
    });
}

describe('app/(app)/_layout', () => {
  it('declares a Tabs.Screen for every screen folder and file', () => {
    const layout = readFileSync(join(APP, '_layout.tsx'), 'utf8');
    const declared = new Set(
      [...layout.matchAll(/<Tabs\.Screen name="([^"]+)"/g)].map((m) => m[1]),
    );
    const missing = routesIn(APP, '').filter((r) => !declared.has(r));
    expect(missing).toEqual([]);
  });
});
