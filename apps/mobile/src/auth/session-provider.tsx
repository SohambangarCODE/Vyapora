import { isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase, SUPABASE_STORAGE_KEY } from '@/lib/supabase';

interface SessionState {
  session: Session | null;
  loading: boolean;
}

const SessionContext = createContext<SessionState>({ session: null, loading: true });

/** The session saved on the phone, even if its access token has expired. */
function storedSession(): Session | null {
  try {
    const raw = globalThis.localStorage?.getItem(SUPABASE_STORAGE_KEY);
    const s = raw ? (JSON.parse(raw) as Session) : null;
    return s?.user?.id && s.refresh_token ? s : null;
  } catch {
    return null;
  }
}

/**
 * The signed-in session. When the phone is offline and the access token has expired, Supabase can't
 * refresh it and reports no session, although the user never signed out. Then the saved session is
 * used, so a worker can still open the app and clock in; Supabase refreshes it once back online.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SessionState>({ session: null, loading: true });

  useEffect(() => {
    let active = true;
    let offlineFallback = false;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      const fallback = !data.session && error && isAuthRetryableFetchError(error) ? storedSession() : null;
      offlineFallback = !!fallback;
      setState({ session: data.session ?? fallback, loading: false });
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        offlineFallback = false;
        queryClient.clear();
        setState({ session: null, loading: false });
        return;
      }
      // A failed refresh while offline is not a sign-out, and the first answer comes from getSession above.
      if (!session && (offlineFallback || event === 'INITIAL_SESSION')) return;
      offlineFallback = false;
      setState({ session, loading: false });
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export const useSession = (): SessionState => useContext(SessionContext);
