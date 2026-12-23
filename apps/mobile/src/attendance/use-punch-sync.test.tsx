import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { usePunchQueue, type QueuedPunch } from './punch-queue';
import { makeSyncDeps, usePunchSync } from './use-punch-sync';

jest.mock('@/auth/session-provider', () => ({ useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }) }));
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), storage: { from: jest.fn() } } }));
jest.mock('expo-network', () => ({ addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })) }));
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ exists: true, delete: jest.fn(), arrayBuffer: async () => new ArrayBuffer(8) })),
}));

const rpc = supabase.rpc as jest.Mock;
const upload = jest.fn();
(supabase.storage.from as jest.Mock).mockReturnValue({ upload });

const queued = (over: Partial<QueuedPunch>): QueuedPunch => ({
  clientUuid: 'p1', businessId: 'biz-1', staffId: 'staff-1', kind: 'in', deviceTime: '2026-12-23T03:30:00.000Z',
  lat: null, lng: null, accuracyM: null, mocked: false, offline: true, selfieUri: 'file:///p1.jpg',
  selfieUploaded: false, status: 'pending', attempts: 0, lastError: null, userId: 'user-1', ...over,
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('usePunchSync', () => {
  it('sends waiting punches when it starts, and counts what is left for the business', async () => {
    usePunchQueue.setState({ punches: [queued({}), queued({ clientUuid: 'p2', businessId: 'biz-2', status: 'failed', lastError: 'errors.notAStaffMember' })] });
    upload.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: 'e1', error: null });
    const { result } = await renderHook(() => usePunchSync('biz-1'), { wrapper });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('record_punch', expect.objectContaining({ p_client_uuid: 'p1', p_lat: null, p_selfie_path: 'biz-1/staff-1/p1.jpg' })));
    expect(upload).toHaveBeenCalledWith('biz-1/staff-1/p1.jpg', expect.any(ArrayBuffer), { contentType: 'image/jpeg', upsert: false });
    await waitFor(() => expect(result.current.pendingCount).toBe(0));
    expect(result.current.failed).toEqual([]);
  });

  it("counts only the signed-in person's punches", async () => {
    usePunchQueue.setState({ punches: [queued({ clientUuid: 'x', userId: 'user-2', status: 'failed', lastError: 'errors.notAStaffMember' })] });
    const { result } = await renderHook(() => usePunchSync('biz-1'), { wrapper });
    expect(result.current.failed).toEqual([]);
    expect(result.current.pendingCount).toBe(0);
  });
});

describe('makeSyncDeps().recordPunch', () => {
  const sentOffline = async (p: QueuedPunch) => {
    rpc.mockClear();
    rpc.mockResolvedValue({ data: 'e1', error: null });
    await makeSyncDeps('user-1').recordPunch(p, null);
    return (rpc.mock.calls[0]![1] as { p_offline: boolean }).p_offline;
  };

  it('a punch sent straight away keeps its online flag, so the server stamps its own time', async () => {
    expect(await sentOffline(queued({ offline: false, deviceTime: new Date().toISOString() }))).toBe(false);
  });

  it('a punch made online but delivered late is sent as offline, so it keeps the time the worker tapped', async () => {
    expect(await sentOffline(queued({ offline: false, attempts: 1, deviceTime: new Date().toISOString() }))).toBe(true);
    expect(await sentOffline(queued({ offline: false, deviceTime: new Date(Date.now() - 5 * 60_000).toISOString() }))).toBe(true);
  });
});
