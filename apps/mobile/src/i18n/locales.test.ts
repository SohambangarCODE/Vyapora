import { BUSINESS_TYPES } from '@vyapora/shared';
import { MODULE_KEYS } from '@vyapora/modules';
import { locales } from './locales';

type Tree = { [k: string]: string | Tree };

const flattenKeys = (t: Tree, prefix = ''): string[] =>
  Object.entries(t).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : flattenKeys(v, `${prefix}${k}.`)));

const get = (t: Tree, path: string): unknown =>
  path.split('.').reduce<unknown>((node, k) => (node && typeof node === 'object' ? (node as Tree)[k] : undefined), t);

describe('locales', () => {
  it.each(['hi', 'mr'] as const)('%s has exactly the same keys as en', (lng) => {
    expect(flattenKeys(locales[lng]).sort()).toEqual(flattenKeys(locales.en).sort());
  });

  it('en has a title for every module and a label for every business type', () => {
    for (const k of MODULE_KEYS) expect(get(locales.en, `modules.${k}.title`)).toBeTruthy();
    for (const t of BUSINESS_TYPES) {
      expect(get(locales.en, `businessTypes.${t}.label`)).toBeTruthy();
      expect(get(locales.en, `businessTypes.${t}.description`)).toBeTruthy();
    }
  });

  it('no translation is an empty string', () => {
    for (const lng of ['en', 'hi', 'mr'] as const) {
      for (const key of flattenKeys(locales[lng])) expect(get(locales[lng], key)).not.toBe('');
    }
  });
});
