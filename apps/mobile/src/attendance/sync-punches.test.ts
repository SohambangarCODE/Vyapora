import { createPunchQueueStore, type QueuedPunch } from './punch-queue';
import { selfiePathFor, syncPunches, type SyncDeps } from './sync-punches';

const punch = (over: Partial<QueuedPunch> = {}): QueuedPunch => ({
  clientUuid: 'p1', businessId: 'biz-1', staffId: 'staff-1', kind: 'in', deviceTime: '2026-12-23T03:30:00.000Z',
  lat: 18.5204, lng: 73.8567, accuracyM: 12, mocked: false, offline: true, selfieUri: 'file:///p1.jpg',
  selfieUploaded: false, status: 'pending', attempts: 0, lastError: null, userId: 'user-1', ...over,
});

function setup(punches: QueuedPunch[], over: Partial<SyncDeps> = {}) {
  localStorage.clear();
  const store = createPunchQueueStore();
  for (const p of punches) store.getState().add(p);
  const deps: SyncDeps = {
    userId: 'user-1',
    list: () => store.getState().punches,
    update: store.getState().update,
    remove: store.getState().remove,
    uploadSelfie: jest.fn().mockResolvedValue({ error: null }),
    recordPunch: jest.fn().mockResolvedValue({ error: null }),
    deleteFile: jest.fn().mockResolvedValue(undefined),
    ...over,
  };
  return { store, deps };
}

describe('syncPunches', () => {
  it('a successful sync uploads the selfie, records the punch, deletes the file and empties the queue', async () => {
    const { store, deps } = setup([punch()]);
    expect(await syncPunches(deps)).toEqual({ synced: 1, failed: 0 });
    expect(deps.uploadSelfie).toHaveBeenCalledWith('biz-1/staff-1/p1.jpg', 'file:///p1.jpg');
    expect(deps.recordPunch).toHaveBeenCalledWith(expect.objectContaining({ clientUuid: 'p1' }), 'biz-1/staff-1/p1.jpg');
    expect(deps.deleteFile).toHaveBeenCalledWith('file:///p1.jpg');
    expect(store.getState().punches).toEqual([]);
  });

  it('a network error keeps the punch pending with one attempt and stops the run', async () => {
    const { store, deps } = setup([punch(), punch({ clientUuid: 'p2', deviceTime: '2026-12-23T04:00:00.000Z' })], {
      recordPunch: jest.fn().mockResolvedValue({ error: { message: 'TypeError: Network request failed' } }),
    });
    expect(await syncPunches(deps)).toEqual({ synced: 0, failed: 0 });
    expect(deps.recordPunch).toHaveBeenCalledTimes(1);
    expect(store.getState().punches.map((p) => [p.clientUuid, p.status, p.attempts])).toEqual([
      ['p1', 'pending', 1],
      ['p2', 'pending', 0],
    ]);
  });

  it('a punch refused with NOT_A_STAFF_MEMBER is marked failed and the next one still syncs', async () => {
    const recordPunch = jest.fn()
      .mockResolvedValueOnce({ error: { message: 'NOT_A_STAFF_MEMBER' } })
      .mockResolvedValueOnce({ error: null });
    const { store, deps } = setup([punch(), punch({ clientUuid: 'p2', businessId: 'biz-2', deviceTime: '2026-12-23T04:00:00.000Z' })], { recordPunch });
    expect(await syncPunches(deps)).toEqual({ synced: 1, failed: 1 });
    expect(store.getState().punches).toEqual([
      expect.objectContaining({ clientUuid: 'p1', status: 'failed', lastError: 'errors.notAStaffMember' }),
    ]);
    // Failed punches are not retried.
    await syncPunches(deps);
    expect(recordPunch).toHaveBeenCalledTimes(2);
  });

  it('if the selfie uploaded but recording failed, the retry does not upload again', async () => {
    const recordPunch = jest.fn()
      .mockResolvedValueOnce({ error: { message: 'Failed to fetch' } })
      .mockResolvedValueOnce({ error: null });
    const { store, deps } = setup([punch()], { recordPunch });
    await syncPunches(deps);
    expect(store.getState().punches[0]!.selfieUploaded).toBe(true);
    await syncPunches(deps);
    expect(deps.uploadSelfie).toHaveBeenCalledTimes(1);
    expect(store.getState().punches).toEqual([]);
  });

  it('an "already exists" upload error counts as uploaded', async () => {
    const { store, deps } = setup([punch()], {
      uploadSelfie: jest.fn().mockResolvedValue({ error: { message: 'The resource already exists', status: 409 } }),
    });
    await syncPunches(deps);
    expect(deps.recordPunch).toHaveBeenCalledWith(expect.anything(), 'biz-1/staff-1/p1.jpg');
    expect(store.getState().punches).toEqual([]);
  });

  it('a refused selfie upload still records the punch, without the photo', async () => {
    const { store, deps } = setup([punch()], {
      uploadSelfie: jest.fn().mockResolvedValue({ error: { message: 'new row violates row-level security policy', status: 403 } }),
    });
    await syncPunches(deps);
    expect(deps.recordPunch).toHaveBeenCalledWith(expect.anything(), null);
    expect(store.getState().punches).toEqual([]);
  });

  it('two sync calls at once run only once', async () => {
    const { deps } = setup([punch()]);
    const [a, b] = await Promise.all([syncPunches(deps), syncPunches(deps)]);
    expect(deps.recordPunch).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it('punches sync oldest first', async () => {
    const { deps } = setup([
      punch({ clientUuid: 'late', deviceTime: '2026-12-23T12:00:00.000Z' }),
      punch({ clientUuid: 'early', deviceTime: '2026-12-23T03:00:00.000Z' }),
    ]);
    await syncPunches(deps);
    expect((deps.recordPunch as jest.Mock).mock.calls.map((c) => (c[0] as QueuedPunch).clientUuid)).toEqual(['early', 'late']);
  });

  it('a punch without a selfie records with no path', async () => {
    const { deps } = setup([punch({ selfieUri: null })]);
    await syncPunches(deps);
    expect(deps.uploadSelfie).not.toHaveBeenCalled();
    expect(deps.recordPunch).toHaveBeenCalledWith(expect.anything(), null);
  });

  it('builds the storage path from business, staff and client id', () => {
    expect(selfiePathFor(punch())).toBe('biz-1/staff-1/p1.jpg');
  });

  it.each([
    ['a server error', { message: 'Internal Server Error', status: 500 }],
    ['rate limiting', { message: 'Too Many Requests', status: 429 }],
    ['an expired token', { message: 'jwt expired', status: 403 }],
    ['an invalid token', { message: 'Invalid JWT', status: 400 }],
  ])('after %s the photo is kept and the punch retried later', async (_label, uploadError) => {
    const { store, deps } = setup([punch()], { uploadSelfie: jest.fn().mockResolvedValue({ error: uploadError }) });
    await syncPunches(deps);
    expect(deps.recordPunch).not.toHaveBeenCalled();
    expect(deps.deleteFile).not.toHaveBeenCalled();
    expect(store.getState().punches).toEqual([punch({ attempts: 1 })]);
  });

  it('a photo file missing from the phone records the punch without it', async () => {
    const { store, deps } = setup([punch()], { uploadSelfie: jest.fn().mockResolvedValue({ error: { message: 'selfie file missing', missingFile: true } }) });
    await syncPunches(deps);
    expect(deps.recordPunch).toHaveBeenCalledWith(expect.anything(), null);
    expect(store.getState().punches).toEqual([]);
  });

  it("only the signed-in person's punches are sent", async () => {
    const { store, deps } = setup([punch(), punch({ clientUuid: 'theirs', userId: 'user-2' })]);
    expect(await syncPunches(deps)).toEqual({ synced: 1, failed: 0 });
    expect((deps.recordPunch as jest.Mock).mock.calls.map((c) => (c[0] as QueuedPunch).clientUuid)).toEqual(['p1']);
    expect(store.getState().punches.map((p) => p.clientUuid)).toEqual(['theirs']);
  });
});
