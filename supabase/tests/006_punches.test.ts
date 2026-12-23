import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db, type Tx } from './harness';

const SHOP = { lat: 18.5204, lng: 73.8567 };

interface PunchArgs {
  clientUuid?: string;
  kind?: 'in' | 'out';
  deviceTime?: Date;
  lat?: number | null;
  lng?: number | null;
  accuracyM?: number | null;
  mocked?: boolean;
  offline?: boolean;
  selfiePath?: string | null;
}

async function punch(tx: Tx, biz: string, a: PunchArgs = {}): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    // By default the selfie path is the caller's own, as the app uploads it: <business>/<staff>/<punch>.jpg.
    `select public.record_punch($1::uuid, $2::uuid, $3::public.punch_kind, $4::timestamptz, $5, $6, $7, $8, $9,
       coalesce($10, case when $11 then $2 || '/' ||
         (select s.id from public.staff s where s.business_id = $2::uuid and s.user_id = auth.uid() and s.active)::text
         || '/' || $1 || '.jpg' end)) as id`,
    [
      a.clientUuid ?? randomUUID(),
      biz,
      a.kind ?? 'in',
      (a.deviceTime ?? new Date()).toISOString(),
      a.lat === undefined ? SHOP.lat : a.lat,
      a.lng === undefined ? SHOP.lng : a.lng,
      a.accuracyM === undefined ? 12 : a.accuracyM,
      a.mocked ?? false,
      a.offline ?? false,
      a.selfiePath ?? null,
      a.selfiePath === undefined,
    ],
  );
  return r!.id;
}

type Event = { flags: string[]; status: string; punched_at: Date; server_time: Date; source: string };
const event = async (db: Db, id: string) =>
  (await rows<Event>(db, 'select flags, status, punched_at, server_time, source from public.attendance_events where id = $1', [id]))[0]!;

describe('punches', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let worker: { user: string; staffId: string };

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'punchowner'));
    await db.query('update public.businesses set lat = $2, lng = $3, geofence_radius_m = 150 where id = $1', [biz, SHOP.lat, SHOP.lng]);
    worker = await joinedWorker(db, owner, biz, 'puncher');
  });

  it('distance between two Pune points 0.0016° of longitude apart is about 169 m', async () => {
    const [r] = await rows<{ d: number }>(db, 'select public.distance_m(18.5204, 73.8567, 18.5204, 73.8583) as d');
    expect(r!.d).toBeGreaterThan(165);
    expect(r!.d).toBeLessThan(172);
  });

  it('a punch at the shop is ok with no flags and stamped with server time', async () => {
    const id = await asUser(db, worker.user, (tx) => punch(tx, biz));
    const e = await event(db, id);
    expect(e.flags).toEqual([]);
    expect(e.status).toBe('ok');
    expect(e.source).toBe('self');
    expect(new Date(e.punched_at).getTime()).toBe(new Date(e.server_time).getTime());
  });

  it('a punch about 200 m away is flagged outside_geofence', async () => {
    const id = await asUser(db, worker.user, (tx) => punch(tx, biz, { lng: SHOP.lng + 0.0019 }));
    const e = await event(db, id);
    expect(e.flags).toEqual(['outside_geofence']);
    expect(e.status).toBe('flagged');
  });

  it('a punch for a business without a shop location is kept and flagged no_shop_location', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'nolocation');
    const w = await joinedWorker(db, o, b, 'nolocworker');
    const id = await asUser(db, w.user, (tx) => punch(tx, b));
    expect((await event(db, id)).flags).toEqual(['no_shop_location']);
  });

  it('low accuracy, mock location, no location and a missing selfie are flagged', async () => {
    const a = await asUser(db, worker.user, (tx) => punch(tx, biz, { accuracyM: 250, mocked: true, selfiePath: null }));
    expect((await event(db, a)).flags.sort()).toEqual(['low_accuracy', 'mock_location', 'no_selfie']);
    const b = await asUser(db, worker.user, (tx) => punch(tx, biz, { lat: null, lng: null, accuracyM: null }));
    expect((await event(db, b)).flags).toEqual(['no_location']);
  });

  it('an online punch whose device clock is 15 minutes off is flagged clock_mismatch and uses server time', async () => {
    const skewed = new Date(Date.now() - 15 * 60_000);
    const id = await asUser(db, worker.user, (tx) => punch(tx, biz, { deviceTime: skewed }));
    const e = await event(db, id);
    expect(e.flags).toEqual(['clock_mismatch']);
    expect(Math.abs(new Date(e.punched_at).getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('an offline punch synced 2 hours later keeps its device time and is flagged synced_late', async () => {
    const then = new Date(Date.now() - 2 * 3600_000);
    const id = await asUser(db, worker.user, (tx) => punch(tx, biz, { deviceTime: then, offline: true }));
    const e = await event(db, id);
    expect(e.flags).toEqual(['synced_late']);
    expect(new Date(e.punched_at).getTime()).toBe(then.getTime());
  });

  it('an offline punch with a device time in the future is stamped with server time', async () => {
    const future = new Date(Date.now() + 3600_000);
    const id = await asUser(db, worker.user, (tx) => punch(tx, biz, { deviceTime: future, offline: true }));
    expect(new Date((await event(db, id)).punched_at).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('sending the same client_uuid twice stores one punch and returns the same id', async () => {
    const clientUuid = randomUUID();
    const first = await asUser(db, worker.user, (tx) => punch(tx, biz, { clientUuid }));
    const second = await asUser(db, worker.user, (tx) => punch(tx, biz, { clientUuid }));
    expect(second).toBe(first);
    expect(await rows(db, 'select 1 from public.attendance_events where client_uuid = $1', [clientUuid])).toHaveLength(1);
  });

  it('a deactivated worker is refused with NOT_A_STAFF_MEMBER, and so is an owner without a staff record', async () => {
    const leaver = await joinedWorker(db, owner, biz, 'deactivated');
    await asUser(db, owner, (tx) => tx.query('select public.set_staff_active($1, false)', [leaver.staffId]));
    await expect(asUser(db, leaver.user, (tx) => punch(tx, biz))).rejects.toThrow('NOT_A_STAFF_MEMBER');
    await expect(asUser(db, owner, (tx) => punch(tx, biz))).rejects.toThrow('NOT_A_STAFF_MEMBER');
  });

  it('punching with attendance switched off fails with MODULE_DISABLED', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'noattendance');
    const w = await joinedWorker(db, o, b, 'noattworker');
    await db.query("update public.business_modules set enabled = false where business_id = $1 and module_key = 'attendance'", [b]);
    await expect(asUser(db, w.user, (tx) => punch(tx, b))).rejects.toThrow('MODULE_DISABLED');
  });

  it('a worker sees only their own punches; a manager sees all of the business; another business sees none', async () => {
    const other = await joinedWorker(db, owner, biz, 'coworker');
    await asUser(db, other.user, (tx) => punch(tx, biz));
    const manager = await joinedWorker(db, owner, biz, 'punchmgr', 'manager');
    const { owner: outsider } = await ownerWithBusiness(db, 'punchoutsider');

    const mine = await asUser(db, other.user, (tx) => rows<{ staff_id: string }>(tx, 'select distinct staff_id from public.attendance_events'));
    expect(mine).toEqual([{ staff_id: other.staffId }]);
    const all = await asUser(db, manager.user, (tx) => rows<{ staff_id: string }>(tx, 'select distinct staff_id from public.attendance_events where business_id = $1', [biz]));
    expect(all.map((r) => r.staff_id).sort()).toEqual([worker.staffId, other.staffId].sort());
    expect(await asUser(db, outsider, (tx) => rows(tx, 'select 1 from public.attendance_events'))).toEqual([]);
    await expect(asUser(db, other.user, (tx) => tx.query("update public.attendance_events set status = 'approved'"))).rejects.toThrow(/permission denied/);
  });

  it('a worker can upload a selfie only into their own folder; the owner can read it; a co-worker cannot', async () => {
    const own = `${biz}/${worker.staffId}/${randomUUID()}.jpg`;
    await asUser(db, worker.user, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('selfies', $1)", [own]));
    const coworker = await joinedWorker(db, owner, biz, 'selfiecoworker');
    await expect(asUser(db, worker.user, (tx) =>
      tx.query("insert into storage.objects (bucket_id, name) values ('selfies', $1)", [`${biz}/${coworker.staffId}/fake.jpg`]),
    )).rejects.toThrow(/row-level security/);
    expect(await asUser(db, owner, (tx) => rows(tx, 'select 1 from storage.objects where name = $1', [own]))).toHaveLength(1);
    expect(await asUser(db, coworker.user, (tx) => rows(tx, 'select 1 from storage.objects where name = $1', [own]))).toEqual([]);
    expect(await asUser(db, worker.user, (tx) => rows(tx, 'select 1 from storage.objects where name = $1', [own]))).toHaveLength(1);
  });
});
