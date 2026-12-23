import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createStaff, finalizeMonth, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

const JAN = '2026-01-01';
const LOCKED = /PAYROLL_LOCKED/;

describe('a finalized month is locked', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let staffId: string;
  let worker: { user: string; staffId: string };
  let event: string;
  let leaveType: string;
  let pendingLeave: string;
  let holiday: string;
  let adjustment: string;
  let runId: string;

  const asOwner = (sql: string, params: unknown[] = []) =>
    asUser(db, owner, (tx) => tx.query(sql, params));

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'lockowner'));
    staffId = await asUser(db, owner, (tx) =>
      createStaff(tx, biz, { name: 'Lock Staff', joinDate: '2025-01-01' }),
    );
    worker = await joinedWorker(db, owner, biz, 'lockworker');
    await db.query("update public.staff set join_date = '2025-01-01' where id = $1", [
      worker.staffId,
    ]);

    // Things that exist in January before it is finalized.
    const [ev] = await rows<{ id: string }>(
      db,
      `insert into public.attendance_events (business_id, staff_id, kind, punched_at, source, status, flags)
       values ($1, $2, 'in', '2026-01-06 04:00+00', 'self', 'flagged', '{outside_geofence}') returning id`,
      [biz, staffId],
    );
    event = ev!.id;
    await asOwner(
      "select public.override_attendance_day($1, '2026-01-08', 'present', 'forgot phone')",
      [staffId],
    );
    [{ id: leaveType }] = (await rows<{ id: string }>(
      db,
      'select id from public.leave_types where business_id = $1 and paid limit 1',
      [biz],
    )) as [{ id: string }];
    const [lr] = await rows<{ id: string }>(
      db,
      "insert into public.leave_requests (business_id, staff_id, leave_type_id, from_date, to_date) values ($1, $2, $3, '2026-01-20', '2026-01-21') returning id",
      [biz, worker.staffId, leaveType],
    );
    pendingLeave = lr!.id;
    const [h] = await asUser(db, owner, (tx) =>
      rows<{ id: string }>(
        tx,
        "insert into public.holidays (business_id, on_date, name) values ($1, '2026-01-26', 'Republic Day') returning id",
        [biz],
      ),
    );
    holiday = h!.id;
    const [a] = await asUser(db, owner, (tx) =>
      rows<{ id: string }>(
        tx,
        "select public.add_adjustment($1, $2::date, 'bonus', 100, null) as id",
        [staffId, JAN],
      ),
    );
    adjustment = a!.id;

    runId = await finalizeMonth(db, owner, biz, JAN);
  });

  it('after finalize, correcting, adding, approving or rejecting a punch in that month is refused with PAYROLL_LOCKED', async () => {
    await expect(
      asOwner("select public.correct_punch($1, '2026-01-06 03:30+00', 'was early')", [event]),
    ).rejects.toThrow(LOCKED);
    await expect(
      asOwner("select public.add_manual_punch($1, 'out', '2026-01-06 12:00+00', 'forgot')", [
        staffId,
      ]),
    ).rejects.toThrow(LOCKED);
    await expect(asOwner('select public.review_punch($1, true)', [event])).rejects.toThrow(LOCKED);
    await expect(
      asOwner("select public.review_punch($1, false, 'not here')", [event]),
    ).rejects.toThrow(LOCKED);
    // A local-date check: 31 Jan 20:00 UTC is 1 Feb in India, so that punch is not in January.
    await expect(
      asOwner("select public.add_manual_punch($1, 'in', '2026-01-31 20:00+00', 'feb')", [staffId]),
    ).resolves.toBeTruthy();
    // Changes that don't affect pay (clearing a selfie path) still work.
    await expect(
      db.query('update public.attendance_events set selfie_path = null where id = $1', [event]),
    ).resolves.toBeTruthy();
  });

  it('overriding or clearing a day in a finalized month is refused', async () => {
    await expect(
      asOwner("select public.override_attendance_day($1, '2026-01-07', 'present', 'x')", [staffId]),
    ).rejects.toThrow(LOCKED);
    await expect(
      asOwner("select public.clear_attendance_override($1, '2026-01-08')", [staffId]),
    ).rejects.toThrow(LOCKED);
  });

  it('deciding, requesting or cancelling leave touching a finalized month is refused', async () => {
    await expect(asOwner('select public.decide_leave($1, true)', [pendingLeave])).rejects.toThrow(
      LOCKED,
    );
    await expect(
      asOwner("select public.decide_leave($1, false, 'busy')", [pendingLeave]),
    ).rejects.toThrow(LOCKED);
    await expect(
      asUser(db, worker.user, (tx) => tx.query('select public.cancel_leave($1)', [pendingLeave])),
    ).rejects.toThrow(LOCKED);
    // A request whose range reaches into January.
    await expect(
      db.query(
        "insert into public.leave_requests (business_id, staff_id, leave_type_id, from_date, to_date) values ($1, $2, $3, '2025-12-30', '2026-01-02')",
        [biz, worker.staffId, leaveType],
      ),
    ).rejects.toThrow(LOCKED);
  });

  it('adding or deleting a holiday in a finalized month is refused', async () => {
    await expect(
      asOwner(
        "insert into public.holidays (business_id, on_date, name) values ($1, '2026-01-14', 'Sankranti')",
        [biz],
      ),
    ).rejects.toThrow(LOCKED);
    await expect(asOwner('delete from public.holidays where id = $1', [holiday])).rejects.toThrow(
      LOCKED,
    );
  });

  it('adding or deleting an adjustment for a finalized month is refused', async () => {
    await expect(
      asOwner("select public.add_adjustment($1, $2::date, 'fine', 50, null)", [staffId, JAN]),
    ).rejects.toThrow(LOCKED);
    await expect(asOwner('select public.delete_adjustment($1)', [adjustment])).rejects.toThrow(
      LOCKED,
    );
  });

  it("a worker's own late punch into a finalized month is kept and flagged after_payroll", async () => {
    const id = await asUser(
      db,
      worker.user,
      async (tx) =>
        (
          await rows<{ id: string }>(
            tx,
            `select public.record_punch($1::uuid, $2::uuid, 'in', '2026-01-09 04:00+00', null, null, null, false, true, null) as id`,
            [randomUUID(), biz],
          )
        )[0]!.id,
    );
    const [ev] = await rows<{ flags: string[]; status: string; punched_at: Date }>(
      db,
      'select flags, status, punched_at from public.attendance_events where id = $1',
      [id],
    );
    expect(ev!.flags).toContain('after_payroll');
    expect(ev!.status).toBe('flagged');
    expect(ev!.punched_at.toISOString()).toBe('2026-01-09T04:00:00.000Z');
  });

  it('months that are not finalized are not affected', async () => {
    await asOwner("select public.add_manual_punch($1, 'in', '2026-02-03 04:00+00', 'feb')", [
      staffId,
    ]);
    await asOwner("select public.override_attendance_day($1, '2026-02-04', 'present', 'ok')", [
      staffId,
    ]);
    await asOwner(
      "insert into public.holidays (business_id, on_date, name) values ($1, '2026-02-15', 'Shivratri')",
      [biz],
    );
    await asOwner("select public.add_adjustment($1, '2026-02-01', 'bonus', 10, null)", [staffId]);
    const [locked] = await rows<{ jan: boolean; feb: boolean }>(
      db,
      "select public.payroll_locked($1, '2026-01-31') as jan, public.payroll_locked($1, '2026-02-01') as feb",
      [biz],
    );
    expect(locked).toEqual({ jan: true, feb: false });
  });

  it('after unlock, the same edits work again', async () => {
    await asOwner("select public.unlock_payroll($1, 'reopen')", [runId]);
    await asOwner("select public.correct_punch($1, '2026-01-06 03:30+00', 'was early')", [event]);
    await asOwner("select public.override_attendance_day($1, '2026-01-07', 'present', 'x')", [
      staffId,
    ]);
    await asOwner("select public.clear_attendance_override($1, '2026-01-08')", [staffId]);
    await asOwner('select public.decide_leave($1, true)', [pendingLeave]);
    await asOwner(
      "insert into public.holidays (business_id, on_date, name) values ($1, '2026-01-14', 'Sankranti')",
      [biz],
    );
    await asOwner('delete from public.holidays where id = $1', [holiday]);
    await asOwner("select public.add_adjustment($1, $2::date, 'fine', 50, null)", [staffId, JAN]);
    await asOwner('select public.delete_adjustment($1)', [adjustment]);
  });
});
