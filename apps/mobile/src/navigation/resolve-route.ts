import type { Session } from '@supabase/supabase-js';

export type AppRoute = 'loading' | 'auth' | 'onboarding' | 'app' | 'error';

/**
 * Decide which part of the app a user may see. `businessCount: null` means the list is not loaded.
 * `loadFailed` only matters when nothing is cached: a failed background refresh keeps the app running.
 */
export function resolveRoute(s: {
  loading: boolean;
  session: Session | null;
  businessCount: number | null;
  loadFailed?: boolean;
}): AppRoute {
  if (s.loading) return 'loading';
  if (!s.session) return 'auth';
  if (s.businessCount === null) return s.loadFailed ? 'error' : 'loading';
  return s.businessCount === 0 ? 'onboarding' : 'app';
}
