import { createPunchQueueStore, type QueuedPunch } from './punch-queue';

const samplePunch = (over: Partial<QueuedPunch> = {}): QueuedPunch => ({
  clientUuid: 'p1',
  businessId: 'biz-1',
  staffId: 'staff-1',
  kind: 'in',
  deviceTime: '2026-12-23T03:30:00.000Z',
  lat: 18.5204,
  lng: 73.8567,
  accuracyM: 12,
  mocked: false,
  offline: true,
  selfieUri: 'file:///punches/p1.jpg',
  selfieUploaded: false,
  status: 'pending',
  attempts: 0,
  lastError: null,
  userId: 'user-1',
  ...over,
});

beforeEach(() => localStorage.clear());

describe('punch queue', () => {
  it('queued punches survive re-creating the store from storage', () => {
    const first = createPunchQueueStore();
    first.getState().add(samplePunch());
    // As if the app was killed and reopened: a new store reads what was saved.
    const second = createPunchQueueStore();
    expect(second.getState().punches).toEqual([samplePunch()]);
  });

  it('updates and removes punches by client id', () => {
    const store = createPunchQueueStore();
    store.getState().add(samplePunch());
    store.getState().add(samplePunch({ clientUuid: 'p2' }));
    store.getState().update('p1', { attempts: 2 });
    store.getState().remove('p2');
    expect(store.getState().punches).toEqual([samplePunch({ attempts: 2 })]);
  });

  it('adding the same punch twice keeps one', () => {
    const store = createPunchQueueStore();
    store.getState().add(samplePunch());
    store.getState().add(samplePunch());
    expect(store.getState().punches).toHaveLength(1);
  });
});
