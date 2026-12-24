import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createStaff, finalizeMonth, ownerWithBusiness } from './fixtures';
import { asService, asUser, createTestDb, createUser, rows, type Db } from './harness';

describe('selfie and invite-attempt cleanup', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let staffId: string;

  /** A punch `daysAgo` days old with its own selfie path; returns the path. */
  const punch = async (daysAgo: number, path = `${biz}/${staffId}/${randomUUID()}.jpg`) => {
    await db.query(
      `insert into public.attendance_events (business_id, staff_id, kind, punched_at, status, source, selfie_path)
       values ($1, $2, 'in', now() - make_interval(days => $3), 'ok', 'self', $4)`,
      [biz, staffId, daysAgo, path],
    );
    return path;
  };
  const file = (name: string, daysAgo: number) =>
    db.query(
      `insert into storage.objects (bucket_id, name, created_at) values ('selfies', $1, now() - make_interval(days => $2))`,
      [name, daysAgo],
    );
  const expired = (limit = 1000) =>
    asService(db, async (tx) =>
      (
        await rows<{ p: string }>(tx, 'select p from public.expired_selfie_paths($1) as p', [limit])
      ).map((r) => r.p),
    );
  const mark = (paths: string[]) =>
    asService(
      db,
      async (tx) =>
        (await rows<{ n: number }>(tx, 'select public.mark_selfies_deleted($1) as n', [paths]))[0]!
          .n,
    );
  const punchRow = async (path: string) =>
    (
      await rows<{ selfie_path: string | null }>(
        db,
        'select selfie_path from public.attendance_events where selfie_path = $1',
        [path],
      )
    )[0];

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'cleanowner'));
    staffId = await asUser(db, owner, (tx) =>
      createStaff(tx, biz, { name: 'Clean Staff', joinDate: '2020-01-01' }),
    );
  });

  it('stops at the limit', async () => {
    const a = await punch(900);
    const b = await punch(800);
    await punch(700);
    expect(await expired(2)).toEqual([a, b]);
  });

  it('picks selfies of punches older than 90 days, oldest first, and leaves younger ones', async () => {
    const old91 = await punch(91);
    const old120 = await punch(120);
    const young = await punch(89);
    const got = await expired();
    expect(got.indexOf(old120)).toBeGreaterThanOrEqual(0);
    expect(got.indexOf(old120)).toBeLessThan(got.indexOf(old91));
    expect(got).not.toContain(young);
  });

  it('also picks old files no punch points to, never a file a recent punch uses', async () => {
    const orphan = `${biz}/${staffId}/orphan-${randomUUID()}.jpg`;
    await file(orphan, 100);
    const recent = await punch(10);
    await file(recent, 100);
    const got = await expired();
    expect(got).toContain(orphan);
    expect(got).not.toContain(recent);
  });

  it('marking keeps the punch, clears the path and records when', async () => {
    const path = await punch(95);
    const id = (
      await rows<{ id: string }>(
        db,
        'select id from public.attendance_events where selfie_path = $1',
        [path],
      )
    )[0]!.id;
    expect(await mark([path])).toBe(1);
    const [row] = await rows<{ selfie_path: string | null; selfie_deleted_at: string | null }>(
      db,
      'select selfie_path, selfie_deleted_at from public.attendance_events where id = $1',
      [id],
    );
    expect(row!.selfie_path).toBeNull();
    expect(row!.selfie_deleted_at).not.toBeNull();
    expect(await expired()).not.toContain(path);
  });

  it('marking ignores punches younger than 90 days', async () => {
    const path = await punch(30);
    expect(await mark([path])).toBe(0);
    expect((await punchRow(path))?.selfie_path).toBe(path);
  });

  it('clearing a selfie works in a finalized month', async () => {
    const { owner: o2, biz: b2 } = await ownerWithBusiness(db, 'cleanlocked');
    const s2 = await asUser(db, o2, (tx) =>
      createStaff(tx, b2, { name: 'Locked Staff', joinDate: '2026-01-01' }),
    );
    const path = `${b2}/${s2}/${randomUUID()}.jpg`;
    await db.query(
      `insert into public.attendance_events (business_id, staff_id, kind, punched_at, status, source, selfie_path)
       values ($1, $2, 'in', '2026-01-10 04:00+00', 'ok', 'self', $3)`,
      [b2, s2, path],
    );
    await finalizeMonth(db, o2, b2, '2026-01-01');
    expect(await mark([path])).toBe(1);
  });

  it('a run is claimed once per hour', async () => {
    const claim = () =>
      asService(
        db,
        async (tx) =>
          (
            await rows<{ ok: boolean }>(
              tx,
              "select public.claim_maintenance_run('test-job', '1 hour') as ok",
            )
          )[0]!.ok,
      );
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
    await db.query(
      "update public.maintenance_runs set last_run_at = now() - interval '2 hours' where job = 'test-job'",
    );
    expect(await claim()).toBe(true);
  });

  it('invite attempts older than 30 days are deleted, recent ones kept', async () => {
    const user = await createUser(db, 'attempts@example.com');
    await db.query(
      `insert into public.invite_attempts (user_id, attempted_at) values ($1, now() - interval '31 days'), ($1, now() - interval '5 days')`,
      [user],
    );
    const [r] = await asService(db, (tx) =>
      rows<{ n: number }>(tx, 'select public.cleanup_invite_attempts() as n'),
    );
    expect(r!.n).toBeGreaterThanOrEqual(1);
    const left = await rows(db, 'select 1 from public.invite_attempts where user_id = $1', [user]);
    expect(left).toHaveLength(1);
  });

  it('the nightly trigger fails loudly when the project URL secret is missing', async () => {
    await expect(db.query('select public.trigger_selfie_cleanup()')).rejects.toThrow(
      /MISSING_PROJECT_URL/,
    );
  });

  it('a finished run records when the job last succeeded', async () => {
    await asService(db, async (tx) => {
      await tx.query("select public.claim_maintenance_run('ok-job', '1 hour')");
      await tx.query("select public.finish_maintenance_run('ok-job')");
    });
    const [r] = await rows<{ ok: boolean }>(
      db,
      "select last_ok_at > now() - interval '1 minute' as ok from public.maintenance_runs where job = 'ok-job'",
    );
    expect(r?.ok).toBe(true);
  });

  it('signed-in users cannot call the cleanup functions', async () => {
    for (const sql of [
      "select public.claim_maintenance_run('x', '1 hour')",
      'select public.expired_selfie_paths(10)',
      "select public.mark_selfies_deleted(array['x'])",
      'select public.cleanup_invite_attempts()',
      "select public.finish_maintenance_run('x')",
      'select public.trigger_selfie_cleanup()',
    ]) {
      await expect(asUser(db, owner, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/);
    }
  });
});
