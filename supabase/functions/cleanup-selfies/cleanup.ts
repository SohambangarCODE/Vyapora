// The nightly selfie cleanup, free of Deno and Supabase imports so it can be tested with Vitest.
// Design: docs/superpowers/specs/2026-12-24-phase-2b-cleanup-design.md

export interface CleanupDeps {
  /** True when no run started within the last hour (and records this one). */
  claimRun(): Promise<boolean>;
  /** Up to `limit` expired selfie paths, oldest first. */
  expiredPaths(limit: number): Promise<string[]>;
  /** Deletes the files; throws on a storage error. Files already gone are not an error. */
  removeFiles(paths: string[]): Promise<void>;
  /** Clears the punches' selfie paths and records when; returns punches changed. */
  markDeleted(paths: string[]): Promise<number>;
  /** Records that this run finished without error. */
  finishRun(): Promise<void>;
}

export interface CleanupResult {
  skipped: boolean;
  removed: number;
  marked: number;
}

/**
 * Deletes up to `limit` expired selfies, then marks their punches. Files are deleted before punches are
 * marked, so a storage error leaves the punches pointing at their files and the next run retries them.
 */
export async function runCleanup(deps: CleanupDeps, limit = 1000): Promise<CleanupResult> {
  if (!(await deps.claimRun())) return { skipped: true, removed: 0, marked: 0 };
  const paths = await deps.expiredPaths(limit);
  if (paths.length === 0) {
    await deps.finishRun();
    return { skipped: false, removed: 0, marked: 0 };
  }
  await deps.removeFiles(paths);
  const marked = await deps.markDeleted(paths);
  await deps.finishRun();
  return { skipped: false, removed: paths.length, marked };
}
