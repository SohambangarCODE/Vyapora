import { beforeAll, describe, expect, it } from 'vitest';
import {
  addManager,
  createStaff,
  joinedWorker,
  managerWithPayroll,
  ownerWithBusiness,
  recordAdvance,
} from './fixtures';
import { asUser, createTestDb, createUser, rows, type Db } from './harness';

describe('advances and adjustments', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let worker: { user: string; staffId: string };

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'advowner'));
    worker = await joinedWorker(db, owner, biz, 'advworker');
  });

  const balance = async (staffId: string) =>
    Number(
      (
        await rows<{ o: string }>(
          db,
          `select coalesce(sum(public.advance_outstanding(id)), 0) as o from public.staff_advances where staff_id = $1 and status <> 'void'`,
          [staffId],
        )
      )[0]!.o,
    );

  it('a manager has no payroll access until the owner grants it; only the owner can grant it; it is audited', async () => {
    const mgr = await addManager(db, biz, 'grantmgr');
    const can = () =>
      asUser(db, mgr.user, (tx) =>
        rows<{ c: boolean }>(tx, 'select public.can_payroll($1) as c', [biz]),
      );
    expect((await can())[0]!.c).toBe(false);
    await expect(
      asUser(db, mgr.user, (tx) =>
        tx.query('select public.set_payroll_access($1, true)', [mgr.membershipId]),
      ),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await asUser(db, owner, (tx) =>
      tx.query('select public.set_payroll_access($1, true)', [mgr.membershipId]),
    );
    expect((await can())[0]!.c).toBe(true);
    const [a] = await rows<{ action: string }>(
      db,
      "select action from public.audit_log where entity_id = $1 and action = 'member.payroll_access'",
      [mgr.membershipId],
    );
    expect(a).toBeTruthy();
    // Only managers can be given access.
    const [ownerMembership] = await rows<{ id: string }>(
      db,
      "select id from public.memberships where business_id = $1 and role = 'owner'",
      [biz],
    );
    await expect(
      asUser(db, owner, (tx) =>
        tx.query('select public.set_payroll_access($1, true)', [ownerMembership!.id]),
      ),
    ).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('a manager without payroll access reads no pay rates, advances or adjustments', async () => {
    const mgr = await addManager(db, biz, 'nopaymgr');
    await asUser(db, owner, (tx) => recordAdvance(tx, worker.staffId, { amount: 100 }));
    await asUser(db, owner, (tx) =>
      tx.query("select public.add_adjustment($1, '2026-01-01', 'bonus', 50, null)", [
        worker.staffId,
      ]),
    );
    const seen = await asUser(db, mgr.user, async (tx) => ({
      pay: await rows(tx, 'select 1 from public.staff_pay'),
      adv: await rows(tx, 'select 1 from public.staff_advances'),
      adj: await rows(tx, 'select 1 from public.staff_adjustments'),
      bal: await rows(tx, 'select * from public.staff_advance_balances($1)', [biz]),
    }));
    expect(seen).toEqual({ pay: [], adv: [], adj: [], bal: [] });
    await expect(asUser(db, mgr.user, (tx) => recordAdvance(tx, worker.staffId))).rejects.toThrow(
      /NOT_ALLOWED/,
    );
  });

  it('a manager with payroll access reads pay rates and records advances', async () => {
    const mgr = await managerWithPayroll(db, owner, biz, 'paymgr');
    const pay = await asUser(db, mgr.user, (tx) =>
      rows(tx, 'select 1 from public.staff_pay where staff_id = $1', [worker.staffId]),
    );
    expect(pay).toHaveLength(1);
    const id = await asUser(db, mgr.user, (tx) =>
      recordAdvance(tx, worker.staffId, { amount: 10 }),
    );
    const [a] = await rows<{ given_by: string }>(
      db,
      'select given_by from public.staff_advances where id = $1',
      [id],
    );
    expect(a!.given_by).toBe(mgr.user);
  });

  it('owner records an advance; it defaults to full recovery starting the month it was given', async () => {
    const staffId = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: 'Default Mode' }));
    const id = await asUser(db, owner, (tx) =>
      recordAdvance(tx, staffId, { amount: 2000, givenOn: '2026-01-12' }),
    );
    const [a] = await rows<{
      amount: string;
      recovery_mode: string;
      start_month: Date | string;
      status: string;
      given_by: string;
    }>(
      db,
      "select amount, recovery_mode, to_char(start_month, 'YYYY-MM-DD') as start_month, status, given_by from public.staff_advances where id = $1",
      [id],
    );
    expect(a).toMatchObject({
      recovery_mode: 'full',
      start_month: '2026-01-01',
      status: 'active',
      given_by: owner,
    });
    expect(Number(a!.amount)).toBe(2000);
    expect(await balance(staffId)).toBe(2000);
    const [log] = await rows(
      db,
      "select 1 from public.audit_log where entity_id = $1 and action = 'advance.recorded'",
      [id],
    );
    expect(log).toBeTruthy();
  });

  it('an instalment advance needs an instalment amount', async () => {
    await expect(
      asUser(db, owner, (tx) => recordAdvance(tx, worker.staffId, { mode: 'instalment' })),
    ).rejects.toThrow(/INSTALMENT_REQUIRED/);
    const id = await asUser(db, owner, (tx) =>
      recordAdvance(tx, worker.staffId, {
        mode: 'instalment',
        instalment: 1000,
        startMonth: '2026-02-01',
      }),
    );
    const [a] = await rows<{ instalment_amount: string }>(
      db,
      'select instalment_amount from public.staff_advances where id = $1',
      [id],
    );
    expect(Number(a!.instalment_amount)).toBe(1000);
  });

  it("a worker sees their own advances and balance, never a co-worker's; another business sees nothing", async () => {
    const co = await joinedWorker(db, owner, biz, 'advcoworker');
    await asUser(db, owner, (tx) => recordAdvance(tx, co.staffId, { amount: 300 }));
    const mine = await asUser(db, worker.user, (tx) =>
      rows<{ staff_id: string }>(tx, 'select distinct staff_id from public.staff_advances'),
    );
    expect(mine).toEqual([{ staff_id: worker.staffId }]);
    const bal = await asUser(db, worker.user, (tx) =>
      rows<{ staff_id: string }>(tx, 'select staff_id from public.staff_advance_balances($1)', [
        biz,
      ]),
    );
    expect(bal).toEqual([{ staff_id: worker.staffId }]);
    const { owner: other } = await ownerWithBusiness(db, 'advother');
    expect(
      await asUser(db, other, (tx) => rows(tx, 'select 1 from public.staff_advances')),
    ).toEqual([]);
    expect(
      await asUser(db, other, (tx) =>
        rows(tx, 'select 1 from public.staff_advance_balances($1)', [biz]),
      ),
    ).toEqual([]);
  });

  it('a repayment is applied to the oldest advance first, settles it, and the rest goes to the next', async () => {
    const staffId = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: 'Repayer' }));
    const older = await asUser(db, owner, (tx) =>
      recordAdvance(tx, staffId, { amount: 1000, givenOn: '2026-01-05' }),
    );
    const newer = await asUser(db, owner, (tx) =>
      recordAdvance(tx, staffId, { amount: 2000, givenOn: '2026-01-20' }),
    );
    await asUser(db, owner, (tx) =>
      tx.query("select public.record_repayment($1, 1500, '2026-01-25', 'cash back')", [staffId]),
    );
    const st = await rows<{ id: string; status: string; o: string }>(
      db,
      'select id, status, public.advance_outstanding(id) as o from public.staff_advances where staff_id = $1 order by given_on',
      [staffId],
    );
    expect(st.map((r) => [r.id, r.status, Number(r.o)])).toEqual([
      [older, 'settled', 0],
      [newer, 'active', 1500],
    ]);
    const tx = await rows<{ kind: string; amount: string }>(
      db,
      'select kind, amount from public.advance_transactions where advance_id in ($1, $2) order by amount',
      [older, newer],
    );
    expect(tx.map((t) => [t.kind, Number(t.amount)])).toEqual([
      ['repayment', 500],
      ['repayment', 1000],
    ]);
  });

  it('repaying more than is owed is refused', async () => {
    const staffId = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: 'Overpayer' }));
    await asUser(db, owner, (tx) => recordAdvance(tx, staffId, { amount: 100 }));
    await expect(
      asUser(db, owner, (tx) =>
        tx.query("select public.record_repayment($1, 100.01, '2026-01-25', null)", [staffId]),
      ),
    ).rejects.toThrow(/REPAYMENT_TOO_HIGH/);
  });

  it('an advance can be voided with a reason until something is recovered or repaid; voided advances leave the balance', async () => {
    const staffId = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: 'Voider' }));
    const a = await asUser(db, owner, (tx) => recordAdvance(tx, staffId, { amount: 700 }));
    await expect(
      asUser(db, owner, (tx) => tx.query("select public.void_advance($1, ' ')", [a])),
    ).rejects.toThrow(/NOTE_REQUIRED/);
    await asUser(db, owner, (tx) =>
      tx.query("select public.void_advance($1, 'entered twice')", [a]),
    );
    const [v] = await rows<{ status: string; void_reason: string }>(
      db,
      'select status, void_reason from public.staff_advances where id = $1',
      [a],
    );
    expect(v).toEqual({ status: 'void', void_reason: 'entered twice' });
    const [bal] = await asUser(db, owner, (tx) =>
      rows<{ outstanding: string }>(
        tx,
        'select outstanding from public.staff_advance_balances($1) where staff_id = $2',
        [biz, staffId],
      ),
    );
    expect(Number(bal?.outstanding ?? 0)).toBe(0);

    const b = await asUser(db, owner, (tx) => recordAdvance(tx, staffId, { amount: 700 }));
    await asUser(db, owner, (tx) =>
      tx.query("select public.record_repayment($1, 100, '2026-01-25', null)", [staffId]),
    );
    await expect(
      asUser(db, owner, (tx) => tx.query("select public.void_advance($1, 'oops')", [b])),
    ).rejects.toThrow(/ADVANCE_HAS_RECOVERIES/);
  });

  it("a slip path must be the advance's own path", async () => {
    const a = await asUser(db, owner, (tx) => recordAdvance(tx, worker.staffId, { amount: 10 }));
    await expect(
      asUser(db, owner, (tx) =>
        tx.query('select public.set_advance_slip($1, $2)', [
          a,
          `${biz}/${worker.staffId}/other.jpg`,
        ]),
      ),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await asUser(db, owner, (tx) =>
      tx.query('select public.set_advance_slip($1, $2)', [a, `${biz}/${worker.staffId}/${a}.jpg`]),
    );
    const [r] = await rows<{ slip_path: string }>(
      db,
      'select slip_path from public.staff_advances where id = $1',
      [a],
    );
    expect(r!.slip_path).toBe(`${biz}/${worker.staffId}/${a}.jpg`);
  });

  it('slip photos: payroll users upload into the business folder, the worker reads only their own', async () => {
    const path = `${biz}/${worker.staffId}/slip.jpg`;
    await asUser(db, owner, (tx) =>
      tx.query("insert into storage.objects (bucket_id, name) values ('advance-slips', $1)", [
        path,
      ]),
    );
    await expect(
      asUser(db, worker.user, (tx) =>
        tx.query("insert into storage.objects (bucket_id, name) values ('advance-slips', $1)", [
          `${biz}/${worker.staffId}/mine.jpg`,
        ]),
      ),
    ).rejects.toThrow();
    expect(
      await asUser(db, worker.user, (tx) =>
        rows(tx, 'select 1 from storage.objects where name = $1', [path]),
      ),
    ).toHaveLength(1);
    const co = await joinedWorker(db, owner, biz, 'slipco');
    expect(
      await asUser(db, co.user, (tx) =>
        rows(tx, 'select 1 from storage.objects where name = $1', [path]),
      ),
    ).toEqual([]);
    const [bucket] = await rows<{
      public: boolean;
      file_size_limit: number;
      allowed_mime_types: string[];
    }>(
      db,
      "select public, file_size_limit::int as file_size_limit, allowed_mime_types from storage.buckets where id = 'advance-slips'",
    );
    expect(bucket).toEqual({
      public: false,
      file_size_limit: 1048576,
      allowed_mime_types: ['image/jpeg'],
    });
  });

  it('adjustments: add and delete by payroll users, audited; amount must be positive', async () => {
    const [r] = await asUser(db, owner, (tx) =>
      rows<{ id: string }>(
        tx,
        "select public.add_adjustment($1, '2026-01-01', 'fine', 200, 'late') as id",
        [worker.staffId],
      ),
    );
    await expect(
      asUser(db, owner, (tx) =>
        tx.query("select public.add_adjustment($1, '2026-01-01', 'bonus', 0, null)", [
          worker.staffId,
        ]),
      ),
    ).rejects.toThrow();
    await expect(
      asUser(db, owner, (tx) =>
        tx.query("select public.add_adjustment($1, '2026-01-15', 'bonus', 10, null)", [
          worker.staffId,
        ]),
      ),
    ).rejects.toThrow();
    await asUser(db, owner, (tx) => tx.query('select public.delete_adjustment($1)', [r!.id]));
    expect(await rows(db, 'select 1 from public.staff_adjustments where id = $1', [r!.id])).toEqual(
      [],
    );
    const logs = await rows<{ action: string }>(
      db,
      'select action from public.audit_log where entity_id = $1 order by id',
      [r!.id],
    );
    expect(logs.map((l) => l.action)).toEqual(['adjustment.added', 'adjustment.deleted']);
    await expect(
      asUser(db, worker.user, (tx) =>
        tx.query("select public.add_adjustment($1, '2026-01-01', 'bonus', 10, null)", [
          worker.staffId,
        ]),
      ),
    ).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('payroll settings accept calendar, 26 or 30 only', async () => {
    const setting = async () =>
      (
        await rows<{ v: unknown }>(
          db,
          "select settings->'payroll_period_days' as v from public.businesses where id = $1",
          [biz],
        )
      )[0]!.v;
    await asUser(db, owner, (tx) => tx.query('select public.set_payroll_settings($1, 26)', [biz]));
    expect(await setting()).toBe(26);
    await asUser(db, owner, (tx) =>
      tx.query('select public.set_payroll_settings($1, null)', [biz]),
    );
    expect(await setting()).toBeNull();
    await expect(
      asUser(db, owner, (tx) => tx.query('select public.set_payroll_settings($1, 28)', [biz])),
    ).rejects.toThrow(/PERIOD_DAYS_INVALID/);
    const mgr = await managerWithPayroll(db, owner, biz, 'settingsmgr');
    await expect(
      asUser(db, mgr.user, (tx) => tx.query('select public.set_payroll_settings($1, 30)', [biz])),
    ).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('with the payroll module off, recording an advance fails with MODULE_DISABLED', async () => {
    const { owner: o2, biz: b2 } = await ownerWithBusiness(db, 'nopayroll');
    const s2 = await asUser(db, o2, (tx) => createStaff(tx, b2, { name: 'Off Module' }));
    await db.query(
      "update public.business_modules set enabled = false where business_id = $1 and module_key = 'payroll'",
      [b2],
    );
    await expect(asUser(db, o2, (tx) => recordAdvance(tx, s2))).rejects.toThrow(/MODULE_DISABLED/);
  });

  it('anon and plain authenticated users have no table-level insert, update or delete on the new tables', async () => {
    const r = await rows<{ t: string; p: string; role: string }>(
      db,
      `select t, p, role from unnest(array['staff_advances','advance_transactions','staff_adjustments']) t,
         unnest(array['INSERT','UPDATE','DELETE']) p, unnest(array['anon','authenticated']) role
       where has_table_privilege(role, 'public.' || t, p)`,
    );
    expect(r).toEqual([]);
    const anonRead = await rows(
      db,
      "select 1 from unnest(array['staff_advances','advance_transactions','staff_adjustments']) t where has_table_privilege('anon', 'public.' || t, 'SELECT')",
    );
    expect(anonRead).toEqual([]);
    const stranger = await createUser(db, 'advstranger@test.dev');
    expect(
      await asUser(db, stranger, (tx) => rows(tx, 'select 1 from public.staff_advances')),
    ).toEqual([]);
  });
});
