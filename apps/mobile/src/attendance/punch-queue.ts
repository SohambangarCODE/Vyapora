// Installs localStorage on native before the store reads it (persisted stores must not depend on import order).
import 'expo-sqlite/localStorage/install';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** A clock-in/out waiting to reach the server. Kept on the device until it syncs (or is refused). */
export interface QueuedPunch {
  clientUuid: string;
  businessId: string;
  staffId: string;
  kind: 'in' | 'out';
  /** ISO time on the device when the worker punched. */
  deviceTime: string;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  mocked: boolean;
  /** True when the device had no internet at punch time. */
  offline: boolean;
  /** Local file of the compressed selfie, or null when the worker clocked in without a photo. */
  selfieUri: string | null;
  selfieUploaded: boolean;
  status: 'pending' | 'failed';
  attempts: number;
  /** i18n key explaining why a failed punch was refused. */
  lastError: string | null;
  /** Who punched. Only that person's session may send it (a shared phone must not mix workers up). */
  userId: string;
}

interface PunchQueueState {
  punches: QueuedPunch[];
  add: (p: QueuedPunch) => void;
  update: (clientUuid: string, patch: Partial<QueuedPunch>) => void;
  remove: (clientUuid: string) => void;
}

export function createPunchQueueStore() {
  return create<PunchQueueState>()(
    persist(
      (set) => ({
        punches: [],
        add: (p) => set((s) => ({ punches: s.punches.some((q) => q.clientUuid === p.clientUuid) ? s.punches : [...s.punches, p] })),
        update: (id, patch) => set((s) => ({ punches: s.punches.map((q) => (q.clientUuid === id ? { ...q, ...patch } : q)) })),
        remove: (id) => set((s) => ({ punches: s.punches.filter((q) => q.clientUuid !== id) })),
      }),
      {
        name: 'vyapora.punch-queue',
        storage: createJSONStorage(() => globalThis.localStorage),
        partialize: (s) => ({ punches: s.punches }),
      },
    ),
  );
}

export const usePunchQueue = createPunchQueueStore();
