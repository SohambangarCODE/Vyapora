import { beforeAll, describe, expect, it } from 'vitest';
import { addManager, createItem, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('inventory: items, suppliers and the stock ledger', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let manager: string;
  let worker: { user: string; staffId: string };
  let other: { owner: string; biz: string };
  let n = 0;
  const uniq = (s: string) => `${s} ${++n}`;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'invowner'));
    manager = (await addManager(db, biz, 'invmgr')).user;
    worker = await joinedWorker(db, owner, biz, 'invworker');
    other = await ownerWithBusiness(db, 'invother');
  });

  /** Runs one statement as `user` and returns the first column of the first row. */
  const one = async <T = unknown>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, async (tx) => {
      const r = await rows<Record<string, T>>(tx, sql, params);
      return r[0] ? Object.values(r[0])[0] : undefined;
    });
  const item = async (id: string) =>
    (
      await rows<{ stock_qty: string; cost_price: string | null; is_low: boolean; unit: string }>(
        db,
        'select stock_qty::text, cost_price::text, is_low, unit::text from public.items where id = $1',
        [id],
      )
    )[0]!;
  const movementSum = async (id: string) =>
    (
      await rows<{ s: string }>(
        db,
        'select coalesce(sum(qty), 0)::text as s from public.stock_movements where item_id = $1',
        [id],
      )
    )[0]!.s;
  const newItem = (opts: Parameters<typeof createItem>[2] = {}) =>
    asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Item'), ...opts }));
  const stockIn = (
    user: string,
    id: string,
    qty: number,
    cost: number | null = null,
    supplier: string | null = null,
  ) => one<string>(user, 'select public.stock_in($1, $2, $3, $4, null)', [id, qty, cost, supplier]);
  const stockOut = (
    user: string,
    id: string,
    qty: number,
    kind: string,
    note: string | null = null,
  ) =>
    one<string>(user, 'select public.stock_out($1, $2, $3::public.stock_move_kind, $4)', [
      id,
      qty,
      kind,
      note,
    ]);

  it('owner creates an item with opening stock; stock_qty equals the sum of its movements', async () => {
    const id = await asUser(db, owner, (tx) =>
      createItem(tx, biz, {
        name: uniq('Engine oil'),
        unit: 'l',
        reorderLevel: 5,
        openingQty: 12.5,
      }),
    );
    expect((await item(id)).stock_qty).toBe('12.500');
    expect(await movementSum(id)).toBe('12.500');
    const m = await rows<{ kind: string; qty: string; note: string }>(
      db,
      'select kind::text, qty::text, note from public.stock_movements where item_id = $1',
      [id],
    );
    expect(m).toEqual([{ kind: 'stock_in', qty: '12.500', note: 'Opening stock' }]);
  });

  it('a manager can stock in and out; a worker can read no inventory and call no inventory RPC', async () => {
    const id = await newItem();
    await stockIn(manager, id, 4);
    await stockOut(manager, id, 1, 'used');
    expect((await item(id)).stock_qty).toBe('3.000');
    for (const t of ['items', 'stock_movements', 'suppliers', 'item_categories']) {
      const c = await one<number>(worker.user, `select count(*)::int from public.${t}`);
      expect(c).toBe(0);
    }
    await expect(stockIn(worker.user, id, 1)).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('0.1 + 0.2 litres is exactly 0.3', async () => {
    const id = await newItem({ unit: 'l' });
    await stockIn(owner, id, 0.1);
    await stockIn(owner, id, 0.2);
    expect((await item(id)).stock_qty).toBe('0.300');
  });

  it('stock in with a unit cost above zero sets cost_price; zero or none leaves it', async () => {
    const id = await newItem();
    await stockIn(owner, id, 1, 40);
    expect((await item(id)).cost_price).toBe('40.00');
    await stockIn(owner, id, 1, 0);
    expect((await item(id)).cost_price).toBe('40.00');
    await stockIn(owner, id, 1, null);
    expect((await item(id)).cost_price).toBe('40.00');
  });

  it('stock out needs an out kind, and a note for damaged and lost', async () => {
    const id = await newItem({ openingQty: 10 });
    await expect(stockOut(owner, id, 1, 'stock_in')).rejects.toThrow(/NOT_ALLOWED/);
    await expect(stockOut(owner, id, 1, 'damaged', '  ')).rejects.toThrow(/NOTE_REQUIRED/);
    await expect(stockOut(owner, id, 1, 'lost')).rejects.toThrow(/NOTE_REQUIRED/);
    const mid = await stockOut(owner, id, 2, 'used');
    const [m] = await rows<{ qty: string }>(
      db,
      'select qty::text from public.stock_movements where id = $1',
      [mid],
    );
    expect(m!.qty).toBe('-2.000');
    await stockOut(owner, id, 1, 'damaged', 'Dropped');
    expect((await item(id)).stock_qty).toBe('7.000');
  });

  it('stock may go negative and the item is then low', async () => {
    const id = await newItem({ openingQty: 1 });
    await stockOut(owner, id, 3, 'sold');
    const i = await item(id);
    expect(i.stock_qty).toBe('-2.000');
    expect(i.is_low).toBe(true);
  });

  it('is_low follows the reorder level', async () => {
    const id = await newItem({ reorderLevel: 5, openingQty: 5 });
    expect((await item(id)).is_low).toBe(true);
    await stockIn(owner, id, 1);
    expect((await item(id)).is_low).toBe(false);
    const zero = await newItem({ reorderLevel: 0 });
    expect((await item(zero)).is_low).toBe(false);
  });

  it('count_stock records the difference, and nothing when it matches', async () => {
    const id = await newItem({ openingQty: 10 });
    const mid = await one<string>(owner, 'select public.count_stock($1, 7, $2)', [
      id,
      'Shelf count',
    ]);
    const [m] = await rows<{ kind: string; qty: string }>(
      db,
      'select kind::text, qty::text from public.stock_movements where id = $1',
      [mid],
    );
    expect(m).toEqual({ kind: 'adjustment', qty: '-3.000' });
    expect((await item(id)).stock_qty).toBe('7.000');
    expect(await one(owner, 'select public.count_stock($1, 7, $2)', [id, 'Again'])).toBeNull();
    const c = await one<number>(
      owner,
      'select count(*)::int from public.stock_movements where item_id = $1',
      [id],
    );
    expect(c).toBe(2);
    await expect(one(owner, 'select public.count_stock($1, 5, null)', [id])).rejects.toThrow(
      /NOTE_REQUIRED/,
    );
  });

  it('undo reverses a stock out once; a second undo is ALREADY_UNDONE', async () => {
    const id = await newItem({ openingQty: 10 });
    const out = await stockOut(owner, id, 4, 'used');
    const rev = await one<string>(owner, 'select public.undo_movement($1, $2)', [
      out,
      'Wrong item',
    ]);
    const [r] = await rows<{ kind: string; qty: string; reverses_id: string }>(
      db,
      'select kind::text, qty::text, reverses_id from public.stock_movements where id = $1',
      [rev],
    );
    expect(r).toEqual({ kind: 'reversal', qty: '4.000', reverses_id: out });
    expect((await item(id)).stock_qty).toBe('10.000');
    await expect(
      one(manager, 'select public.undo_movement($1, $2)', [out, 'Again']),
    ).rejects.toThrow(/ALREADY_UNDONE/);
    expect((await item(id)).stock_qty).toBe('10.000');
  });

  it('undo is refused on adjustments and reversals, allowed on a stock_in', async () => {
    const id = await newItem({ openingQty: 10 });
    const adj = await one<string>(owner, 'select public.count_stock($1, 8, $2)', [id, 'Count']);
    await expect(one(owner, 'select public.undo_movement($1, $2)', [adj, 'x'])).rejects.toThrow(
      /CANNOT_UNDO/,
    );
    const inn = await stockIn(owner, id, 2);
    await expect(one(owner, 'select public.undo_movement($1, null)', [inn])).rejects.toThrow(
      /NOTE_REQUIRED/,
    );
    const rev = await one<string>(owner, 'select public.undo_movement($1, $2)', [inn, 'Typo']);
    await expect(one(owner, 'select public.undo_movement($1, $2)', [rev, 'x'])).rejects.toThrow(
      /CANNOT_UNDO/,
    );
    const [opening] = await rows<{ id: string }>(
      db,
      "select id from public.stock_movements where item_id = $1 and note = 'Opening stock'",
      [id],
    );
    await one(owner, 'select public.undo_movement($1, $2)', [opening!.id, 'No opening stock']);
    expect((await item(id)).stock_qty).toBe('-2.000');
  });

  it('undo works on an archived item; new stock changes on it are ITEM_ARCHIVED', async () => {
    const id = await newItem({ openingQty: 5 });
    const out = await stockOut(owner, id, 1, 'used');
    await one(owner, 'select public.set_item_active($1, false)', [id]);
    await expect(stockIn(owner, id, 1)).rejects.toThrow(/ITEM_ARCHIVED/);
    await expect(stockOut(owner, id, 1, 'used')).rejects.toThrow(/ITEM_ARCHIVED/);
    await expect(one(owner, 'select public.count_stock($1, 1, $2)', [id, 'c'])).rejects.toThrow(
      /ITEM_ARCHIVED/,
    );
    await one(owner, 'select public.undo_movement($1, $2)', [out, 'Mistake']);
    expect((await item(id)).stock_qty).toBe('5.000');
  });

  it('movements cannot be inserted, updated or deleted directly', async () => {
    const id = await newItem({ openingQty: 1 });
    await expect(
      asUser(db, owner, (tx) =>
        tx.query(
          "insert into public.stock_movements (business_id, item_id, qty, kind) values ($1, $2, 5, 'stock_in')",
          [biz, id],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, owner, (tx) =>
        tx.query('update public.stock_movements set qty = 99 where item_id = $1', [id]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, owner, (tx) =>
        tx.query('delete from public.stock_movements where item_id = $1', [id]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, owner, (tx) =>
        tx.query('update public.items set stock_qty = 99 where id = $1', [id]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('item names and SKUs are unique among active items, case-insensitive', async () => {
    const name = uniq('Engine Oil');
    const first = await asUser(db, owner, (tx) => createItem(tx, biz, { name, sku: `SKU-${n}` }));
    await expect(
      asUser(db, owner, (tx) => createItem(tx, biz, { name: name.toLowerCase() })),
    ).rejects.toThrow(/ITEM_NAME_TAKEN/);
    await expect(
      asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Other'), sku: `sku-${n - 1}` })),
    ).rejects.toThrow(/SKU_TAKEN/);
    await one(owner, 'select public.set_item_active($1, false)', [first]);
    const second = await asUser(db, owner, (tx) =>
      createItem(tx, biz, { name: name.toLowerCase(), sku: `SKU-${n - 1}` }),
    );
    expect(second).toBeTruthy();
    await expect(one(owner, 'select public.set_item_active($1, true)', [first])).rejects.toThrow(
      /ITEM_NAME_TAKEN/,
    );
  });

  it("an item's unit cannot change once it has movements", async () => {
    const save = (id: string, unit: string) =>
      one(
        owner,
        'select public.save_item($1, $2, $3, null, $4::public.stock_unit, null, null, null, 0, null)',
        [biz, id, uniq('Renamed'), unit],
      );
    const moved = await newItem({ openingQty: 1 });
    await expect(save(moved, 'kg')).rejects.toThrow(/UNIT_LOCKED/);
    const fresh = await newItem();
    await save(fresh, 'kg');
    expect((await item(fresh)).unit).toBe('kg');
  });

  it('quantities and prices are validated on the server', async () => {
    const id = await newItem();
    for (const q of [0, -1, 1000001, 0.0001]) {
      await expect(stockIn(owner, id, q)).rejects.toThrow(/INVALID_QTY/);
    }
    for (const c of [-1, 1000001, 1.005]) {
      await expect(stockIn(owner, id, 1, c)).rejects.toThrow(/INVALID_AMOUNT/);
    }
    await expect(
      asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Bad'), costPrice: 1.005 })),
    ).rejects.toThrow(/INVALID_AMOUNT/);
  });

  it('categories: unique names, cannot delete one in use', async () => {
    const name = uniq('Fluids');
    const cat = await one<string>(owner, 'select public.save_category($1, null, $2)', [biz, name]);
    await expect(
      one(owner, 'select public.save_category($1, null, $2)', [biz, name.toUpperCase()]),
    ).rejects.toThrow(/CATEGORY_NAME_TAKEN/);
    await asUser(db, owner, (tx) =>
      createItem(tx, biz, { name: uniq('Coolant'), categoryId: cat }),
    );
    await expect(one(owner, 'select public.delete_category($1)', [cat])).rejects.toThrow(
      /CATEGORY_IN_USE/,
    );
    const spare = await one<string>(owner, 'select public.save_category($1, null, $2)', [
      biz,
      uniq('Spare'),
    ]);
    await one(owner, 'select public.save_category($1, $2, $3)', [biz, spare, uniq('Renamed')]);
    await one(owner, 'select public.delete_category($1)', [spare]);
    expect(
      await one<number>(owner, 'select count(*)::int from public.item_categories where id = $1', [
        spare,
      ]),
    ).toBe(0);
  });

  it('suppliers: unique names and GSTIN format', async () => {
    const name = uniq('Sharma Traders');
    const sup = await one<string>(
      owner,
      'select public.save_supplier($1, null, $2, $3, $4, null)',
      [biz, name, '9876543210', '27abcde1234f1z5'],
    );
    const [s] = await rows<{ gstin: string }>(
      db,
      'select gstin from public.suppliers where id = $1',
      [sup],
    );
    expect(s!.gstin).toBe('27ABCDE1234F1Z5');
    await expect(
      one(owner, 'select public.save_supplier($1, null, $2, null, null, null)', [
        biz,
        name.toLowerCase(),
      ]),
    ).rejects.toThrow(/SUPPLIER_NAME_TAKEN/);
    await expect(
      one(owner, 'select public.save_supplier($1, null, $2, null, $3, null)', [
        biz,
        uniq('X'),
        '27abcde',
      ]),
    ).rejects.toThrow(/GSTIN_INVALID/);
    await one(owner, 'select public.set_supplier_active($1, false)', [sup]);
    const [a] = await rows<{ active: boolean }>(
      db,
      'select active from public.suppliers where id = $1',
      [sup],
    );
    expect(a!.active).toBe(false);
  });

  it('a stock in can name its supplier', async () => {
    const id = await newItem();
    const sup = await one<string>(
      owner,
      'select public.save_supplier($1, null, $2, null, null, null)',
      [biz, uniq('Supplier')],
    );
    const mid = await stockIn(owner, id, 3, 25, sup);
    const [m] = await rows<{ supplier_id: string; unit_cost: string }>(
      db,
      'select supplier_id, unit_cost::text from public.stock_movements where id = $1',
      [mid],
    );
    expect(m).toEqual({ supplier_id: sup, unit_cost: '25.00' });
  });

  it('ids from another business are refused', async () => {
    const mine = await newItem();
    const theirs = await asUser(db, other.owner, (tx) =>
      createItem(tx, other.biz, { name: uniq('Theirs') }),
    );
    const theirCat = await one<string>(other.owner, 'select public.save_category($1, null, $2)', [
      other.biz,
      uniq('C'),
    ]);
    const theirSup = await one<string>(
      other.owner,
      'select public.save_supplier($1, null, $2, null, null, null)',
      [other.biz, uniq('S')],
    );
    await expect(stockIn(owner, theirs, 1)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(
      asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Cat'), categoryId: theirCat })),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(stockIn(owner, mine, 1, null, theirSup)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(one(owner, 'select public.delete_category($1)', [theirCat])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    expect((await item(theirs)).stock_qty).toBe('0.000');
  });

  it('writes are audited', async () => {
    const id = await newItem({ openingQty: 2 });
    await one(owner, 'select public.set_item_active($1, false)', [id]);
    const out = (
      await rows<{ id: string }>(db, 'select id from public.stock_movements where item_id = $1', [
        id,
      ])
    )[0]!.id;
    await one(owner, 'select public.undo_movement($1, $2)', [out, 'Audit test']);
    await one(owner, 'select public.save_category($1, null, $2)', [biz, uniq('Audited')]);
    await one(owner, 'select public.save_supplier($1, null, $2, null, null, null)', [
      biz,
      uniq('Audited'),
    ]);
    const actions = (
      await rows<{ action: string }>(
        db,
        'select distinct action from public.audit_log where business_id = $1',
        [biz],
      )
    ).map((r) => r.action);
    for (const a of [
      'item.saved',
      'item.archived',
      'category.saved',
      'supplier.saved',
      'movement.undone',
    ]) {
      expect(actions).toContain(a);
    }
  });

  it('with the inventory module off, RPCs say MODULE_DISABLED', async () => {
    const solo = await ownerWithBusiness(db, 'invnomod');
    const id = await asUser(db, solo.owner, (tx) => createItem(tx, solo.biz, { name: 'Bolt' }));
    await db.query(
      "update public.business_modules set enabled = false where business_id = $1 and module_key = 'inventory'",
      [solo.biz],
    );
    await expect(stockIn(solo.owner, id, 1)).rejects.toThrow(/MODULE_DISABLED/);
  });
});
