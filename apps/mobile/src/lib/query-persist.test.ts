import { QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { makeQueryClient } from './query-client';
import { persistOptions, shouldPersistQuery } from './query-persist';

jest.mock('expo-sqlite/localStorage/install', () => ({}));

describe('saved query cache (for opening the app offline)', () => {
  beforeEach(() => localStorage.clear());

  it('keeps what a worker needs offline and nothing else', () => {
    expect(shouldPersistQuery(['my-businesses', 'user-1'])).toBe(true);
    expect(shouldPersistQuery(['business-modules', 'biz-1'])).toBe(true);
    expect(shouldPersistQuery(['business-details', 'biz-1'])).toBe(true);
    expect(shouldPersistQuery(['attendance', 'mine', 'biz-1', '2026-12-01'])).toBe(true);
    expect(shouldPersistQuery(['attendance', 'board', 'biz-1', '2026-12-23'])).toBe(false);
    expect(shouldPersistQuery(['staff', 'biz-1', 'list'])).toBe(false);
    expect(shouldPersistQuery(['staff-member', 's1'])).toBe(false);
  });

  it('a new app start gets the saved businesses back without the network', async () => {
    const first = makeQueryClient();
    first.setQueryData(['my-businesses', 'user-1'], [{ id: 'biz-1', name: 'Glow Salon', role: 'staff' }]);
    first.setQueryData(['staff', 'biz-1', 'list'], [{ id: 's1' }]);
    await persistQueryClientSave({ ...persistOptions, queryClient: first });
    await new Promise((r) => setTimeout(r, 1100)); // the persister writes at most once a second

    const next: QueryClient = makeQueryClient();
    await persistQueryClientRestore({ ...persistOptions, queryClient: next });
    expect(next.getQueryData(['my-businesses', 'user-1'])).toEqual([{ id: 'biz-1', name: 'Glow Salon', role: 'staff' }]);
    expect(next.getQueryData(['staff', 'biz-1', 'list'])).toBeUndefined();
  });
});
