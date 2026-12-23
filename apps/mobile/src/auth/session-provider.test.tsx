import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { render, screen, waitFor } from '@testing-library/react-native';
import { act } from 'react';
import { Text } from 'react-native';
import { supabase, SUPABASE_STORAGE_KEY } from '@/lib/supabase';
import { SessionProvider, useSession } from './session-provider';

jest.mock('@/lib/supabase', () => ({
  SUPABASE_STORAGE_KEY: 'sb-test-auth-token',
  supabase: { auth: { getSession: jest.fn(), onAuthStateChange: jest.fn() } },
}));

type Listener = (event: string, session: unknown) => void;
let listener: Listener;
const STORED = { access_token: 'old', refresh_token: 'r', expires_at: 1, user: { id: 'user-1' } };

function Probe() {
  const { session, loading } = useSession();
  return <Text testID="who">{loading ? 'loading' : (session?.user.id ?? 'nobody')}</Text>;
}

const renderProvider = (client = new QueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation((cb: Listener) => {
    listener = cb;
    return { data: { subscription: { unsubscribe: jest.fn() } } };
  });
});

describe('SessionProvider', () => {
  it('offline with an expired sign-in, the saved session is still used so the worker can clock in', async () => {
    localStorage.setItem(SUPABASE_STORAGE_KEY, JSON.stringify(STORED));
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    await renderProvider();
    await act(async () => listener('INITIAL_SESSION', null));
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('user-1'));
  });

  it('a real sign-out still signs out', async () => {
    localStorage.setItem(SUPABASE_STORAGE_KEY, JSON.stringify(STORED));
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) });
    await renderProvider();
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('user-1'));
    await act(async () => listener('SIGNED_OUT', null));
    expect(screen.getByTestId('who')).toHaveTextContent('nobody');
  });

  it('without a network problem, no session means signed out', async () => {
    localStorage.setItem(SUPABASE_STORAGE_KEY, JSON.stringify(STORED));
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: null }, error: null });
    await renderProvider();
    await waitFor(() => expect(screen.getByTestId('who')).toHaveTextContent('nobody'));
  });

  it("signing out clears the cached data, so the next person on this phone doesn't see it", async () => {
    const client = new QueryClient();
    client.setQueryData(['my-businesses', 'user-1'], [{ id: 'biz-1' }]);
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null });
    await renderProvider(client);
    await act(async () => listener('SIGNED_OUT', null));
    expect(client.getQueryData(['my-businesses', 'user-1'])).toBeUndefined();
  });
});
