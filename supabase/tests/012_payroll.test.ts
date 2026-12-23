import { computePayroll, type PayrollInputs, type PayslipDraft } from '@vyapora/payroll';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  createStaff,
  joinedWorker,
  managerWithPayroll,
  addManager,
  ownerWithBusiness,
  recordAdvance,
} from './fixtures';
import { asUser, createTestDb, rows, type Db, type Tx } from './harness';

const JAN = '2026-01-01';
const FEB = '2026-02-01';
type Inputs = PayrollInputs & { fingerprint: string };

const inputs = async (tx: Tx, biz: string, month = JAN): Promise<Inputs> =>
  (
    await rows<{ i: Inputs }>(tx, 'select public.payroll_inputs($1, $2::date) as i', [biz, month])
  )[0]!.i;

const payload = (drafts: PayslipDraft[]) =>
  drafts.map((d) => ({ staffId: d.staffId, lines: d.lines, days: d.days }));

const save = async (tx: Tx, biz: string, month: string, body: unknown, fingerprint: string) =>
  (
    await rows<{ id: string }>(
      tx,
      'select public.save_payroll_draft($1, $2::date, $3::jsonb, $4) as id',
      [biz, month, JSON.stringify(body), fingerprint],
    )
  )[0]!.id;

/** Fetches inputs, runs the engine and saves the draft, as the app does. */
async function workOut(tx: Tx, biz: string, month = JAN) {
  const i = await inputs(tx, biz, month);
  const drafts = computePayroll(i);
  const runId = await save(tx, biz, month, payload(drafts), i.fingerprint);
  return { runId, drafts, inputs: i };
}

/** A business whose staff joined last year, with `n` people on monthly pay. */
async function setup(db: Db, label: string, pay: number[] = [31000]) {
  const { owner, biz } = await ownerWithBusiness(db, label);
  const staff: string[] = [];
  for (const [i, base] of pay.entries()) {
    staff.push(
      await asUser(db, owner, (tx) =>
        createStaff(tx, biz, { name: `${label} ${i}`, joinDate: '2025-01-01', baseRate: base }),
      ),
    );
  }
  return { owner, biz, staff };
}

/** Stores one January day for a staff member (as superuser), as the nightly roll-up would. */
const storeDay = (
  db: Db,
  biz: string,
  staffId: string,
  date: string,
  status: string,
  worked = 480,
) =>
  db.query(
    `insert into public.attendance_days (staff_id, on_date, business_id, status, worked_minutes)
     values ($1, $2, $3, $4::public.day_status, $5)
     on conflict (staff_id, on_date) do update set status = excluded.status, worked_minutes = excluded.worked_minutes`,
    [staffId, date, biz, status, worked],
  );

const outstanding = async (db: Db, staffId: string) =>
  Number(
    (
      await rows<{ o: string }>(
        db,
        "select coalesce(sum(public.advance_outstanding(id)), 0) as o from public.staff_advances where staff_id = $1 and status <> 'void'",
        [staffId],
      )
    )[0]!.o,
  );

describe('payroll runs', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });

  it('inputs are refused for a month that has not ended', async () => {
    const { owner, biz } = await setup(db, 'notover');
    const [m] = await rows<{ m: string }>(
      db,
      "select to_char(date_trunc('month', now() at time zone 'Asia/Kolkata'), 'YYYY-MM-DD') as m",
    );
    await expect(asUser(db, owner, (tx) => inputs(tx, biz, m!.m))).rejects.toThrow(
      /PAYROLL_MONTH_NOT_OVER/,
    );
  });

  it('inputs list only staff with pay employed in the month, only their employed days, paid leave marked', async () => {
    const { owner, biz } = await ownerWithBusiness(db, 'inputs');
    const joiner = await asUser(db, owner, (tx) =>
      createStaff(tx, biz, { name: 'A Joiner', joinDate: '2026-01-16' }),
    );
    const leaver = await asUser(db, owner, (tx) =>
      createStaff(tx, biz, { name: 'B Leaver', joinDate: '2025-01-01' }),
    );
    await asUser(db, owner, (tx) =>
      createStaff(tx, biz, { name: 'C Later', joinDate: '2026-02-01' }),
    );
    await db.query("update public.staff set active = false, left_on = '2026-01-10' where id = $1", [
      leaver,
    ]);
    const [casual] = await rows<{ id: string }>(
      db,
      'select id from public.leave_types where business_id = $1 and paid limit 1',
      [biz],
    );
    await db.query(
      "insert into public.leave_requests (business_id, staff_id, leave_type_id, from_date, to_date, status) values ($1, $2, $3, '2026-01-20', '2026-01-20', 'approved')",
      [biz, joiner, casual!.id],
    );
    const i = await asUser(db, owner, (tx) => inputs(tx, biz));
    expect(i).toMatchObject({ month: JAN, daysInMonth: 31, periodDays: 'calendar' });
    expect(i.staff.map((s) => [s.name, s.days.length])).toEqual([
      ['A Joiner', 16],
      ['B Leaver', 10],
    ]);
    const a = i.staff[0]!;
    expect(a.days[0]!.date).toBe('2026-01-16');
    expect(a.days.find((d) => d.date === '2026-01-20')).toMatchObject({
      status: 'leave',
      paidLeave: true,
    });
    expect(a.days.find((d) => d.date === '2026-01-18')).toMatchObject({ status: 'weekly_off' });
    expect(a).toMatchObject({
      payType: 'monthly',
      baseRate: 15000,
      otRate: null,
      adjustments: [],
      advances: [],
    });
    expect(i.fingerprint).toMatch(/^[0-9a-f]{32}$/);
  });

  it("a draft saved from the engine's output is stored with totals derived from the lines", async () => {
    const { owner, biz, staff } = await setup(db, 'draft', [31000, 15500]);
    for (let d = 1; d <= 31; d++) {
      const day = `2026-01-${String(d).padStart(2, '0')}`;
      const sunday = [4, 11, 18, 25].includes(d);
      await storeDay(db, biz, staff[0]!, day, sunday ? 'weekly_off' : 'present', sunday ? 0 : 480);
    }
    await asUser(db, owner, (tx) =>
      tx.query("select public.add_adjustment($1, $2::date, 'bonus', 1000, 'Diwali')", [
        staff[0],
        JAN,
      ]),
    );
    const { runId, drafts } = await asUser(db, owner, (tx) => workOut(tx, biz));
    const slips = await rows<{
      staff_id: string;
      gross: string;
      deductions: string;
      net: string;
      month: string;
      breakdown: { lines: unknown[] };
    }>(
      db,
      "select staff_id, gross, deductions, net, to_char(month, 'YYYY-MM-DD') as month, breakdown from public.payslips where run_id = $1",
      [runId],
    );
    const first = slips.find((s) => s.staff_id === staff[0])!;
    expect(Number(first.gross)).toBe(32000);
    expect(Number(first.net)).toBe(drafts.find((d) => d.staffId === staff[0])!.net);
    expect(first.month).toBe(JAN);
    expect(first.breakdown.lines).toHaveLength(2);
    const [run] = await rows<{ status: string }>(
      db,
      'select status from public.payroll_runs where id = $1',
      [runId],
    );
    expect(run!.status).toBe('draft');
    // Saving again replaces the payslips of the same run.
    const again = await asUser(db, owner, (tx) => workOut(tx, biz));
    expect(again.runId).toBe(runId);
    expect(await rows(db, 'select 1 from public.payslips where run_id = $1', [runId])).toHaveLength(
      2,
    );
  });

  it('a draft with a negative net, an advance above the outstanding, an unknown line or a stranger is refused', async () => {
    const { owner, biz, staff } = await setup(db, 'baddraft');
    await asUser(db, owner, (tx) => recordAdvance(tx, staff[0]!, { amount: 100 }));
    const i = await asUser(db, owner, (tx) => inputs(tx, biz));
    const body = (lines: unknown[], staffId = staff[0]) => [{ staffId, lines, days: {} }];
    const base = { code: 'base', amount: 1000, note: null };
    const attempt = (b: unknown, fp = i.fingerprint) =>
      asUser(db, owner, (tx) => save(tx, biz, JAN, b, fp));
    await expect(
      attempt(body([base, { code: 'fine', amount: 1000.01, note: null }])),
    ).rejects.toThrow(/PAYSLIP_NEGATIVE/);
    await expect(
      attempt(body([base, { code: 'advance', amount: 100.01, note: null }])),
    ).rejects.toThrow(/ADVANCE_RECOVERY_TOO_HIGH/);
    await expect(attempt(body([base, { code: 'tip', amount: 1, note: null }]))).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    await expect(attempt(body([{ code: 'base', amount: -1, note: null }]))).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    const { staff: other } = await setup(db, 'strangerbiz');
    await expect(attempt(body([base], other[0]))).rejects.toThrow(/NOT_ALLOWED/);
    await expect(attempt(body([base]), 'not-the-fingerprint')).rejects.toThrow(/PAYROLL_STALE/);
    await expect(
      attempt(
        body([
          base,
          {
            code: 'advance',
            amount: 100,
            note: null,
            allocations: [{ advanceId: i.staff[0]!.advances[0]!.id, amount: 100 }],
          },
        ]),
      ),
    ).resolves.toBeTruthy();
  });

  it('finalize recovers advances oldest first, links them to the payslip and settles paid-off advances', async () => {
    const { owner, biz, staff } = await setup(db, 'finalize');
    const s = staff[0]!;
    const older = await asUser(db, owner, (tx) =>
      recordAdvance(tx, s, { amount: 1000, givenOn: '2026-01-05' }),
    );
    const newer = await asUser(db, owner, (tx) =>
      recordAdvance(tx, s, { amount: 500, givenOn: '2026-01-20' }),
    );
    const { runId } = await asUser(db, owner, (tx) => workOut(tx, biz));
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    const txs = await rows<{
      advance_id: string;
      kind: string;
      amount: string;
      on_date: string;
      payslip_id: string;
    }>(
      db,
      "select advance_id, kind, amount, to_char(on_date, 'YYYY-MM-DD') as on_date, payslip_id from public.advance_transactions where advance_id in ($1, $2) order by amount desc",
      [older, newer],
    );
    const [slip] = await rows<{ id: string }>(
      db,
      'select id from public.payslips where run_id = $1',
      [runId],
    );
    expect(
      txs.map((t) => [t.advance_id, t.kind, Number(t.amount), t.on_date, t.payslip_id]),
    ).toEqual([
      [older, 'recovery', 1000, '2026-01-31', slip!.id],
      [newer, 'recovery', 500, '2026-01-31', slip!.id],
    ]);
    const st = await rows<{ status: string }>(
      db,
      'select status from public.staff_advances where id in ($1, $2)',
      [older, newer],
    );
    expect(st.map((r) => r.status)).toEqual(['settled', 'settled']);
    const [run] = await rows<{ status: string; finalized_by: string }>(
      db,
      'select status, finalized_by from public.payroll_runs where id = $1',
      [runId],
    );
    expect(run).toEqual({ status: 'finalized', finalized_by: owner });
    await expect(asUser(db, owner, (tx) => workOut(tx, biz))).rejects.toThrow(/PAYROLL_FINALIZED/);
  });

  it("an advance larger than the pay is recovered partly; next month's inputs carry the rest", async () => {
    const { owner, biz, staff } = await setup(db, 'bigadvance', [3100]);
    const s = staff[0]!;
    await asUser(db, owner, (tx) => recordAdvance(tx, s, { amount: 50000, givenOn: '2026-01-02' }));
    const { runId, drafts } = await asUser(db, owner, (tx) => workOut(tx, biz));
    const jan = drafts[0]!;
    expect(jan.net).toBe(0);
    const recovered = jan.lines.find((l) => l.code === 'advance')!.amount;
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    expect(await outstanding(db, s)).toBe(50000 - recovered);
    const feb = await asUser(db, owner, (tx) => inputs(tx, biz, FEB));
    expect(feb.staff[0]!.advances.map((a) => a.outstanding)).toEqual([50000 - recovered]);
  });

  it('changing attendance, adding an adjustment or recording an advance after the draft makes finalize fail with PAYROLL_STALE; saving a fresh draft fixes it', async () => {
    const { owner, biz, staff } = await setup(db, 'stale');
    const s = staff[0]!;
    const changes: ((tx: Tx) => Promise<unknown>)[] = [
      async () => storeDay(db, biz, s, '2026-01-07', 'present', 480),
      (tx) => tx.query("select public.add_adjustment($1, $2::date, 'fine', 50, null)", [s, JAN]),
      (tx) => recordAdvance(tx, s, { amount: 10 }),
    ];
    for (const change of changes) {
      const { runId } = await asUser(db, owner, (tx) => workOut(tx, biz));
      if (change === changes[0]) await change(db as unknown as Tx);
      else await asUser(db, owner, (tx) => change(tx));
      await expect(
        asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId])),
      ).rejects.toThrow(/PAYROLL_STALE/);
    }
    const { runId } = await asUser(db, owner, (tx) => workOut(tx, biz));
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
  });

  it('unlock needs the owner and a reason, reverses the recoveries; finalizing again leaves the same balance as one finalize', async () => {
    const { owner, biz, staff } = await setup(db, 'unlock', [3100]);
    const s = staff[0]!;
    await asUser(db, owner, (tx) => recordAdvance(tx, s, { amount: 50000 }));
    const { runId } = await asUser(db, owner, (tx) => workOut(tx, biz));
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    const once = await outstanding(db, s);
    const mgr = await managerWithPayroll(db, owner, biz, 'unlockmgr');
    await expect(
      asUser(db, mgr.user, (tx) => tx.query("select public.unlock_payroll($1, 'fix')", [runId])),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(
      asUser(db, owner, (tx) => tx.query("select public.unlock_payroll($1, '')", [runId])),
    ).rejects.toThrow(/NOTE_REQUIRED/);
    await asUser(db, owner, (tx) =>
      tx.query("select public.unlock_payroll($1, 'wrong bonus')", [runId]),
    );
    expect(await outstanding(db, s)).toBe(50000);
    const [run] = await rows<{ status: string }>(
      db,
      'select status from public.payroll_runs where id = $1',
      [runId],
    );
    expect(run!.status).toBe('draft');
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    expect(await outstanding(db, s)).toBe(once);
    await asUser(db, owner, (tx) => tx.query("select public.unlock_payroll($1, 'again')", [runId]));
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    expect(await outstanding(db, s)).toBe(once);
    const logs = await rows<{ action: string }>(
      db,
      "select action from public.audit_log where entity_id = $1 and action like 'payroll.%' order by id",
      [runId],
    );
    expect(logs.map((l) => l.action)).toEqual([
      'payroll.draft_saved',
      'payroll.finalized',
      'payroll.unlocked',
      'payroll.finalized',
      'payroll.unlocked',
      'payroll.finalized',
    ]);
  });

  it('mark paid only on a finalized run; clearing it works', async () => {
    const { owner, biz } = await setup(db, 'paid');
    const { runId } = await asUser(db, owner, (tx) => workOut(tx, biz));
    const [slip] = await rows<{ id: string }>(
      db,
      'select id from public.payslips where run_id = $1',
      [runId],
    );
    const mark = (on: string | null, via: string | null) =>
      asUser(db, owner, (tx) =>
        tx.query('select public.mark_payslip_paid($1, $2::date, $3::public.advance_paid_via)', [
          slip!.id,
          on,
          via,
        ]),
      );
    await expect(mark('2026-02-01', 'upi')).rejects.toThrow(/PAYROLL_NOT_FINALIZED/);
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    await mark('2026-02-01', 'upi');
    const get = async () =>
      (
        await rows<{ paid_at: string | null; paid_via: string | null }>(
          db,
          "select to_char(paid_at, 'YYYY-MM-DD') as paid_at, paid_via from public.payslips where id = $1",
          [slip!.id],
        )
      )[0];
    expect(await get()).toEqual({ paid_at: '2026-02-01', paid_via: 'upi' });
    await mark(null, null);
    expect(await get()).toEqual({ paid_at: null, paid_via: null });
  });

  it("a worker reads their own finalized payslip, never a draft or a co-worker's; a manager without payroll access reads nothing", async () => {
    const { owner, biz } = await ownerWithBusiness(db, 'readers');
    const w = await joinedWorker(db, owner, biz, 'slipreader');
    const co = await joinedWorker(db, owner, biz, 'slipco');
    await db.query("update public.staff set join_date = '2025-01-01' where business_id = $1", [
      biz,
    ]);
    const { runId } = await asUser(db, owner, (tx) => workOut(tx, biz));
    const mine = () =>
      asUser(db, w.user, (tx) =>
        rows<{ staff_id: string }>(tx, 'select staff_id from public.payslips'),
      );
    expect(await mine()).toEqual([]);
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    expect(await mine()).toEqual([{ staff_id: w.staffId }]);
    expect(
      await asUser(db, co.user, (tx) => rows(tx, 'select 1 from public.payroll_runs')),
    ).toEqual([]);
    const mgr = await addManager(db, biz, 'slipmgr');
    expect(await asUser(db, mgr.user, (tx) => rows(tx, 'select 1 from public.payslips'))).toEqual(
      [],
    );
    await expect(asUser(db, mgr.user, (tx) => inputs(tx, biz))).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('payroll_months lists each run with totals and paid count', async () => {
    const { owner, biz } = await setup(db, 'months', [31000, 15500]);
    const jan = await asUser(db, owner, (tx) => workOut(tx, biz, JAN));
    await asUser(db, owner, (tx) => workOut(tx, biz, FEB));
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [jan.runId]));
    const [slip] = await rows<{ id: string }>(
      db,
      'select id from public.payslips where run_id = $1 limit 1',
      [jan.runId],
    );
    await asUser(db, owner, (tx) =>
      tx.query("select public.mark_payslip_paid($1, '2026-02-01', 'cash')", [slip!.id]),
    );
    const m = await asUser(db, owner, (tx) =>
      rows<{
        month: string;
        status: string;
        staff_count: number;
        net_total: string;
        paid_count: number;
      }>(
        tx,
        "select to_char(month, 'YYYY-MM-DD') as month, status, staff_count, net_total, paid_count from public.payroll_months($1)",
        [biz],
      ),
    );
    expect(m.map((r) => [r.month, r.status, r.staff_count, r.paid_count])).toEqual([
      [FEB, 'draft', 2, 0],
      [JAN, 'finalized', 2, 1],
    ]);
    expect(Number(m[1]!.net_total)).toBe(jan.drafts.reduce((sum, d) => sum + d.net, 0));
  });

  it('anon and plain authenticated users have no table-level writes on payroll tables', async () => {
    const r = await rows(
      db,
      `select 1 from unnest(array['payroll_runs','payslips']) t, unnest(array['INSERT','UPDATE','DELETE']) p, unnest(array['anon','authenticated']) role
       where has_table_privilege(role, 'public.' || t, p)`,
    );
    expect(r).toEqual([]);
  });
});
