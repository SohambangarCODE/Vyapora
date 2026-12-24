import { beforeAll, describe, expect, it } from 'vitest';
import { BILLING_VECTORS } from '../../packages/shared/src/billing-vectors';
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

const GSTIN = '27ABCDE1234F1Z5';

interface InvoiceRow {
  number: string;
  fy: string;
  invoice_date: string;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_gstin: string | null;
  biz_name: string;
  biz_address: string | null;
  biz_gstin: string | null;
  biz_footer: string | null;
  charge_gst: boolean;
  subtotal: string;
  cgst: string;
  sgst: string;
  round_off: string;
  grand_total: string;
  paid_amount: string;
  balance_due: string;
  status: string;
  cancel_reason: string | null;
}

describe('invoices, payments and numbering', () => {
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
    ({ owner, biz } = await ownerWithBusiness(db, 'invcowner'));
    manager = (await addManager(db, biz, 'invcmgr')).user;
    worker = await joinedWorker(db, owner, biz, 'invcworker');
    other = await ownerWithBusiness(db, 'invcother');
  });

  const one = async <T = unknown>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, async (tx) => {
      const r = await rows<Record<string, T>>(tx, sql, params);
      return r[0] ? Object.values(r[0])[0] : undefined;
    });
  const create = (user: string, b: string, input: InvoiceInput = {}) =>
    asUser(db, user, (tx) => createInvoice(tx, b, input));
  const inv = async (id: string) =>
    (
      await rows<InvoiceRow>(
        db,
        `select number, fy, invoice_date::text, customer_id, customer_name, customer_phone, customer_gstin,
                biz_name, biz_address, biz_gstin, biz_footer, charge_gst, subtotal::text, cgst::text, sgst::text,
                round_off::text, grand_total::text, paid_amount::text, balance_due::text, status, cancel_reason
         from public.invoices where id = $1`,
        [id],
      )
    )[0]!;
  const settings = (
    b: string,
    user: string,
    s: {
      gstin?: string | null;
      chargeGst?: boolean;
      name?: string;
      address?: string | null;
      footer?: string | null;
    } = {},
  ) =>
    one(user, 'select public.save_billing_settings($1, $2, $3, $4, $5, null, null, $6)', [
      b,
      s.name ?? 'Invoice Shop',
      s.address ?? null,
      s.gstin === undefined ? GSTIN : s.gstin,
      s.chargeGst ?? false,
      s.footer ?? null,
    ]);
  const freshBiz = async (label: string) => {
    const o = await ownerWithBusiness(db, uniq(label).replace(' ', ''));
    return o;
  };
  const stockOf = async (item: string) =>
    (
      await rows<{ q: string }>(db, 'select stock_qty::text q from public.items where id = $1', [
        item,
      ])
    )[0]!.q;
  const addPayment = (
    user: string,
    id: string,
    amount: number,
    paidOn: string | null = null,
    method = 'cash',
  ) =>
    one<string>(user, 'select public.add_payment($1, $2, $3, $4, null)', [
      id,
      amount,
      method,
      paidOn,
    ]);
  const paymentsOf = (id: string) =>
    rows<{ id: string; amount: string; voided_at: string | null; void_reason: string | null }>(
      db,
      'select id, amount::text, voided_at, void_reason from public.payments where invoice_id = $1 order by created_at',
      [id],
    );

  it.each(BILLING_VECTORS)('totals match the shared vector: $name', async (v) => {
    const o = await freshBiz('vec');
    await settings(o.biz, o.owner, { chargeGst: v.options.chargeGst });
    const id = await create(o.owner, o.biz, {
      pricesIncludeGst: v.options.pricesIncludeGst,
      lines: v.lines.map((l) => ({
        description: 'Line',
        qty: l.qty,
        rate: l.rate,
        discount: l.discount,
        gst_rate: l.gstRate,
      })),
    });
    const r = await inv(id);
    expect({
      subtotal: Number(r.subtotal),
      cgst: Number(r.cgst),
      sgst: Number(r.sgst),
      roundOff: Number(r.round_off),
      grandTotal: Number(r.grand_total),
    }).toEqual(v.expected);
  });

  it('numbers run INV/<FY>/0001, 0002… per business and restart in a new FY', async () => {
    const o = await freshBiz('num');
    const a = await create(o.owner, o.biz, { date: '2026-03-30' });
    const b = await create(o.owner, o.biz, { date: '2026-03-31' });
    const c = await create(o.owner, o.biz, { date: '2026-04-01' });
    expect((await inv(a)).number).toBe('INV/2025-26/0001');
    expect((await inv(b)).number).toBe('INV/2025-26/0002');
    expect((await inv(c)).number).toBe('INV/2026-27/0001');
    expect((await inv(c)).fy).toBe('2026-27');
    const o2 = await freshBiz('num2');
    expect((await inv(await create(o2.owner, o2.biz, { date: '2026-04-01' }))).number).toBe(
      'INV/2026-27/0001',
    );
  });

  it('number 10000 is not truncated', async () => {
    const o = await freshBiz('big');
    await one(o.owner, 'select public.set_next_invoice_number($1, 10000)', [o.biz]);
    const fy = (
      await rows<{ fy: string }>(db, 'select public.fy_label(public.local_today($1)) fy', [o.biz])
    )[0]!.fy;
    const id = await create(o.owner, o.biz);
    expect((await inv(id)).number).toBe(`INV/${fy}/10000`);
    expect((await inv(await create(o.owner, o.biz))).number).toBe(`INV/${fy}/10001`);
  });

  it('a failed save consumes no number', async () => {
    const o = await freshBiz('fail');
    await create(o.owner, o.biz, { date: '2026-05-01' });
    await expect(
      create(o.owner, o.biz, {
        date: '2026-05-01',
        lines: [
          { description: 'ok', qty: 1, rate: 10, discount: 0, gst_rate: 0 },
          { description: 'bad', qty: 1, rate: 10, discount: 0, gst_rate: 12 },
        ],
      }),
    ).rejects.toThrow(/INVALID_GST_RATE/);
    expect((await inv(await create(o.owner, o.biz, { date: '2026-05-01' }))).number).toBe(
      'INV/2026-27/0002',
    );
  });

  it('set_next_invoice_number only before the first invoice of the FY, owner only', async () => {
    const o = await freshBiz('next');
    const mgr = (await addManager(db, o.biz, uniq('nextmgr').replace(' ', ''))).user;
    await expect(
      one(mgr, 'select public.set_next_invoice_number($1, 50)', [o.biz]),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(
      one(o.owner, 'select public.set_next_invoice_number($1, 0)', [o.biz]),
    ).rejects.toThrow(/INVALID_NUMBER/);
    await one(o.owner, 'select public.set_next_invoice_number($1, 50)', [o.biz]);
    await one(o.owner, 'select public.set_next_invoice_number($1, 51)', [o.biz]);
    const fy = (
      await rows<{ fy: string }>(db, 'select public.fy_label(public.local_today($1)) fy', [o.biz])
    )[0]!.fy;
    expect((await inv(await create(o.owner, o.biz))).number).toBe(`INV/${fy}/0051`);
    await expect(
      one(o.owner, 'select public.set_next_invoice_number($1, 60)', [o.biz]),
    ).rejects.toThrow(/INVOICES_EXIST/);
  });

  it('date: not in the future, not before the latest invoice (cancelled included)', async () => {
    const o = await freshBiz('date');
    await expect(create(o.owner, o.biz, { date: '2999-01-01' })).rejects.toThrow(/DATE_IN_FUTURE/);
    const a = await create(o.owner, o.biz, { date: '2026-06-10' });
    await one(o.owner, 'select public.cancel_invoice($1, $2)', [a, 'Wrong']);
    await expect(create(o.owner, o.biz, { date: '2026-06-09' })).rejects.toThrow(
      /DATE_BEFORE_LAST_INVOICE/,
    );
    expect(await create(o.owner, o.biz, { date: '2026-06-10' })).toBeTruthy();
  });

  it('item lines take stock out with an invoice movement; text lines do not', async () => {
    const item = await asUser(db, owner, (tx) =>
      createItem(tx, biz, { name: uniq('Oil'), openingQty: 1 }),
    );
    const id = await create(owner, biz, {
      lines: [
        { item_id: item, qty: 3, rate: 50, discount: 0, gst_rate: 0 },
        { description: 'Labour', qty: 1, rate: 100, discount: 0, gst_rate: 0 },
      ],
    });
    expect(await stockOf(item)).toBe('-2.000');
    const m = await rows<{ kind: string; qty: string; invoice_id: string; note: string }>(
      db,
      "select kind::text, qty::text, invoice_id, note from public.stock_movements where item_id = $1 and kind = 'invoice'",
      [item],
    );
    expect(m).toEqual([
      { kind: 'invoice', qty: '-3.000', invoice_id: id, note: (await inv(id)).number },
    ]);
    const lines = await rows<{ movement_id: string | null }>(
      db,
      'select movement_id from public.invoice_lines where invoice_id = $1 order by position',
      [id],
    );
    expect(lines[0]!.movement_id).toBeTruthy();
    expect(lines[1]!.movement_id).toBeNull();
  });

  it('item lines snapshot description, unit and hsn; later item edits do not change the invoice', async () => {
    const name = uniq('Coolant');
    const item = (await one<string>(
      owner,
      "select public.save_item($1, null, $2, null, 'l', null, null, 300, 0, null, 0, '3820')",
      [biz, name],
    ))!;
    const id = await create(owner, biz, {
      lines: [{ item_id: item, qty: 1, rate: 300, discount: 0, gst_rate: 0 }],
    });
    await one(
      owner,
      "select public.save_item($1, $2, 'Renamed', null, 'l', null, null, 300, 0, null, 0, '9999')",
      [biz, item],
    );
    const [l] = await rows<{ description: string; unit: string; hsn: string }>(
      db,
      'select description, unit::text, hsn from public.invoice_lines where invoice_id = $1',
      [id],
    );
    expect(l).toEqual({ description: name, unit: 'l', hsn: '3820' });
  });

  it('customer and business details are snapshotted; later edits leave old invoices unchanged', async () => {
    const o = await freshBiz('snap');
    await settings(o.biz, o.owner, {
      chargeGst: true,
      name: 'Old Name',
      address: 'Old Road',
      footer: 'Thanks',
    });
    const cust = await asUser(db, o.owner, (tx) =>
      createCustomer(tx, o.biz, { name: 'Asha', phone: '9811100000' }),
    );
    const id = await create(o.owner, o.biz, {
      customerId: cust,
      paymentMode: 'none',
      pricesIncludeGst: false,
      lines: [{ description: 'Service', qty: 1, rate: 100, discount: 0, gst_rate: 18 }],
    });
    await settings(o.biz, o.owner, {
      gstin: null,
      chargeGst: false,
      name: 'New Name',
      address: 'New Road',
    });
    await one(o.owner, 'select public.save_customer($1, $2, $3, null, null, null, null)', [
      o.biz,
      cust,
      'Asha New',
    ]);
    expect(await inv(id)).toMatchObject({
      customer_name: 'Asha',
      customer_phone: '9811100000',
      biz_name: 'Old Name',
      biz_address: 'Old Road',
      biz_gstin: GSTIN,
      biz_footer: 'Thanks',
      charge_gst: true,
      cgst: '9.00',
    });
  });

  it('walk-in must be paid in full; part and none need a customer', async () => {
    await expect(create(owner, biz, { paymentMode: 'none' })).rejects.toThrow(/WALK_IN_MUST_PAY/);
    await expect(create(owner, biz, { paymentMode: 'part', paymentAmount: 10 })).rejects.toThrow(
      /WALK_IN_MUST_PAY/,
    );
    await expect(create(owner, biz, { paymentMode: 'later' as 'none' })).rejects.toThrow(
      /INVALID_PAYMENT_MODE/,
    );
  });

  it('payment at save: full = grand total; part stores the amount; balance_due follows', async () => {
    const cust = await asUser(db, owner, (tx) => createCustomer(tx, biz, { name: uniq('Pay') }));
    const full = await create(owner, biz, { customerId: cust });
    expect(await inv(full)).toMatchObject({ paid_amount: '100.00', balance_due: '0.00' });
    const part = await create(owner, biz, {
      customerId: cust,
      paymentMode: 'part',
      paymentAmount: 40,
    });
    expect(await inv(part)).toMatchObject({ paid_amount: '40.00', balance_due: '60.00' });
    const none = await create(owner, biz, { customerId: cust, paymentMode: 'none' });
    expect(await inv(none)).toMatchObject({ paid_amount: '0.00', balance_due: '100.00' });
    expect(await paymentsOf(none)).toHaveLength(0);
    await expect(
      create(owner, biz, { customerId: cust, paymentMode: 'part', paymentAmount: 100.01 }),
    ).rejects.toThrow(/PAYMENT_TOO_LARGE/);
  });

  it('add_payment up to the balance; more is PAYMENT_TOO_LARGE; before the invoice date is PAYMENT_BEFORE_INVOICE', async () => {
    const o = await freshBiz('addpay');
    const cust = await asUser(db, o.owner, (tx) => createCustomer(tx, o.biz));
    const id = await create(o.owner, o.biz, {
      customerId: cust,
      paymentMode: 'none',
      date: '2026-07-10',
    });
    await expect(addPayment(o.owner, id, 30, '2026-07-09')).rejects.toThrow(
      /PAYMENT_BEFORE_INVOICE/,
    );
    await expect(addPayment(o.owner, id, 30, '2999-01-01')).rejects.toThrow(/DATE_IN_FUTURE/);
    await expect(addPayment(o.owner, id, 0)).rejects.toThrow(/INVALID_AMOUNT/);
    await expect(addPayment(o.owner, id, 10, null, 'card')).rejects.toThrow(/INVALID_PAYMENT_MODE/);
    await addPayment(o.owner, id, 30, '2026-07-10', 'upi');
    await expect(addPayment(o.owner, id, 70.01)).rejects.toThrow(/PAYMENT_TOO_LARGE/);
    await addPayment(o.owner, id, 70);
    expect(await inv(id)).toMatchObject({ paid_amount: '100.00', balance_due: '0.00' });
    await expect(addPayment(o.owner, id, 1)).rejects.toThrow(/PAYMENT_TOO_LARGE/);
  });

  it('void_payment needs a reason, restores the balance once; walk-in payments cannot be voided', async () => {
    const cust = await asUser(db, owner, (tx) => createCustomer(tx, biz, { name: uniq('Void') }));
    const id = await create(owner, biz, {
      customerId: cust,
      paymentMode: 'part',
      paymentAmount: 25,
    });
    const [p] = await paymentsOf(id);
    await expect(one(owner, 'select public.void_payment($1, null)', [p!.id])).rejects.toThrow(
      /NOTE_REQUIRED/,
    );
    await one(manager, 'select public.void_payment($1, $2)', [p!.id, 'Entered twice']);
    expect(await inv(id)).toMatchObject({ paid_amount: '0.00', balance_due: '100.00' });
    await expect(
      one(owner, 'select public.void_payment($1, $2)', [p!.id, 'Again']),
    ).rejects.toThrow(/ALREADY_VOIDED/);
    const walk = await create(owner, biz);
    const [wp] = await paymentsOf(walk);
    await expect(one(owner, 'select public.void_payment($1, $2)', [wp!.id, 'x'])).rejects.toThrow(
      /WALK_IN_NO_UNDO/,
    );
  });

  it('cancel needs a reason; refused while payments are active; reverses each item line once', async () => {
    const cust = await asUser(db, owner, (tx) => createCustomer(tx, biz, { name: uniq('Cancel') }));
    const item = await asUser(db, owner, (tx) =>
      createItem(tx, biz, { name: uniq('Pad'), openingQty: 10 }),
    );
    const id = await create(owner, biz, {
      customerId: cust,
      paymentMode: 'part',
      paymentAmount: 10,
      lines: [{ item_id: item, qty: 4, rate: 25, discount: 0, gst_rate: 0 }],
    });
    expect(await stockOf(item)).toBe('6.000');
    await expect(one(owner, 'select public.cancel_invoice($1, $2)', [id, 'Wrong'])).rejects.toThrow(
      /INVOICE_HAS_PAYMENTS/,
    );
    const [p] = await paymentsOf(id);
    await one(owner, 'select public.void_payment($1, $2)', [p!.id, 'Refunded']);
    await expect(one(owner, 'select public.cancel_invoice($1, $2)', [id, ' '])).rejects.toThrow(
      /NOTE_REQUIRED/,
    );
    await one(owner, 'select public.cancel_invoice($1, $2)', [id, 'Wrong customer']);
    expect(await stockOf(item)).toBe('10.000');
    expect(await inv(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'Wrong customer',
      balance_due: '0.00',
    });
    await expect(one(owner, 'select public.cancel_invoice($1, $2)', [id, 'Again'])).rejects.toThrow(
      /ALREADY_CANCELLED/,
    );
    await expect(addPayment(owner, id, 1)).rejects.toThrow(/INVOICE_CANCELLED/);
  });

  it('cancelling a walk-in voids its payments with the cancel reason', async () => {
    const id = await create(owner, biz);
    await one(owner, 'select public.cancel_invoice($1, $2)', [id, 'Customer left']);
    const ps = await paymentsOf(id);
    expect(ps).toHaveLength(1);
    expect(ps[0]!.voided_at).toBeTruthy();
    expect(ps[0]!.void_reason).toBe('Customer left');
    expect(await inv(id)).toMatchObject({
      paid_amount: '0.00',
      balance_due: '0.00',
      status: 'cancelled',
    });
  });

  it('cancel reverses lines of archived items too; undo_movement on an invoice movement is CANNOT_UNDO', async () => {
    const item = await asUser(db, owner, (tx) =>
      createItem(tx, biz, { name: uniq('Arch'), openingQty: 5 }),
    );
    const id = await create(owner, biz, {
      lines: [{ item_id: item, qty: 2, rate: 50, discount: 0, gst_rate: 0 }],
    });
    const [mv] = await rows<{ id: string }>(
      db,
      "select id from public.stock_movements where invoice_id = $1 and kind = 'invoice'",
      [id],
    );
    await expect(one(owner, 'select public.undo_movement($1, $2)', [mv!.id, 'x'])).rejects.toThrow(
      /CANNOT_UNDO/,
    );
    await one(owner, 'select public.set_item_active($1, false)', [item]);
    await one(owner, 'select public.cancel_invoice($1, $2)', [id, 'Returned']);
    expect(await stockOf(item)).toBe('5.000');
  });

  it('archived items and archived customers cannot be billed', async () => {
    const item = await asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Old') }));
    await one(owner, 'select public.set_item_active($1, false)', [item]);
    await expect(
      create(owner, biz, { lines: [{ item_id: item, qty: 1, rate: 1, discount: 0, gst_rate: 0 }] }),
    ).rejects.toThrow(/ITEM_ARCHIVED/);
    const cust = await asUser(db, owner, (tx) => createCustomer(tx, biz, { name: uniq('Gone') }));
    await one(owner, 'select public.set_customer_active($1, false)', [cust]);
    await expect(create(owner, biz, { customerId: cust })).rejects.toThrow(/CUSTOMER_ARCHIVED/);
  });

  it('GST off: line gst_rate is stored as 0 whatever was sent', async () => {
    const o = await freshBiz('gstoff');
    const id = await create(o.owner, o.biz, {
      lines: [{ description: 'x', qty: 1, rate: 100, discount: 0, gst_rate: 18 }],
    });
    const [l] = await rows<{ gst_rate: string; cgst: string }>(
      db,
      'select gst_rate::text, cgst::text from public.invoice_lines where invoice_id = $1',
      [id],
    );
    expect(l).toEqual({ gst_rate: '0.00', cgst: '0.00' });
  });

  it('bad lines are refused', async () => {
    const line = { description: 'x', qty: 1, rate: 100, discount: 0, gst_rate: 0 };
    await expect(create(owner, biz, { lines: [{ ...line, discount: 100.01 }] })).rejects.toThrow(
      /INVALID_DISCOUNT/,
    );
    await expect(create(owner, biz, { lines: [{ ...line, discount: -1 }] })).rejects.toThrow(
      /INVALID_DISCOUNT/,
    );
    await expect(create(owner, biz, { lines: [] })).rejects.toThrow(/NO_LINES/);
    await expect(create(owner, biz, { lines: Array(101).fill(line) })).rejects.toThrow(/NO_LINES/);
    await expect(create(owner, biz, { lines: [{ ...line, description: ' ' }] })).rejects.toThrow(
      /INVALID_LINE/,
    );
    await expect(create(owner, biz, { lines: [{ ...line, unit: 'crate' }] })).rejects.toThrow(
      /INVALID_LINE/,
    );
    await expect(create(owner, biz, { lines: [{ ...line, qty: 0 }] })).rejects.toThrow(
      /INVALID_QTY/,
    );
    await expect(create(owner, biz, { lines: [{ ...line, rate: 1.005 }] })).rejects.toThrow(
      /INVALID_AMOUNT/,
    );
    await expect(create(owner, biz, { lines: [{ ...line, hsn: '12' }] })).rejects.toThrow(
      /HSN_INVALID/,
    );
    await expect(
      create(owner, biz, { lines: Array(11).fill({ ...line, qty: 1, rate: 1000000 }) }),
    ).rejects.toThrow(/INVOICE_TOO_LARGE/);
  });

  it("customer_dues shows each customer's total balance and 0 for none", async () => {
    const a = await asUser(db, owner, (tx) => createCustomer(tx, biz, { name: uniq('Due') }));
    const b = await asUser(db, owner, (tx) => createCustomer(tx, biz, { name: uniq('NoDue') }));
    await create(owner, biz, { customerId: a, paymentMode: 'none' });
    await create(owner, biz, { customerId: a, paymentMode: 'part', paymentAmount: 30 });
    const cancelled = await create(owner, biz, { customerId: a, paymentMode: 'none' });
    await one(owner, 'select public.cancel_invoice($1, $2)', [cancelled, 'x']);
    const dues = await asUser(db, manager, (tx) =>
      rows<{ id: string; due: string }>(
        tx,
        'select id, due::text from public.customer_dues where id in ($1, $2)',
        [a, b],
      ),
    );
    expect(Object.fromEntries(dues.map((d) => [d.id, d.due]))).toEqual({
      [a]: '170.00',
      [b]: '0.00',
    });
  });

  it('ids from another business are refused and consume no number', async () => {
    const o = await freshBiz('xb');
    const theirCust = await asUser(db, other.owner, (tx) =>
      createCustomer(tx, other.biz, { name: uniq('Theirs') }),
    );
    const theirItem = await asUser(db, other.owner, (tx) =>
      createItem(tx, other.biz, { name: uniq('Theirs') }),
    );
    await expect(create(o.owner, o.biz, { customerId: theirCust })).rejects.toThrow(/NOT_ALLOWED/);
    await expect(
      create(o.owner, o.biz, {
        lines: [{ item_id: theirItem, qty: 1, rate: 1, discount: 0, gst_rate: 0 }],
      }),
    ).rejects.toThrow(/NOT_ALLOWED/);
    const theirInv = await create(other.owner, other.biz, {});
    const [tp] = await paymentsOf(theirInv);
    await expect(addPayment(o.owner, theirInv, 1)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(one(o.owner, 'select public.void_payment($1, $2)', [tp!.id, 'x'])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    await expect(
      one(o.owner, 'select public.cancel_invoice($1, $2)', [theirInv, 'x']),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(create(o.owner, other.biz, {})).rejects.toThrow(/NOT_ALLOWED/);
    expect((await inv(await create(o.owner, o.biz, { date: '2026-05-05' }))).number).toBe(
      'INV/2026-27/0001',
    );
  });

  it('a worker sees no invoices, lines, payments or dues and cannot call the RPCs', async () => {
    const id = await create(owner, biz);
    for (const t of ['invoices', 'invoice_lines', 'payments', 'customer_dues']) {
      const seen = await asUser(db, worker.user, (tx) =>
        rows(tx, `select 1 from public.${t} where business_id = $1`, [biz]),
      );
      expect(seen).toHaveLength(0);
    }
    await expect(create(worker.user, biz)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(addPayment(worker.user, id, 1)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(
      one(worker.user, 'select public.cancel_invoice($1, $2)', [id, 'x']),
    ).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('invoices, lines, payments and counters cannot be written directly', async () => {
    const id = await create(owner, biz);
    for (const sql of [
      'update public.invoices set grand_total = 1 where id = $1',
      'update public.invoice_lines set rate = 1 where invoice_id = $1',
      'update public.payments set amount = 1 where invoice_id = $1',
      'delete from public.invoices where id = $1',
    ]) {
      await expect(asUser(db, owner, (tx) => tx.query(sql, [id]))).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(
      asUser(db, owner, (tx) =>
        tx.query('update public.invoice_counters set next_no = 1 where business_id = $1', [biz]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('with the invoices module off, invoice RPCs say MODULE_DISABLED', async () => {
    const o = await freshBiz('nomod');
    await db.query(
      "update public.business_modules set enabled = false where business_id = $1 and module_key = 'invoices'",
      [o.biz],
    );
    await expect(create(o.owner, o.biz)).rejects.toThrow(/MODULE_DISABLED/);
  });

  it('writes are audited', async () => {
    const o = await freshBiz('audit');
    await one(o.owner, 'select public.set_next_invoice_number($1, 5)', [o.biz]);
    const cust = await asUser(db, o.owner, (tx) => createCustomer(tx, o.biz));
    const id = await create(o.owner, o.biz, { customerId: cust, paymentMode: 'none' });
    const pay = (await addPayment(o.owner, id, 10))!;
    await one(o.owner, 'select public.void_payment($1, $2)', [pay, 'x']);
    await one(o.owner, 'select public.cancel_invoice($1, $2)', [id, 'x']);
    const actions = (
      await rows<{ action: string }>(
        db,
        'select action from public.audit_log where business_id = $1',
        [o.biz],
      )
    ).map((r) => r.action);
    for (const a of [
      'billing.next_number_set',
      'invoice.created',
      'payment.added',
      'payment.voided',
      'invoice.cancelled',
    ]) {
      expect(actions).toContain(a);
    }
  });
});
