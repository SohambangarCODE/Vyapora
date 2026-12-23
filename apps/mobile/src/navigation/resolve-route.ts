import type { Session } from '@supabase/supabase-js';

export type AppRoute = 'loading' | 'auth' | 'onboarding' | 'app';

/** Decide which part of the app a user may see. `businessCount: null` means still fetching. */
export function resolveRoute(s: {
  loading: boolean;
  session: Session | null;
  businessCount: number | null;
}): AppRoute {
  if (s.loading) return 'loading';
  if (!s.session) return 'auth';
  if (s.businessCount === null) return 'loading';
  return s.businessCount === 0 ? 'onboarding' : 'app';
}
