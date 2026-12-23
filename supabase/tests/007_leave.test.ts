import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, createUser, rows, type Db, type Tx } from './harness';

const requestLeave = async (tx: Tx, biz: string, typeId: string, from: string, to: string, reason: string | null = 'Family function') =>
  (await rows<{ id: string }>(tx, 'select public.request_leave($1, $2, $3::date, $4::date, $5) as id', [biz, typeId, from, to, reason]))[0]!.id;
const decide = (tx: Tx, id: string, approve: boolean, note: string | null = null) =>
  tx.query('select public.decide_leave($1, $2, $3)', [id, approve, note]);

describe('holidays and leave', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let casual: string;
  /** Local date `offset` days from today in the business's timezone, as YYYY-MM-DD. */
  let day: (offset: number) => Promise<string>;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'leaveowner'));
    casual = (await rows<{ id: string }>(db, "select id from public.leave_types where business_id = $1 and name = 'Casual leave'", [biz]))[0]!.id;
    day = async (offset) =>
      (await rows<{ d: string }>(db, "select to_char(public.local_today($1) + $2::int, 'YYYY-MM-DD') as d", [biz, offset]))[0]!.d;
  });

  /** Requests casual leave from `a` to `b` days from today (dates resolved before the transaction opens). */
  const inRange = async (user: string, a: number, b: number) => {
    const [f, t] = [await day(a), await day(b)];
    return asUser(db, user, (tx) => requestLeave(tx, biz, casual, f, t));
  };

  it('every business has Casual (12), Sick (6) and Unpaid leave types', async () => {
    const types = await asUser(db, owner, (tx) =>
      rows<{ name: string; paid: boolean; annual_quota: string | null }>(tx, 'select name, paid, annual_quota from public.leave_types where business_id = $1 order by name', [biz]),
    );
    expect(types).toEqual([
      { name: 'Casual leave', paid: true, annual_quota: '12.0' },
      { name: 'Sick leave', paid: true, annual_quota: '6.0' },
      { name: 'Unpaid leave', paid: false, annual_quota: null },
    ]);
  });

  it('a worker requests leave and the owner approves it, audited', async () => {
    const w = await joinedWorker(db, owner, biz, 'leaver1');
    const id = await inRange(w.user, 3, 4);
    await asUser(db, owner, (tx) => decide(tx, id, true));
    const [r] = await rows<{ status: string; decided_by: string }>(db, 'select status, decided_by from public.leave_requests where id = $1', [id]);
    expect(r).toEqual({ status: 'approved', decided_by: owner });
    expect(await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'leave.approved'", [id])).toHaveLength(1);
  });

  it('overlapping requests are refused', async () => {
    const w = await joinedWorker(db, owner, biz, 'overlapper');
    await inRange(w.user, 5, 7);
    await expect(inRange(w.user, 7, 8)).rejects.toThrow('LEAVE_OVERLAP');
  });

  it('to before from, over 60 days, or starting 31 days ago is refused', async () => {
    const w = await joinedWorker(db, owner, biz, 'badrange');
    await expect(inRange(w.user, 5, 4)).rejects.toThrow('LEAVE_INVALID_RANGE');
    await expect(inRange(w.user, 1, 61)).rejects.toThrow('LEAVE_INVALID_RANGE');
    await expect(inRange(w.user, -31, -30)).rejects.toThrow('LEAVE_INVALID_RANGE');
  });

  it('a manager cannot approve their own leave, and deciding twice fails', async () => {
    const m = await joinedWorker(db, owner, biz, 'leavemgr', 'manager');
    const id = await inRange(m.user, 10, 10);
    await expect(asUser(db, m.user, (tx) => decide(tx, id, true))).rejects.toThrow('NOT_ALLOWED');
    await asUser(db, owner, (tx) => decide(tx, id, false, 'Busy week'));
    await expect(asUser(db, owner, (tx) => decide(tx, id, true))).rejects.toThrow('LEAVE_NOT_PENDING');
  });

  it('a worker cancels a pending request, and an approved one only before it starts', async () => {
    const w = await joinedWorker(db, owner, biz, 'canceller');
    const pending = await inRange(w.user, 20, 20);
    await asUser(db, w.user, (tx) => tx.query('select public.cancel_leave($1)', [pending]));
    expect((await rows<{ status: string }>(db, 'select status from public.leave_requests where id = $1', [pending]))[0]!.status).toBe('cancelled');

    const future = await inRange(w.user, 22, 22);
    await asUser(db, owner, (tx) => decide(tx, future, true));
    await asUser(db, w.user, (tx) => tx.query('select public.cancel_leave($1)', [future]));

    const started = await inRange(w.user, 0, 1);
    await asUser(db, owner, (tx) => decide(tx, started, true));
    await expect(asUser(db, w.user, (tx) => tx.query('select public.cancel_leave($1)', [started]))).rejects.toThrow('LEAVE_NOT_PENDING');
  });

  it('leave days skip Sundays and holidays', async () => {
    const w = await joinedWorker(db, owner, biz, 'counter');
    await db.query("insert into public.holidays (business_id, on_date, name) values ($1, '2027-01-06', 'Local festival')", [biz]);
    const [r] = await asUser(db, w.user, (tx) => rows<{ n: number }>(tx, "select public.leave_days($1, '2027-01-04', '2027-01-10') as n", [w.staffId]));
    expect(r!.n).toBe(5);
  });

  it('balances count approved days of this year per type', async () => {
    const w = await joinedWorker(db, owner, biz, 'balancer');
    const [range] = await rows<{ f: string; t: string }>(db, `
      select to_char(f, 'YYYY-MM-DD') as f, to_char(f + 1, 'YYYY-MM-DD') as t
      from (select greatest(public.local_today($1) - 5, date_trunc('year', public.local_today($1))::date) as f) x`, [biz]);
    const id = await asUser(db, w.user, (tx) => requestLeave(tx, biz, casual, range!.f, range!.t));
    await asUser(db, owner, (tx) => decide(tx, id, true));
    const expected = (await rows<{ n: number }>(db, 'select public.count_leave_days($1, $2::date, $3::date) as n', [w.staffId, range!.f, range!.t]))[0]!.n;
    const balances = await asUser(db, w.user, (tx) =>
      rows<{ name: string; annual_quota: string | null; used: string }>(tx, 'select name, annual_quota, used from public.leave_balances($1) order by name', [w.staffId]),
    );
    expect(balances.map((b) => [b.name, Number(b.used)])).toEqual([['Casual leave', expected], ['Sick leave', 0], ['Unpaid leave', 0]]);
    expect(expected).toBeGreaterThan(0);
  });

  it('managers add and remove holidays; staff cannot', async () => {
    const manager = await createUser(db, 'holmgr@test.dev');
    await addMember(db, biz, manager, 'manager');
    const w = await joinedWorker(db, owner, biz, 'holworker');
    await asUser(db, manager, (tx) => tx.query("insert into public.holidays (business_id, on_date, name) values ($1, '2027-03-14', 'Holi')", [biz]));
    await expect(asUser(db, w.user, (tx) => tx.query("insert into public.holidays (business_id, on_date, name) values ($1, '2027-03-15', 'Extra')", [biz])))
      .rejects.toThrow(/row-level security/);
    expect(await asUser(db, w.user, (tx) => rows(tx, "select 1 from public.holidays where business_id = $1 and on_date = '2027-03-14'", [biz]))).toHaveLength(1);
    expect((await asUser(db, w.user, (tx) => tx.query("delete from public.holidays where business_id = $1 and on_date = '2027-03-14'", [biz]))).affectedRows).toBe(0);
    expect((await asUser(db, manager, (tx) => tx.query("delete from public.holidays where business_id = $1 and on_date = '2027-03-14'", [biz]))).affectedRows).toBe(1);
  });

  it('a worker sees only their own requests', async () => {
    const a = await joinedWorker(db, owner, biz, 'seerA');
    const b = await joinedWorker(db, owner, biz, 'seerB');
    await inRange(a.user, 40, 40);
    await inRange(b.user, 41, 41);
    const seen = await asUser(db, a.user, (tx) => rows<{ staff_id: string }>(tx, 'select distinct staff_id from public.leave_requests'));
    expect(seen).toEqual([{ staff_id: a.staffId }]);
  });
});
