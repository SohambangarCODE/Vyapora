import { QueryClient } from '@tanstack/react-query';

/** Kept for a week so the saved copy (see query-persist.ts) can bring it back on an offline start. */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, gcTime: WEEK_MS },
      mutations: { retry: 0 },
    },
  });
}

export const queryClient = makeQueryClient();
