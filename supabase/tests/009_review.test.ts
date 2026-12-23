import { beforeAll, describe, expect, it } from 'vitest';
import { joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('punch review', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let worker: { user: string; staffId: string };
  /** Local date `offset` days from today, YYYY-MM-DD. */
  let day: (offset: number) => Promise<string>;

  const punchAt = async (staffId: string, kind: 'in' | 'out', local: string, status = 'ok') =>
    (await rows<{ id: string }>(db, `
      insert into public.attendance_events (business_id, staff_id, kind, punched_at, status, flags, source)
      values ($1, $2, $3::public.punch_kind, ($4::timestamp at time zone 'Asia/Kolkata'), $5,
              case when $5 = 'flagged' then '{outside_geofence}'::text[] else '{}'::text[] end, 'self') returning id`,
      [biz, staffId, kind, local, status]))[0]!.id;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'reviewowner'));
    worker = await joinedWorker(db, owner, biz, 'reviewed');
    day = async (offset) =>
      (await rows<{ d: string }>(db, "select to_char(public.local_today($1) + $2::int, 'YYYY-MM-DD') as d", [biz, offset]))[0]!.d;
  });

  it('approving a flagged punch records who and when, audited', async () => {
    const id = await punchAt(worker.staffId, 'in', '2026-12-01 09:00', 'flagged');
    await asUser(db, owner, (tx) => tx.query('select public.review_punch($1, true, null)', [id]));
    const [e] = await rows<{ status: string; reviewed_by: string; reviewed_at: string | null }>(db,
      'select status, reviewed_by, reviewed_at from public.attendance_events where id = $1', [id]);
    expect(e!.status).toBe('approved');
    expect(e!.reviewed_by).toBe(owner);
    expect(e!.reviewed_at).not.toBeNull();
    expect(await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'punch.approved'", [id])).toHaveLength(1);
  });

  it('rejecting, correcting or adding a punch needs a note', async () => {
    const id = await punchAt(worker.staffId, 'in', '2026-12-02 09:00', 'flagged');
    await expect(asUser(db, owner, (tx) => tx.query("select public.review_punch($1, false, '  ')", [id]))).rejects.toThrow('NOTE_REQUIRED');
    await expect(asUser(db, owner, (tx) => tx.query("select public.correct_punch($1, now(), null)", [id]))).rejects.toThrow('NOTE_REQUIRED');
    await expect(asUser(db, owner, (tx) => tx.query("select public.add_manual_punch($1, 'out', now(), '')", [worker.staffId]))).rejects.toThrow('NOTE_REQUIRED');
    await expect(asUser(db, owner, (tx) => tx.query("select public.override_attendance_day($1, '2026-12-02', 'present', null)", [worker.staffId]))).rejects.toThrow('NOTE_REQUIRED');
  });

  it("correcting yesterday's punch rejects the old one, adds a manager punch and refreshes the stored day", async () => {
    const w = await joinedWorker(db, owner, biz, 'corrected');
    const y = await day(-1);
    const wrongIn = await punchAt(w.staffId, 'in', `${y} 10:00`);
    await punchAt(w.staffId, 'out', `${y} 18:00`);
    expect((await rows<{ worked_minutes: number }>(db, 'select worked_minutes from public.attendance_days where staff_id = $1 and on_date = $2::date', [w.staffId, y]))[0]!.worked_minutes).toBe(480);

    const newId = (await asUser(db, owner, (tx) => rows<{ id: string }>(tx,
      "select public.correct_punch($1, ($2::timestamp at time zone 'Asia/Kolkata'), 'Forgot to punch at 09:00') as id", [wrongIn, `${y} 09:00`])))[0]!.id;

    expect((await rows<{ status: string }>(db, 'select status from public.attendance_events where id = $1', [wrongIn]))[0]!.status).toBe('rejected');
    const [added] = await rows<{ source: string; status: string; kind: string }>(db, 'select source, status, kind from public.attendance_events where id = $1', [newId]);
    expect(added).toEqual({ source: 'manager', status: 'approved', kind: 'in' });
    expect((await rows<{ worked_minutes: number }>(db, 'select worked_minutes from public.attendance_days where staff_id = $1 and on_date = $2::date', [w.staffId, y]))[0]!.worked_minutes).toBe(540);
    expect(await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'punch.corrected'", [newId])).toHaveLength(1);
  });

  it('a manager cannot review their own punches, and staff cannot call review functions', async () => {
    const manager = await joinedWorker(db, owner, biz, 'selfreviewer', 'manager');
    const own = await punchAt(manager.staffId, 'in', '2026-12-03 09:00', 'flagged');
    await expect(asUser(db, manager.user, (tx) => tx.query('select public.review_punch($1, true, null)', [own]))).rejects.toThrow('NOT_ALLOWED');
    const other = await punchAt(worker.staffId, 'in', '2026-12-03 09:00', 'flagged');
    await asUser(db, manager.user, (tx) => tx.query('select public.review_punch($1, true, null)', [other]));
    await expect(asUser(db, worker.user, (tx) => tx.query('select public.review_punch($1, true, null)', [other]))).rejects.toThrow('NOT_ALLOWED');
    await expect(asUser(db, worker.user, (tx) => tx.query("select public.add_manual_punch($1, 'in', now(), 'me')", [worker.staffId]))).rejects.toThrow('NOT_ALLOWED');
  });

  it('approving leave for last week refreshes those days to leave', async () => {
    const w = await joinedWorker(db, owner, biz, 'lastweek');
    await db.query("update public.staff set join_date = '2026-01-01' where id = $1", [w.staffId]);
    const [from, to] = [await day(-7), await day(-6)];
    await asUser(db, owner, (tx) => tx.query('select public.rollup_attendance($1, $2::date)', [biz, from]));
    expect((await rows<{ status: string }>(db, 'select status::text as status from public.attendance_days where staff_id = $1 and on_date = $2::date', [w.staffId, from]))[0]!.status)
      .not.toBe('leave');
    const typeId = (await rows<{ id: string }>(db, "select id from public.leave_types where business_id = $1 and name = 'Sick leave'", [biz]))[0]!.id;
    const req = (await asUser(db, w.user, (tx) => rows<{ id: string }>(tx, 'select public.request_leave($1, $2, $3::date, $4::date, null) as id', [biz, typeId, from, to])))[0]!.id;
    await asUser(db, owner, (tx) => tx.query('select public.decide_leave($1, true, null)', [req]));
    const stored = await rows<{ status: string }>(db, 'select status::text as status from public.attendance_days where staff_id = $1 and on_date between $2::date and $3::date order by on_date', [w.staffId, from, to]);
    expect(stored.map((s) => s.status)).toEqual(['leave', 'leave']);
  });
});
