import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createStaff, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createPgliteDb, createTestDb, createUser, rows, type Db, type Tx } from './harness';

const PHASE1_TABLES = [
  'shifts', 'staff', 'staff_pay', 'invites', 'invite_attempts', 'attendance_events',
  'holidays', 'leave_types', 'leave_requests', 'attendance_days',
];

describe('grants on projects that hand out default table privileges', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createPgliteDb({ legacyDefaultGrants: true });
  });

  it('anon gets nothing on any Phase 1 table', async () => {
    const r = await rows<{ t: string; p: string }>(
      db,
      `select t, p from unnest($1::text[]) t, unnest(array['select','insert','update','delete']) p
       where has_table_privilege('anon', 'public.' || t, p)`,
      [PHASE1_TABLES],
    );
    expect(r).toEqual([]);
  });

  it('authenticated keeps only the column grants the migrations give', async () => {
    const check = async (table: string, column: string, priv: string) =>
      (await rows<{ ok: boolean }>(db, 'select has_column_privilege($1, $2, $3, $4) as ok', ['authenticated', `public.${table}`, column, priv]))[0]!.ok;
    expect(await check('shifts', 'is_default', 'UPDATE')).toBe(false);
    expect(await check('shifts', 'start_time', 'UPDATE')).toBe(true);
    expect(await check('staff', 'user_id', 'UPDATE')).toBe(false);
    expect(await check('attendance_events', 'status', 'UPDATE')).toBe(false);
    expect(await check('attendance_days', 'status', 'UPDATE')).toBe(false);
    const writes = await rows<{ t: string; p: string }>(
      db,
      `select t, p from unnest(array['attendance_events','attendance_days','invites','invite_attempts','leave_requests','staff','staff_pay']) t,
         unnest(array['insert','delete','truncate']) p
       where has_table_privilege('authenticated', 'public.' || t, p)`,
    );
    expect(writes).toEqual([]);
  });
});

describe('review fixes', () => {
  let db: Db;
  let owner: string;
  let biz: string;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'fixowner'));
  });

  const setActive = (tx: Tx, staffId: string, active: boolean) =>
    tx.query('select public.set_staff_active($1, $2)', [staffId, active]);

  const punch = (tx: Tx, clientUuid: string, selfiePath: string | null) =>
    rows<{ id: string }>(
      tx,
      `select public.record_punch($1::uuid, $2::uuid, 'in', now(), null, null, null, false, false, $3) as id`,
      [clientUuid, biz, selfiePath],
    );

  it('reactivating a worker who had joined gives them their access back', async () => {
    const w = await joinedWorker(db, owner, biz, 'comeback');
    await asUser(db, owner, (tx) => setActive(tx, w.staffId, false));
    await asUser(db, owner, (tx) => setActive(tx, w.staffId, true));
    const [m] = await rows<{ status: string; staff_id: string }>(
      db, 'select status, staff_id from public.memberships where business_id = $1 and user_id = $2', [biz, w.user]);
    expect(m).toEqual({ status: 'active', staff_id: w.staffId });
    const [p] = await asUser(db, w.user, (tx) => punch(tx, randomUUID(), null));
    expect(p!.id).toBeTruthy();
  });

  it('reactivating an old record of someone who rejoined under a new one frees it for a new invite', async () => {
    const w = await joinedWorker(db, owner, biz, 'rejoiner');
    await asUser(db, owner, (tx) => setActive(tx, w.staffId, false));
    // They came back and joined again under a fresh staff record.
    const fresh = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: 'rejoiner again' }));
    await db.query('update public.staff set user_id = $1 where id = $2', [w.user, fresh]);
    await db.query("update public.memberships set status = 'active', staff_id = $3 where business_id = $1 and user_id = $2", [biz, w.user, fresh]);

    await asUser(db, owner, (tx) => setActive(tx, w.staffId, true));
    const [old] = await rows<{ active: boolean; user_id: string | null }>(db, 'select active, user_id from public.staff where id = $1', [w.staffId]);
    expect(old).toEqual({ active: true, user_id: null });
    const [m] = await rows<{ staff_id: string }>(db, 'select staff_id from public.memberships where business_id = $1 and user_id = $2', [biz, w.user]);
    expect(m!.staff_id).toBe(fresh);
    const code = await asUser(db, owner, (tx) => rows<{ c: string }>(tx, 'select public.create_invite($1) as c', [w.staffId]));
    expect(code[0]!.c).toMatch(/^[A-Z0-9]{6}$/);
  });

  it("a punch may only point at its own selfie path; anything else is dropped and flagged no_selfie", async () => {
    const w = await joinedWorker(db, owner, biz, 'selfiecheck');
    const other = await joinedWorker(db, owner, biz, 'selfieother');
    const good = randomUUID();
    const bad = randomUUID();
    const [g] = await asUser(db, w.user, (tx) => punch(tx, good, `${biz}/${w.staffId}/${good}.jpg`));
    const [b] = await asUser(db, w.user, (tx) => punch(tx, bad, `${biz}/${other.staffId}/${randomUUID()}.jpg`));
    const ev = async (id: string) =>
      (await rows<{ selfie_path: string | null; flags: string[] }>(db, 'select selfie_path, flags from public.attendance_events where id = $1', [id]))[0]!;
    expect(await ev(g!.id)).toEqual({ selfie_path: `${biz}/${w.staffId}/${good}.jpg`, flags: ['no_shop_location', 'no_location'] });
    expect(await ev(b!.id)).toEqual({ selfie_path: null, flags: ['no_shop_location', 'no_location', 'no_selfie'] });
  });

  it('punches are indexed by staff and time for the per-person day queries', async () => {
    const r = await rows<{ indexdef: string }>(db, "select indexdef from pg_indexes where tablename = 'attendance_events'");
    expect(r.some((i) => /\(staff_id, punched_at\)/.test(i.indexdef))).toBe(true);
  });

  it('a signed-in user with no staff record cannot punch', async () => {
    const stranger = await createUser(db, 'stranger@test.dev');
    await expect(asUser(db, stranger, (tx) => punch(tx, randomUUID(), null))).rejects.toThrow(/NOT_A_STAFF_MEMBER/);
  });
});
