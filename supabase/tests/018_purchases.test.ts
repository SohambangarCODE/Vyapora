import { beforeAll, describe, expect, it } from 'vitest';
import { createItem, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('inventory: purchases', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let worker: { user: string; staffId: string };
  let other: { owner: string; biz: string };
  let n = 0;
  const uniq = (s: string) => `${s} ${++n}`;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'purowner'));
    worker = await joinedWorker(db, owner, biz, 'purworker');
    other = await ownerWithBusiness(db, 'purother');
  });

  const one = async <T = unknown>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, async (tx) => {
      const r = await rows<Record<string, T>>(tx, sql, params);
      return r[0] ? Object.values(r[0])[0] : undefined;
    });
  const item = async (id: string) =>
    (
      await rows<{ stock_qty: string; cost_price: string | null; is_low: boolean }>(
        db,
        'select stock_qty::text, cost_price::text, is_low from public.items where id = $1',
        [id],
      )
    )[0]!;
  const newItem = (opts: Parameters<typeof createItem>[2] = {}) =>
    asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Part'), ...opts }));
  type Line = { item_id: string; qty: number; unit_cost: number };
  const buy = (
    user: string,
    lines: Line[],
    opts: { business?: string; supplier?: string | null; billDate?: string | null } = {},
  ) =>
    one<string>(user, 'select public.create_purchase($1, $2, $3, $4, $5, $6::jsonb)', [
      opts.business ?? biz,
      opts.supplier ?? null,
      'B-101',
      opts.billDate ?? null,
      null,
      JSON.stringify(lines),
    ]);
  const cancel = (user: string, id: string, reason: string | null) =>
    one(user, 'select public.cancel_purchase($1, $2)', [id, reason]);

  it('a purchase adds one purchase movement per line and the server computes the total', async () => {
    const a = await newItem();
    const b = await newItem({ unit: 'l' });
    const pid = await buy(owner, [
      { item_id: a, qty: 10, unit_cost: 40.5 },
      { item_id: b, qty: 2.5, unit_cost: 100 },
    ]);
    const [p] = await rows<{ total: string; bill_date: string; status: string }>(
      db,
      'select total::text, bill_date::text, status from public.purchases where id = $1',
      [pid],
    );
    expect(p!.total).toBe('655.00');
    expect(p!.status).toBe('active');
    const today = (
      await rows<{ d: string }>(db, 'select public.local_today($1)::text as d', [biz])
    )[0]!.d;
    expect(p!.bill_date).toBe(today);
    const m = await rows<{ kind: string; qty: string; purchase_id: string }>(
      db,
      'select m.kind::text, m.qty::text, m.purchase_id from public.stock_movements m where m.purchase_id = $1 order by m.qty',
      [pid],
    );
    expect(m).toEqual([
      { kind: 'purchase', qty: '2.500', purchase_id: pid },
      { kind: 'purchase', qty: '10.000', purchase_id: pid },
    ]);
    expect((await item(a)).stock_qty).toBe('10.000');
    expect((await item(b)).stock_qty).toBe('2.500');
    const lines = await one<number>(
      owner,
      'select count(*)::int from public.purchase_lines where purchase_id = $1',
      [pid],
    );
    expect(lines).toBe(2);
  });

  it('lines with cost above zero set the item cost price; a zero-cost line does not', async () => {
    const a = await newItem({ costPrice: 30 });
    await buy(owner, [{ item_id: a, qty: 1, unit_cost: 0 }]);
    expect((await item(a)).cost_price).toBe('30.00');
    await buy(owner, [{ item_id: a, qty: 1, unit_cost: 35 }]);
    expect((await item(a)).cost_price).toBe('35.00');
  });

  it('the bill date defaults to today and cannot be in the future', async () => {
    const a = await newItem();
    const tomorrow = (
      await rows<{ d: string }>(db, 'select (public.local_today($1) + 1)::text as d', [biz])
    )[0]!.d;
    await expect(
      buy(owner, [{ item_id: a, qty: 1, unit_cost: 1 }], { billDate: tomorrow }),
    ).rejects.toThrow(/DATE_IN_FUTURE/);
  });

  it('no lines, or more than 100, is NO_LINES', async () => {
    const a = await newItem();
    await expect(buy(owner, [])).rejects.toThrow(/NO_LINES/);
    const many = Array.from({ length: 101 }, () => ({ item_id: a, qty: 1, unit_cost: 1 }));
    await expect(buy(owner, many)).rejects.toThrow(/NO_LINES/);
  });

  it('line quantities and costs are validated', async () => {
    const a = await newItem();
    await expect(buy(owner, [{ item_id: a, qty: 0, unit_cost: 1 }])).rejects.toThrow(/INVALID_QTY/);
    await expect(buy(owner, [{ item_id: a, qty: 1, unit_cost: -1 }])).rejects.toThrow(
      /INVALID_AMOUNT/,
    );
  });

  it('cancelling reverses every line once, needs a reason, and cannot be repeated', async () => {
    const a = await newItem();
    const b = await newItem();
    const pid = await buy(owner, [
      { item_id: a, qty: 3, unit_cost: 10 },
      { item_id: b, qty: 4, unit_cost: 10 },
    ]);
    await expect(cancel(owner, pid!, '  ')).rejects.toThrow(/NOTE_REQUIRED/);
    await cancel(owner, pid!, 'Wrong bill');
    const [p] = await rows<{ status: string; cancel_reason: string }>(
      db,
      'select status, cancel_reason from public.purchases where id = $1',
      [pid],
    );
    expect(p).toEqual({ status: 'cancelled', cancel_reason: 'Wrong bill' });
    const revs = await rows<{ qty: string }>(
      db,
      `select r.qty::text from public.stock_movements r
       join public.stock_movements m on m.id = r.reverses_id where m.purchase_id = $1 and r.kind = 'reversal'`,
      [pid],
    );
    expect(revs).toHaveLength(2);
    expect((await item(a)).stock_qty).toBe('0.000');
    expect((await item(b)).stock_qty).toBe('0.000');
    await expect(cancel(owner, pid!, 'Again')).rejects.toThrow(/ALREADY_CANCELLED/);
  });

  it('cancelling after the goods were sold makes stock negative and the item low', async () => {
    const a = await newItem();
    const pid = await buy(owner, [{ item_id: a, qty: 5, unit_cost: 10 }]);
    await one(owner, "select public.stock_out($1, 4, 'sold', null)", [a]);
    await cancel(owner, pid!, 'Returned bill');
    const i = await item(a);
    expect(i.stock_qty).toBe('-4.000');
    expect(i.is_low).toBe(true);
  });

  it('cancelling reverses lines of archived items too', async () => {
    const a = await newItem();
    const pid = await buy(owner, [{ item_id: a, qty: 2, unit_cost: 10 }]);
    await one(owner, 'select public.set_item_active($1, false)', [a]);
    await cancel(owner, pid!, 'Cancelled order');
    expect((await item(a)).stock_qty).toBe('0.000');
  });

  it('an archived item cannot be bought', async () => {
    const a = await newItem();
    await one(owner, 'select public.set_item_active($1, false)', [a]);
    await expect(buy(owner, [{ item_id: a, qty: 1, unit_cost: 1 }])).rejects.toThrow(
      /ITEM_ARCHIVED/,
    );
  });

  it('purchase movements cannot be undone one by one', async () => {
    const a = await newItem();
    const pid = await buy(owner, [{ item_id: a, qty: 2, unit_cost: 10 }]);
    const [m] = await rows<{ id: string }>(
      db,
      'select id from public.stock_movements where purchase_id = $1',
      [pid],
    );
    await expect(one(owner, 'select public.undo_movement($1, $2)', [m!.id, 'x'])).rejects.toThrow(
      /CANNOT_UNDO/,
    );
  });

  it('a line item, supplier or purchase from another business is refused', async () => {
    const mine = await newItem();
    const theirs = await asUser(db, other.owner, (tx) =>
      createItem(tx, other.biz, { name: uniq('Theirs') }),
    );
    const theirSup = await one<string>(
      other.owner,
      'select public.save_supplier($1, null, $2, null, null, null)',
      [other.biz, uniq('S')],
    );
    await expect(buy(owner, [{ item_id: theirs, qty: 1, unit_cost: 1 }])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    await expect(
      buy(owner, [{ item_id: mine, qty: 1, unit_cost: 1 }], { supplier: theirSup }),
    ).rejects.toThrow(/NOT_ALLOWED/);
    const theirPurchase = await buy(other.owner, [{ item_id: theirs, qty: 1, unit_cost: 1 }], {
      business: other.biz,
    });
    await expect(cancel(owner, theirPurchase!, 'Not mine')).rejects.toThrow(/NOT_ALLOWED/);
    expect((await item(mine)).stock_qty).toBe('0.000');
    expect((await item(theirs)).stock_qty).toBe('1.000');
  });

  it('a worker cannot see or create purchases', async () => {
    const a = await newItem();
    await buy(owner, [{ item_id: a, qty: 1, unit_cost: 1 }]);
    expect(await one<number>(worker.user, 'select count(*)::int from public.purchases')).toBe(0);
    expect(await one<number>(worker.user, 'select count(*)::int from public.purchase_lines')).toBe(
      0,
    );
    await expect(buy(worker.user, [{ item_id: a, qty: 1, unit_cost: 1 }])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
  });

  it('a business with items, suppliers, purchases and undone movements can still be deleted', async () => {
    const solo = await ownerWithBusiness(db, 'purdelete');
    const cat = await one<string>(solo.owner, 'select public.save_category($1, null, $2)', [
      solo.biz,
      'Parts',
    ]);
    const sup = await one<string>(
      solo.owner,
      'select public.save_supplier($1, null, $2, null, null, null)',
      [solo.biz, 'Vendor'],
    );
    const a = await asUser(db, solo.owner, (tx) =>
      createItem(tx, solo.biz, { name: 'Gear', categoryId: cat }),
    );
    const inn = await one<string>(solo.owner, 'select public.stock_in($1, 2, 5, $2, null)', [
      a,
      sup,
    ]);
    await one(solo.owner, 'select public.undo_movement($1, $2)', [inn, 'Oops']);
    await buy(solo.owner, [{ item_id: a, qty: 1, unit_cost: 1 }], {
      business: solo.biz,
      supplier: sup,
    });
    await db.query('delete from public.businesses where id = $1', [solo.biz]);
    expect(
      await one<number>(owner, 'select count(*)::int from public.items where id = $1', [a]),
    ).toBe(0);
  });

  it('create and cancel are audited', async () => {
    const a = await newItem();
    const pid = await buy(owner, [{ item_id: a, qty: 1, unit_cost: 1 }]);
    await cancel(owner, pid!, 'Audit');
    const actions = (
      await rows<{ action: string }>(
        db,
        'select action from public.audit_log where entity_id = $1',
        [pid],
      )
    ).map((r) => r.action);
    expect(actions.sort()).toEqual(['purchase.cancelled', 'purchase.created']);
  });
});
