import { mapRpcError } from '@/business/map-rpc-error';
import type { QueuedPunch } from './punch-queue';

export interface UploadError {
  message: string;
  /** HTTP status; absent when the request never got an answer (offline). */
  status?: number;
  /** The photo is no longer on the phone. */
  missingFile?: boolean;
}

export interface SyncDeps {
  /** The signed-in user: only their punches are sent. */
  userId: string;
  list(): QueuedPunch[];
  update(clientUuid: string, patch: Partial<QueuedPunch>): void;
  remove(clientUuid: string): void;
  uploadSelfie(path: string, uri: string): Promise<{ error: UploadError | null }>;
  recordPunch(p: QueuedPunch, selfiePath: string | null): Promise<{ error: { message: string } | null }>;
  deleteFile(uri: string): Promise<void>;
}

/** Refusals that will never succeed on retry: mark the punch failed and tell the worker why. */
const PERMANENT = ['NOT_A_STAFF_MEMBER', 'MODULE_DISABLED', 'NOT_ALLOWED'];

/**
 * The storage server definitely won't take this photo (not ours to upload, too big, wrong type) or
 * it's gone from the phone: send the punch without it. Anything else — offline, server errors, rate
 * limits, an expired sign-in — is temporary, so keep the photo and try again later.
 */
function photoRefused(e: UploadError): boolean {
  if (e.missingFile) return true;
  if (e.status === 413 || e.status === 415) return true;
  return (e.status === 400 || e.status === 403) && /row-level security|policy|unauthorized to upload/i.test(e.message);
}

export const selfiePathFor = (p: Pick<QueuedPunch, 'businessId' | 'staffId' | 'clientUuid'>) =>
  `${p.businessId}/${p.staffId}/${p.clientUuid}.jpg`;

let inflight: Promise<{ synced: number; failed: number }> | null = null;

/**
 * Sends queued punches oldest first. Safe to call any time and from anywhere: calls made while a
 * run is going share it, and the server ignores a punch it already has (same client id).
 */
export function syncPunches(deps: SyncDeps): Promise<{ synced: number; failed: number }> {
  inflight ??= run(deps).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function run(deps: SyncDeps) {
  let synced = 0;
  let failed = 0;
  const pending = deps
    .list()
    .filter((p) => p.status === 'pending' && p.userId === deps.userId)
    .sort((a, b) => a.deviceTime.localeCompare(b.deviceTime));

  for (const p of pending) {
    let selfiePath: string | null = null;
    if (p.selfieUri) {
      selfiePath = selfiePathFor(p);
      if (!p.selfieUploaded) {
        const { error } = await deps.uploadSelfie(selfiePath, p.selfieUri);
        if (!error || error.status === 409 || /already exists/i.test(error.message)) {
          deps.update(p.clientUuid, { selfieUploaded: true });
        } else if (photoRefused(error)) {
          selfiePath = null;
        } else {
          deps.update(p.clientUuid, { attempts: p.attempts + 1 });
          break;
        }
      }
    }

    const { error } = await deps.recordPunch(p, selfiePath);
    if (!error) {
      if (p.selfieUri) await deps.deleteFile(p.selfieUri).catch(() => undefined);
      deps.remove(p.clientUuid);
      synced++;
    } else if (PERMANENT.some((code) => error.message.includes(code))) {
      deps.update(p.clientUuid, { status: 'failed', lastError: mapRpcError(error) });
      failed++;
    } else {
      deps.update(p.clientUuid, { attempts: p.attempts + 1 });
      break;
    }
  }
  return { synced, failed };
}
