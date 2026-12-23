import { beforeAll, describe, expect, it } from 'vitest';
import { createStaff, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

// 2026-12-14 is a Monday; 2026-12-20 is a Sunday. General shift 09:00–18:00, grace 10, break 60 → required 480.
const MON = '2026-12-14';
const SUN = '2026-12-20';
const LATER = '2026-12-23T12:00:00+05:30';

interface Day {
  status: string;
  worked_minutes: number;
  late_minutes: number;
  ot_minutes: number;
  flags: string[];
}

describe('daily attendance roll-up', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let n = 0;

  const newStaff = (joinDate = '2026-01-01') =>
    asUser(db, owner, (tx) => createStaff(tx, biz, { name: `Roll Staff ${++n}`, joinDate }));

  const punchAt = async (staffId: string, kind: 'in' | 'out', local: string, status = 'ok') =>
    (await rows<{ id: string }>(db, `
      insert into public.attendance_events (business_id, staff_id, kind, punched_at, status, source)
      values ($1, $2, $3::public.punch_kind, ($4::timestamp at time zone 'Asia/Kolkata'), $5, 'self') returning id`,
      [biz, staffId, kind, local, status]))[0]!.id;

  const compute = async (staffId: string, date: string, now = LATER) =>
    (await rows<Day>(db, `
      select status::text as status, worked_minutes, late_minutes, ot_minutes, flags
      from public.compute_attendance_day($1, $2::date, $3::timestamptz)`, [staffId, date, now]))[0]!;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'rollowner'));
  });

  it('09:05 in and 18:00 out is present, 535 worked, not late, 55 overtime', async () => {
    const s = await newStaff();
    await punchAt(s, 'in', `${MON} 09:05`);
    await punchAt(s, 'out', `${MON} 18:00`);
    expect(await compute(s, MON)).toEqual({ status: 'present', worked_minutes: 535, late_minutes: 0, ot_minutes: 55, flags: [] });
  });

  it('09:25 in is 25 minutes late', async () => {
    const s = await newStaff();
    await punchAt(s, 'in', `${MON} 09:25`);
    await punchAt(s, 'out', `${MON} 18:00`);
    expect((await compute(s, MON)).late_minutes).toBe(25);
  });

  it('10:00–14:00 is a half day, and 10:00–11:00 is absent with short_hours', async () => {
    const half = await newStaff();
    await punchAt(half, 'in', `${MON} 10:00`);
    await punchAt(half, 'out', `${MON} 14:00`);
    expect((await compute(half, MON)).status).toBe('half_day');
    const short = await newStaff();
    await punchAt(short, 'in', `${MON} 10:00`);
    await punchAt(short, 'out', `${MON} 11:00`);
    const d = await compute(short, MON);
    expect(d.status).toBe('absent');
    expect(d.flags).toContain('short_hours');
  });

  it('a Sunday without punches is weekly_off; Sunday 10:00–14:00 is a half day with 240 overtime', async () => {
    const off = await newStaff();
    expect((await compute(off, SUN)).status).toBe('weekly_off');
    const worker = await newStaff();
    await punchAt(worker, 'in', `${SUN} 10:00`);
    await punchAt(worker, 'out', `${SUN} 14:00`);
    const d = await compute(worker, SUN);
    expect([d.status, d.ot_minutes, d.late_minutes]).toEqual(['half_day', 240, 0]);
  });

  it('a holiday is holiday and approved leave is leave', async () => {
    const s = await newStaff();
    await db.query("insert into public.holidays (business_id, on_date, name) values ($1, '2026-12-15', 'Festival')", [biz]);
    expect((await compute(s, '2026-12-15')).status).toBe('holiday');
    const typeId = (await rows<{ id: string }>(db, "select id from public.leave_types where business_id = $1 and name = 'Sick leave'", [biz]))[0]!.id;
    await db.query(`insert into public.leave_requests (business_id, staff_id, leave_type_id, from_date, to_date, status)
                    values ($1, $2, $3, '2026-12-16', '2026-12-17', 'approved')`, [biz, s, typeId]);
    expect((await compute(s, '2026-12-16')).status).toBe('leave');
    expect((await compute(s, '2026-12-17')).status).toBe('leave');
  });

  it('an in without an out on a past day closes at 18:00 and is flagged missing_out', async () => {
    const s = await newStaff();
    await punchAt(s, 'in', `${MON} 10:00`);
    const d = await compute(s, MON);
    expect(d.worked_minutes).toBe(480);
    expect(d.flags).toContain('missing_out');
  });

  it('an open in today counts up to now and is not flagged missing_out', async () => {
    const s = await newStaff();
    await punchAt(s, 'in', `${MON} 09:00`);
    const d = await compute(s, MON, `${MON}T13:00:00+05:30`);
    expect(d.worked_minutes).toBe(240);
    expect(d.flags).not.toContain('missing_out');
  });

  it('rejected punches are ignored and flagged punches count but mark the day', async () => {
    const s = await newStaff();
    await punchAt(s, 'in', `${MON} 07:00`, 'rejected');
    await punchAt(s, 'in', `${MON} 09:00`, 'flagged');
    await punchAt(s, 'out', `${MON} 18:00`);
    const d = await compute(s, MON);
    expect(d.worked_minutes).toBe(540);
    expect(d.flags).toContain('has_flagged_punches');
  });

  it('a punch at 23:50 IST counts on that date and one at 00:10 IST on the next date', async () => {
    const s = await newStaff();
    await punchAt(s, 'in', '2026-12-14 23:50');
    await punchAt(s, 'in', '2026-12-16 00:10');
    const first = await rows<{ d: string }>(db, `select to_char(first_in at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as d
      from public.compute_attendance_day($1, '2026-12-14', $2::timestamptz)`, [s, LATER]);
    expect(first[0]!.d).toBe('2026-12-14 23:50');
    expect((await compute(s, '2026-12-15')).worked_minutes).toBe(0);
    const next = await rows<{ d: string }>(db, `select to_char(first_in at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as d
      from public.compute_attendance_day($1, '2026-12-16', $2::timestamptz)`, [s, LATER]);
    expect(next[0]!.d).toBe('2026-12-16 00:10');
  });

  it('an override wins over the computed status until it is cleared', async () => {
    const s = await newStaff();
    const board = async () =>
      (await asUser(db, owner, (tx) => rows<{ staff_id: string; status: string; overridden: boolean }>(tx,
        'select staff_id, status, overridden from public.attendance_board($1, $2::date, $3::timestamptz)', [biz, MON, LATER])))
        .find((r) => r.staff_id === s)!;
    expect(await board()).toMatchObject({ status: 'absent', overridden: false });
    await asUser(db, owner, (tx) => tx.query("select public.override_attendance_day($1, $2::date, 'present', 'Was on a field job')", [s, MON]));
    expect(await board()).toMatchObject({ status: 'present', overridden: true });
    expect(await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'attendance.overridden'", [s])).toHaveLength(1);
    await asUser(db, owner, (tx) => tx.query('select public.clear_attendance_override($1, $2::date)', [s, MON]));
    expect(await board()).toMatchObject({ status: 'absent', overridden: false });
  });

  it('the nightly roll-up creates a row for every active staff member, none before their join date', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'rollnightly');
    const early = await asUser(db, o, (tx) => createStaff(tx, b, { name: 'Early Joiner', joinDate: '2026-01-01' }));
    const late = await asUser(db, o, (tx) => createStaff(tx, b, { name: 'Late Joiner', joinDate: '2026-12-20' }));
    const count = await asUser(db, o, (tx) => rows<{ n: number }>(tx, "select public.rollup_attendance($1, '2026-12-15') as n", [b]));
    expect(count[0]!.n).toBe(1);
    const stored = await rows<{ staff_id: string; status: string }>(db, "select staff_id, status::text as status from public.attendance_days where business_id = $1 and on_date = '2026-12-15'", [b]);
    expect(stored).toEqual([{ staff_id: early, status: 'absent' }]);
    expect(stored.find((r) => r.staff_id === late)).toBeUndefined();
    const total = await rows<{ n: number }>(db, 'select public.rollup_all_yesterday() as n');
    expect(total[0]!.n).toBeGreaterThanOrEqual(2);
  });

  it('the board shows not_in_yet before 09:10 and absent after it, with summary fields', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'rollboard');
    const inStaff = await asUser(db, o, (tx) => createStaff(tx, b, { name: 'Early Bird', designation: 'Mechanic', joinDate: '2026-01-01' }));
    const missing = await asUser(db, o, (tx) => createStaff(tx, b, { name: 'Sleepy', joinDate: '2026-01-01' }));
    await db.query(`insert into public.attendance_events (business_id, staff_id, kind, punched_at, status, flags, source)
                    values ($1, $2, 'in', ('${MON} 08:55'::timestamp at time zone 'Asia/Kolkata'), 'flagged', '{outside_geofence}', 'self')`, [b, inStaff]);
    const board = (now: string) => asUser(db, o, (tx) => rows<Record<string, unknown>>(tx,
      'select staff_id, name, designation, status, worked_minutes, late_minutes, flagged_count from public.attendance_board($1, $2::date, $3::timestamptz) order by name', [b, MON, now]));

    const early = await board(`${MON}T09:05:00+05:30`);
    expect(early).toEqual([
      { staff_id: inStaff, name: 'Early Bird', designation: 'Mechanic', status: 'in', worked_minutes: 10, late_minutes: 0, flagged_count: 1 },
      { staff_id: missing, name: 'Sleepy', designation: null, status: 'not_in_yet', worked_minutes: 0, late_minutes: 0, flagged_count: 0 },
    ]);
    const after = await board(`${MON}T09:30:00+05:30`);
    expect(after.find((r) => r.staff_id === missing)!.status).toBe('absent');
    await expect(asUser(db, owner, (tx) => rows(tx, 'select * from public.attendance_board($1, $2::date)', [b, MON]))).rejects.toThrow('NOT_ALLOWED');
  });
});
