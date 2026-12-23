import { computePayroll, type PayrollInputs } from '@vyapora/payroll';
import { beforeAll, describe, expect, it } from 'vitest';
import { createStaff, ownerWithBusiness, recordAdvance } from './fixtures';
import { asUser, createTestDb, rows, type Db, type Tx } from './harness';

const JAN = '2026-01-01';
type Inputs = PayrollInputs & { fingerprint: string };

const inputs = async (tx: Tx, biz: string): Promise<Inputs> =>
  (await rows<{ i: Inputs }>(tx, 'select public.payroll_inputs($1, $2::date) as i', [biz, JAN]))[0]!.i;

const save = async (tx: Tx, biz: string, body: unknown, fingerprint: string) =>
  (
    await rows<{ id: string }>(tx, 'select public.save_payroll_draft($1, $2::date, $3::jsonb, $4) as id', [
      biz,
      JAN,
      JSON.stringify(body),
      fingerprint,
    ])
  )[0]!.id;

const owed = async (db: Db, advanceId: string) =>
  Number((await rows<{ o: string }>(db, 'select public.advance_outstanding($1) as o', [advanceId]))[0]!.o);

async function setup(db: Db, label: string) {
  const { owner, biz } = await ownerWithBusiness(db, label);
  const staffId = await asUser(db, owner, (tx) =>
    createStaff(tx, biz, { name: label, joinDate: '2025-01-01', baseRate: 31000 }),
  );
  return { owner, biz, staffId };
}

describe('advance recovery per advance', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createTestDb();
  });

  it('finalize recovers only what each advance is due: a manual advance is left alone, a later start month waits', async () => {
    const { owner, biz, staffId } = await setup(db, 'permode');
    const manual = await asUser(db, owner, (tx) =>
      recordAdvance(tx, staffId, { amount: 5000, givenOn: '2026-01-01', mode: 'manual' }),
    );
    const later = await asUser(db, owner, (tx) =>
      recordAdvance(tx, staffId, { amount: 2000, givenOn: '2026-01-15', startMonth: '2026-02-01' }),
    );
    const full = await asUser(db, owner, (tx) =>
      recordAdvance(tx, staffId, { amount: 1000, givenOn: '2026-01-20' }),
    );
    await asUser(db, owner, async (tx) => {
      const i = await inputs(tx, biz);
      const body = computePayroll(i).map((d) => ({ staffId: d.staffId, lines: d.lines, days: d.days }));
      const runId = await save(tx, biz, body, i.fingerprint);
      await tx.query('select public.finalize_payroll($1)', [runId]);
    });
    expect([await owed(db, manual), await owed(db, later), await owed(db, full)]).toEqual([5000, 2000, 0]);
  });

  it("allocations must name the person's own open advances, add up to the advance line and stay within each balance", async () => {
    const { owner, biz, staffId } = await setup(db, 'alloccheck');
    const a = await asUser(db, owner, (tx) => recordAdvance(tx, staffId, { amount: 300, givenOn: '2026-01-05' }));
    const b = await asUser(db, owner, (tx) => recordAdvance(tx, staffId, { amount: 200, givenOn: '2026-01-06' }));
    const { staffId: otherStaff, owner: otherOwner } = await setup(db, 'allocother');
    const foreign = await asUser(db, otherOwner, (tx) =>
      recordAdvance(tx, otherStaff, { amount: 300, givenOn: '2026-01-05' }),
    );
    const i = await asUser(db, owner, (tx) => inputs(tx, biz));
    const base = { code: 'base', amount: 31000, note: null };
    const attempt = (advance: Record<string, unknown>) =>
      asUser(db, owner, (tx) =>
        save(tx, biz, [{ staffId, lines: [base, { code: 'advance', note: null, ...advance }], days: {} }], i.fingerprint),
      );
    await expect(attempt({ amount: 100 })).rejects.toThrow(/NOT_ALLOWED/);
    await expect(attempt({ amount: 100, allocations: [{ advanceId: a, amount: 50 }] })).rejects.toThrow(/NOT_ALLOWED/);
    await expect(attempt({ amount: 100, allocations: [{ advanceId: foreign, amount: 100 }] })).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    await expect(
      attempt({ amount: 100, allocations: [{ advanceId: a, amount: 50 }, { advanceId: a, amount: 50 }] }),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(attempt({ amount: 250, allocations: [{ advanceId: b, amount: 250 }] })).rejects.toThrow(
      /ADVANCE_RECOVERY_TOO_HIGH/,
    );
    // The owner chose to take 50 from the newer advance only: that is what finalize records.
    const runId = await attempt({ amount: 50, allocations: [{ advanceId: b, amount: 50 }] });
    await asUser(db, owner, (tx) => tx.query('select public.finalize_payroll($1)', [runId]));
    expect([await owed(db, a), await owed(db, b)]).toEqual([300, 150]);
  });
});
