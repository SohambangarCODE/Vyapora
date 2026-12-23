import type { PayrollInputs } from '@vyapora/payroll';
import { beforeAll, describe, expect, it } from 'vitest';
import { createStaff, finalizeMonth, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db, type Tx } from './harness';

type Inputs = PayrollInputs & { fingerprint: string };

const inputs = async (tx: Tx, biz: string, month: string): Promise<Inputs> =>
  (
    await rows<{ i: Inputs }>(tx, 'select public.payroll_inputs($1, $2::date) as i', [biz, month])
  )[0]!.i;

const rateIn = async (db: Db, owner: string, biz: string, month: string) =>
  (await asUser(db, owner, (tx) => inputs(tx, biz, month))).staff[0]!.baseRate;

/** update_staff as the owner, keeping name, joining date and shift. */
const updatePay = (
  db: Db,
  owner: string,
  staffId: string,
  baseRate: number,
  payFrom: string | null,
  phone: string | null = null,
) =>
  asUser(db, owner, (tx) =>
    tx.query(
      `select public.update_staff(p_staff_id => $1, p_name => 'Asha', p_phone => $2, p_base_rate => $3, p_pay_from => $4::date)`,
      [staffId, phone, baseRate, payFrom],
    ),
  );

async function setup(db: Db, label: string) {
  const { owner, biz } = await ownerWithBusiness(db, label);
  const staffId = await asUser(db, owner, (tx) =>
    createStaff(tx, biz, { name: 'Asha', joinDate: '2025-06-15', baseRate: 31000 }),
  );
  return { owner, biz, staffId };
}

const history = (db: Db, staffId: string) =>
  rows<{ effective_from: string; base_rate: string }>(
    db,
    "select to_char(effective_from, 'YYYY-MM-DD') as effective_from, base_rate from public.staff_pay_history where staff_id = $1 order by effective_from",
    [staffId],
  );

describe('pay history', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });

  it('a new staff member starts with one history row from their joining month', async () => {
    const { staffId } = await setup(db, 'histnew');
    expect(
      (await history(db, staffId)).map((h) => [h.effective_from, Number(h.base_rate)]),
    ).toEqual([['2025-06-01', 31000]]);
  });

  it("a raise from February leaves January at the old pay and doesn't make January's draft stale", async () => {
    const { owner, biz, staffId } = await setup(db, 'histraise');
    const janBefore = await asUser(db, owner, (tx) => inputs(tx, biz, '2026-01-01'));
    await updatePay(db, owner, staffId, 40000, '2026-02-01');
    const janAfter = await asUser(db, owner, (tx) => inputs(tx, biz, '2026-01-01'));
    expect(janAfter.staff[0]!.baseRate).toBe(31000);
    expect(janAfter.fingerprint).toBe(janBefore.fingerprint);
    expect(await rateIn(db, owner, biz, '2026-02-01')).toBe(40000);
    expect(await rateIn(db, owner, biz, '2026-03-01')).toBe(40000);
    // A date in the middle of a month counts from that month.
    await updatePay(db, owner, staffId, 42000, '2026-03-20');
    expect(await rateIn(db, owner, biz, '2026-02-01')).toBe(40000);
    expect(await rateIn(db, owner, biz, '2026-03-01')).toBe(42000);
  });

  it('a raise without a date applies from the current month only', async () => {
    const { owner, biz, staffId } = await setup(db, 'histtoday');
    await updatePay(db, owner, staffId, 35000, null);
    expect(await rateIn(db, owner, biz, '2026-01-01')).toBe(31000);
    const h = await history(db, staffId);
    expect(h).toHaveLength(2);
    const [today] = await rows<{ m: string }>(
      db,
      "select to_char(date_trunc('month', public.local_today($1)), 'YYYY-MM-DD') as m",
      [biz],
    );
    expect(h[1]!.effective_from).toBe(today!.m);
  });

  it('editing only the phone number adds no pay history and leaves the pay record untouched', async () => {
    const { owner, staffId } = await setup(db, 'histphone');
    const [before] = await rows<{ u: string }>(
      db,
      'select updated_at::text as u from public.staff_pay where staff_id = $1',
      [staffId],
    );
    await updatePay(db, owner, staffId, 31000, '2026-02-01', '98765 43210');
    const [after] = await rows<{ u: string }>(
      db,
      'select updated_at::text as u from public.staff_pay where staff_id = $1',
      [staffId],
    );
    expect(await history(db, staffId)).toHaveLength(1);
    expect(after!.u).toBe(before!.u);
  });

  it('a pay change dated into a finalized month is refused; from the next month it is fine', async () => {
    const { owner, biz, staffId } = await setup(db, 'histlocked');
    await finalizeMonth(db, owner, biz, '2026-01-01');
    await expect(updatePay(db, owner, staffId, 40000, '2026-01-01')).rejects.toThrow(
      /PAYROLL_LOCKED/,
    );
    await expect(updatePay(db, owner, staffId, 40000, '2025-12-01')).rejects.toThrow(
      /PAYROLL_LOCKED/,
    );
    await updatePay(db, owner, staffId, 40000, '2026-02-01');
    expect(await rateIn(db, owner, biz, '2026-02-01')).toBe(40000);
  });

  it('re-dating a raise earlier replaces the later change; a future month is refused', async () => {
    const { owner, biz, staffId } = await setup(db, 'histredate');
    await updatePay(db, owner, staffId, 40000, '2026-03-01');
    await updatePay(db, owner, staffId, 35000, '2026-02-01');
    expect(await rateIn(db, owner, biz, '2026-01-01')).toBe(31000);
    expect(await rateIn(db, owner, biz, '2026-02-01')).toBe(35000);
    expect(await rateIn(db, owner, biz, '2026-03-01')).toBe(35000);
    await expect(updatePay(db, owner, staffId, 50000, '2099-01-01')).rejects.toThrow(/NOT_ALLOWED/);
  });

  it("another business's owner cannot read pay history; the owner can", async () => {
    const { owner, staffId } = await setup(db, 'histread');
    const seen = await asUser(db, owner, (tx) =>
      rows(tx, 'select 1 from public.staff_pay_history where staff_id = $1', [staffId]),
    );
    expect(seen).toHaveLength(1);
    const stranger = (await ownerWithBusiness(db, 'histstranger')).owner;
    const hidden = await asUser(db, stranger, (tx) =>
      rows(tx, 'select 1 from public.staff_pay_history where staff_id = $1', [staffId]),
    );
    expect(hidden).toHaveLength(0);
  });
});
