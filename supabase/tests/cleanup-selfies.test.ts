import { describe, expect, it, vi } from 'vitest';
import { runCleanup, type CleanupDeps } from '../functions/cleanup-selfies/cleanup';

const deps = (over: Partial<CleanupDeps> = {}) => {
  const calls: string[] = [];
  const d: CleanupDeps = {
    claimRun: vi.fn(async () => true),
    expiredPaths: vi.fn(async () => ['a.jpg', 'b.jpg']),
    removeFiles: vi.fn(async () => {
      calls.push('remove');
    }),
    markDeleted: vi.fn(async () => {
      calls.push('mark');
      return 2;
    }),
    finishRun: vi.fn(async () => {
      calls.push('finish');
    }),
    ...over,
  };
  return { d, calls };
};

describe('runCleanup', () => {
  it('does nothing when a run started within the hour', async () => {
    const { d } = deps({ claimRun: vi.fn(async () => false) });
    expect(await runCleanup(d)).toEqual({ skipped: true, removed: 0, marked: 0 });
    expect(d.expiredPaths).not.toHaveBeenCalled();
    expect(d.finishRun).not.toHaveBeenCalled();
  });

  it('removes the expired files then marks those punches', async () => {
    const { d, calls } = deps();
    expect(await runCleanup(d)).toEqual({ skipped: false, removed: 2, marked: 2 });
    expect(d.removeFiles).toHaveBeenCalledWith(['a.jpg', 'b.jpg']);
    expect(d.markDeleted).toHaveBeenCalledWith(['a.jpg', 'b.jpg']);
    expect(calls).toEqual(['remove', 'mark', 'finish']);
  });

  it('asks for at most the limit', async () => {
    const { d } = deps();
    await runCleanup(d, 1000);
    expect(d.expiredPaths).toHaveBeenCalledWith(1000);
  });

  it('nothing expired means no storage call', async () => {
    const { d } = deps({ expiredPaths: vi.fn(async () => []) });
    expect(await runCleanup(d)).toEqual({ skipped: false, removed: 0, marked: 0 });
    expect(d.removeFiles).not.toHaveBeenCalled();
    expect(d.finishRun).toHaveBeenCalled();
  });

  it('a storage error marks nothing', async () => {
    const { d } = deps({
      removeFiles: vi.fn(async () => Promise.reject(new Error('storage down'))),
    });
    await expect(runCleanup(d)).rejects.toThrow('storage down');
    expect(d.markDeleted).not.toHaveBeenCalled();
    expect(d.finishRun).not.toHaveBeenCalled();
  });
});
