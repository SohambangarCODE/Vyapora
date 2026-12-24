import { beforeAll, describe, expect, it } from 'vitest';
import {
  addManager,
  createCustomer,
  createInvoice,
  createItem,
  joinedWorker,
  ownerWithBusiness,
  type InvoiceInput,
} from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

interface Report {
  sales: number;
  invoice_count: number;
  collected: number;
  cgst: number;
  sgst: number;
  purchases: number;
  owed_now: number;
  bucket: 'day' | 'month';
  series: { period: string; sales: number; collected: number }[];
  top_items: { item_id: string; name: string; qty: number; amount: number }[];
}

describe('sales report', () => {
  let db: Db;
  let n = 0;
  const label = (s: string) => `${s}${++n}`;

  beforeAll(async () => {
    db = await createTestDb();
  });

  const fresh = (s: string) => ownerWithBusiness(db, label(s));
  const one = async <T = unknown>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, async (tx) => {
      const r = await rows<Record<string, T>>(tx, sql, params);
      return r[0] ? Object.values(r[0])[0] : undefined;
    });
  const report = (user: string, biz: string, from: string, to: string) =>
    one<Report>(user, 'select public.sales_report($1, $2::date, $3::date)', [
      biz,
      from,
      to,
    ]) as Promise<Report>;
  const create = (user: string, biz: string, input: InvoiceInput) =>
    asUser(db, user, (tx) => createInvoice(tx, biz, input));
  const text = (rate: number, gst = 0) => ({
    description: 'x',
    qty: 1,
    rate,
    discount: 0,
    gst_rate: gst,
  });

  it('sales and count exclude cancelled invoices and use the invoice date', async () => {
    const o = await fresh('rsales');
    await create(o.owner, o.biz, { date: '2026-05-31', lines: [text(1000)] });
    await create(o.owner, o.biz, { date: '2026-06-01', lines: [text(100)] });
    const c = await create(o.owner, o.biz, { date: '2026-06-02', lines: [text(50)] });
    await create(o.owner, o.biz, { date: '2026-06-30', lines: [text(25)] });
    await one(o.owner, 'select public.cancel_invoice($1, $2)', [c, 'x']);
    await create(o.owner, o.biz, { date: '2026-07-01', lines: [text(7)] });
    const r = await report(o.owner, o.biz, '2026-06-01', '2026-06-30');
    expect(r.sales).toBe(125);
    expect(r.invoice_count).toBe(2);
  });

  it('collected uses active payments by paid_on, also for invoices from before the range', async () => {
    const o = await fresh('rcoll');
    const cust = await asUser(db, o.owner, (tx) => createCustomer(tx, o.biz));
    const old = await create(o.owner, o.biz, {
      customerId: cust,
      paymentMode: 'none',
      date: '2026-05-20',
      lines: [text(500)],
    });
    await one(o.owner, "select public.add_payment($1, 200, 'upi', '2026-06-05', null)", [old]);
    const voided = (await one<string>(
      o.owner,
      "select public.add_payment($1, 100, 'cash', '2026-06-06', null)",
      [old],
    ))!;
    await one(o.owner, 'select public.void_payment($1, $2)', [voided, 'x']);
    await create(o.owner, o.biz, { date: '2026-06-10', lines: [text(80)] });
    const r = await report(o.owner, o.biz, '2026-06-01', '2026-06-30');
    expect(r.collected).toBe(280);
    expect(r.sales).toBe(80);
  });

  it('cgst/sgst sum active invoices; purchases sums active purchases by bill date', async () => {
    const o = await fresh('rgst');
    await one(
      o.owner,
      "select public.save_billing_settings($1, 'GST Shop', null, '27ABCDE1234F1Z5', true, null, null, null)",
      [o.biz],
    );
    await create(o.owner, o.biz, {
      date: '2026-06-01',
      pricesIncludeGst: false,
      lines: [text(100, 18)],
    });
    const c = await create(o.owner, o.biz, {
      date: '2026-06-02',
      pricesIncludeGst: false,
      lines: [text(100, 18)],
    });
    await one(o.owner, 'select public.cancel_invoice($1, $2)', [c, 'x']);
    const item = await asUser(db, o.owner, (tx) => createItem(tx, o.biz, { name: 'Filter' }));
    const buy = (date: string, cost: number) =>
      one<string>(
        o.owner,
        'select public.create_purchase($1, null, null, $2::date, null, $3::jsonb)',
        [o.biz, date, JSON.stringify([{ item_id: item, qty: 2, unit_cost: cost }])],
      );
    await buy('2026-06-03', 40);
    const p2 = (await buy('2026-06-04', 10))!;
    await one(o.owner, 'select public.cancel_purchase($1, $2)', [p2, 'x']);
    await buy('2026-07-01', 99);
    const r = await report(o.owner, o.biz, '2026-06-01', '2026-06-30');
    expect([r.cgst, r.sgst, r.sales, r.purchases]).toEqual([9, 9, 118, 80]);
  });

  it('owed_now is all active balances regardless of range', async () => {
    const o = await fresh('rowed');
    const cust = await asUser(db, o.owner, (tx) => createCustomer(tx, o.biz));
    await create(o.owner, o.biz, {
      customerId: cust,
      paymentMode: 'none',
      date: '2026-01-10',
      lines: [text(300)],
    });
    await create(o.owner, o.biz, {
      customerId: cust,
      paymentMode: 'part',
      paymentAmount: 50,
      date: '2026-08-10',
      lines: [text(100)],
    });
    const r = await report(o.owner, o.biz, '2026-06-01', '2026-06-30');
    expect(r.owed_now).toBe(350);
    expect(r.sales).toBe(0);
  });

  it('series has every day with zeros; bucket is month when the range is over 62 days', async () => {
    const o = await fresh('rseries');
    await create(o.owner, o.biz, { date: '2026-06-02', lines: [text(10)] });
    await create(o.owner, o.biz, { date: '2026-06-02', lines: [text(5)] });
    const d = await report(o.owner, o.biz, '2026-06-01', '2026-06-03');
    expect(d.bucket).toBe('day');
    expect(d.series).toEqual([
      { period: '2026-06-01', sales: 0, collected: 0 },
      { period: '2026-06-02', sales: 15, collected: 15 },
      { period: '2026-06-03', sales: 0, collected: 0 },
    ]);
    expect((await report(o.owner, o.biz, '2026-06-01', '2026-08-01')).bucket).toBe('day');
    const m = await report(o.owner, o.biz, '2026-05-15', '2026-08-01');
    expect(m.bucket).toBe('month');
    expect(m.series.map((s) => [s.period, s.sales])).toEqual([
      ['2026-05-01', 0],
      ['2026-06-01', 15],
      ['2026-07-01', 0],
      ['2026-08-01', 0],
    ]);
  });

  it('top_items ranks item lines by amount, at most 10', async () => {
    const o = await fresh('rtop');
    const items: string[] = [];
    for (let i = 1; i <= 12; i++) {
      items.push(await asUser(db, o.owner, (tx) => createItem(tx, o.biz, { name: `Part ${i}` })));
    }
    await create(o.owner, o.biz, {
      date: '2026-06-01',
      lines: items.map((id, i) => ({
        item_id: id,
        qty: 1,
        rate: (i + 1) * 10,
        discount: 0,
        gst_rate: 0,
      })),
    });
    await create(o.owner, o.biz, {
      date: '2026-06-02',
      lines: [{ item_id: items[0]!, qty: 20, rate: 10, discount: 0, gst_rate: 0 }, text(9999)],
    });
    const r = await report(o.owner, o.biz, '2026-06-01', '2026-06-30');
    expect(r.top_items).toHaveLength(10);
    expect(r.top_items[0]).toEqual({ item_id: items[0], name: 'Part 1', qty: 21, amount: 210 });
    expect(r.top_items[1]).toMatchObject({ name: 'Part 12', amount: 120 });
    expect(r.top_items.map((t) => t.name)).not.toContain('Part 2');
  });

  it('a range over 366 days or reversed is INVALID_RANGE', async () => {
    const o = await fresh('rrange');
    await expect(report(o.owner, o.biz, '2026-06-02', '2026-06-01')).rejects.toThrow(
      /INVALID_RANGE/,
    );
    await expect(report(o.owner, o.biz, '2025-01-01', '2026-01-02')).rejects.toThrow(
      /INVALID_RANGE/,
    );
    expect((await report(o.owner, o.biz, '2025-01-01', '2026-01-01')).bucket).toBe('month');
  });

  it('a manager can run it; a worker cannot; reports module off → MODULE_DISABLED', async () => {
    const o = await fresh('raccess');
    const mgr = (await addManager(db, o.biz, label('rmgr'))).user;
    const worker = await joinedWorker(db, o.owner, o.biz, label('rworker'));
    expect((await report(mgr, o.biz, '2026-06-01', '2026-06-30')).sales).toBe(0);
    await expect(report(worker.user, o.biz, '2026-06-01', '2026-06-30')).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    const other = await fresh('rother');
    await expect(report(other.owner, o.biz, '2026-06-01', '2026-06-30')).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    await db.query(
      "update public.business_modules set enabled = false where business_id = $1 and module_key = 'reports'",
      [o.biz],
    );
    await expect(report(o.owner, o.biz, '2026-06-01', '2026-06-30')).rejects.toThrow(
      /MODULE_DISABLED/,
    );
  });
});
