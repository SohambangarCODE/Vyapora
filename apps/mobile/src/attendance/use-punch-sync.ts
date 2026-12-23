import type { Database } from '@vyapora/shared';
import { useQueryClient } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import * as Network from 'expo-network';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useSession } from '@/auth/session-provider';
import { supabase } from '@/lib/supabase';
import { usePunchQueue, type QueuedPunch } from './punch-queue';
import { syncPunches, type SyncDeps } from './sync-punches';

type RecordPunchArgs = Database['public']['Functions']['record_punch']['Args'];

/** A punch not sent within a minute of the tap (failed tries, app killed) keeps the tapped time. */
const LATE_MS = 60_000;

/** Real implementations: Supabase Storage for selfies, the record_punch RPC, local files. */
export function makeSyncDeps(userId: string): SyncDeps {
  const queue = usePunchQueue.getState;
  return {
    userId,
    list: () => queue().punches,
    update: (id, patch) => queue().update(id, patch),
    remove: (id) => queue().remove(id),
    uploadSelfie: async (path, uri) => {
      let bytes: ArrayBuffer;
      try {
        bytes = await new File(uri).arrayBuffer();
      } catch {
        // The photo is gone from the device; record the punch without it.
        return { error: { message: 'selfie file missing', missingFile: true } };
      }
      const { error } = await supabase.storage.from('selfies').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
      if (!error) return { error: null };
      const status = (error as { status?: number }).status;
      return { error: { message: error.message, status: typeof status === 'number' && status > 0 ? status : undefined } };
    },
    recordPunch: async (p: QueuedPunch, selfiePath) => {
      // Location and selfie may be absent; the function accepts nulls even though the generated types don't say so.
      const args = {
        p_client_uuid: p.clientUuid,
        p_business_id: p.businessId,
        p_kind: p.kind,
        p_device_time: p.deviceTime,
        p_lat: p.lat,
        p_lng: p.lng,
        p_accuracy_m: p.accuracyM,
        p_mocked: p.mocked,
        // The server trusts the device time only for offline punches; one that arrives late counts as offline.
        p_offline: p.offline || p.attempts > 0 || Date.now() - Date.parse(p.deviceTime) > LATE_MS,
        p_selfie_path: selfiePath,
      } as unknown as RecordPunchArgs;
      const { error } = await supabase.rpc('record_punch', args);
      return { error };
    },
    deleteFile: async (uri) => {
      const file = new File(uri);
      if (file.exists) file.delete();
    },
  };
}

/**
 * Keeps the punch queue flowing: syncs on open, when the app comes back to the foreground and when
 * the internet returns. Counts are for one business when `businessId` is given.
 */
export function usePunchSync(businessId?: string | null) {
  const queryClient = useQueryClient();
  const userId = useSession().session?.user.id;
  const punches = usePunchQueue((s) => s.punches).filter((p) => p.userId === userId);

  const syncNow = useCallback(async () => {
    if (!userId) return;
    const result = await syncPunches(makeSyncDeps(userId));
    if (result.synced > 0) await queryClient.invalidateQueries({ queryKey: ['attendance'] });
  }, [queryClient, userId]);

  useEffect(() => {
    void syncNow();
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') void syncNow();
    });
    const network = Network.addNetworkStateListener((s) => {
      if (s.isConnected && s.isInternetReachable !== false) void syncNow();
    });
    return () => {
      appState.remove();
      network.remove();
    };
  }, [syncNow]);

  const mine = businessId ? punches.filter((p) => p.businessId === businessId) : punches;
  return {
    pendingCount: mine.filter((p) => p.status === 'pending').length,
    failed: mine.filter((p) => p.status === 'failed'),
    syncNow,
    dismiss: dismissPunch,
  };
}

/** Removes a refused punch (and its photo) from the device after the worker has seen why. */
function dismissPunch(p: QueuedPunch) {
  if (p.selfieUri) void makeSyncDeps(p.userId).deleteFile(p.selfieUri).catch(() => undefined);
  usePunchQueue.getState().remove(p.clientUuid);
}

/**
 * Every refused punch of the signed-in person, whatever the business, including one they have since
 * been removed from (they would otherwise never learn why their punch didn't count).
 */
export function useFailedPunches() {
  const userId = useSession().session?.user.id;
  const failed = usePunchQueue((s) => s.punches).filter((p) => p.userId === userId && p.status === 'failed');
  return { failed, dismiss: dismissPunch };
}

/** Sends waiting punches in the background on every screen; mounted once at the app root. */
export function BackgroundPunchSync() {
  usePunchSync();
  return null;
}
