import type { Session } from '@supabase/supabase-js';
import { resolveRoute } from './resolve-route';

const SESSION = { access_token: 't', user: { id: 'u1' } } as unknown as Session;

describe('resolveRoute', () => {
  it.each([
    [{ loading: true, session: null, businessCount: null }, 'loading'],
    [{ loading: false, session: null, businessCount: null }, 'auth'],
    [{ loading: false, session: null, businessCount: 3 }, 'auth'],
    [{ loading: false, session: SESSION, businessCount: null }, 'loading'],
    [{ loading: false, session: SESSION, businessCount: 0 }, 'onboarding'],
    [{ loading: false, session: SESSION, businessCount: 2 }, 'app'],
  ] as const)('resolveRoute(%o) = %s', (input, expected) => expect(resolveRoute(input)).toBe(expected));

  it('shows the load error only when there is no business list at all', () => {
    expect(resolveRoute({ loading: false, session: SESSION, businessCount: null, loadFailed: true })).toBe('error');
  });

  it('keeps the app running when a background refresh fails but cached businesses exist', () => {
    expect(resolveRoute({ loading: false, session: SESSION, businessCount: 2, loadFailed: true })).toBe('app');
    expect(resolveRoute({ loading: false, session: SESSION, businessCount: 0, loadFailed: true })).toBe('onboarding');
  });
});
