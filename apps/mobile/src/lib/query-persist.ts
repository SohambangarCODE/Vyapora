// Installs localStorage on native before the persister reads it.
import 'expo-sqlite/localStorage/install';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import type { QueryKey } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

/**
 * What a worker needs when the app is opened with no signal: which businesses they belong to, which
 * modules are on, the shop's location, and their own attendance (for the Clock in / Clock out button).
 * Everything else is fetched fresh.
 */
export function shouldPersistQuery(key: QueryKey): boolean {
  const [root, scope] = key;
  if (root === 'my-businesses' || root === 'business-modules' || root === 'business-details') return true;
  return root === 'attendance' && scope === 'mine';
}

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createSyncStoragePersister({ storage: globalThis.localStorage, key: 'vyapora.query-cache', throttleTime: 1000 }),
  maxAge: 7 * 24 * 60 * 60 * 1000,
  buster: 'phase1',
  dehydrateOptions: {
    shouldDehydrateQuery: (q) => q.state.status === 'success' && shouldPersistQuery(q.queryKey),
  },
};
