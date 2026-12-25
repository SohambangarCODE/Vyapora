// The nightly cleanup (selfies, then workshop job photos), free of Deno and Supabase imports so it can be
// tested with Vitest. Designs: docs/superpowers/specs/2026-12-24-phase-2b-cleanup-design.md and
// docs/superpowers/specs/2026-12-25-phase-4a-workshop-design.md (photos kept 90 days after a job closes).

export interface CleanupDeps {
  /** True when no run started within the last hour (and records this one). */
  claimRun(): Promise<boolean>;
  /** Up to `limit` expired selfie paths, oldest first. */
  expiredPaths(limit: number): Promise<string[]>;
  /** Deletes the selfie files; throws on a storage error. Files already gone are not an error. */
  removeFiles(paths: string[]): Promise<void>;
  /** Clears the punches' selfie paths and records when; returns punches changed. */
  markDeleted(paths: string[]): Promise<number>;
  /** Up to `limit` expired job photo paths, oldest first. */
  expiredJobPhotos(limit: number): Promise<string[]>;
  /** Deletes the job photo files; throws on a storage error. */
  removeJobPhotos(paths: string[]): Promise<void>;
  /** Records the job photos as deleted; returns rows changed. */
  markJobPhotosDeleted(paths: string[]): Promise<number>;
  /** Records that this run finished without error. */
  finishRun(): Promise<void>;
}

export interface CleanupResult {
  skipped: boolean;
  removed: number;
  marked: number;
  photosRemoved: number;
  photosMarked: number;
}

/**
 * Deletes up to `limit` expired selfies and up to `limit` expired job photos. Files are deleted before their
 * rows are marked, so a storage error leaves the rows pointing at their files and the next run retries them.
 */
export async function runCleanup(deps: CleanupDeps, limit = 1000): Promise<CleanupResult> {
  const result: CleanupResult = {
    skipped: false,
    removed: 0,
    marked: 0,
    photosRemoved: 0,
    photosMarked: 0,
  };
  if (!(await deps.claimRun())) return { ...result, skipped: true };
  const paths = await deps.expiredPaths(limit);
  if (paths.length > 0) {
    await deps.removeFiles(paths);
    result.marked = await deps.markDeleted(paths);
    result.removed = paths.length;
  }
  const photos = await deps.expiredJobPhotos(limit);
  if (photos.length > 0) {
    await deps.removeJobPhotos(photos);
    result.photosMarked = await deps.markJobPhotosDeleted(photos);
    result.photosRemoved = photos.length;
  }
  await deps.finishRun();
  return result;
}
