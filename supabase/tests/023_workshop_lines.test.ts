import { beforeAll, describe, expect, it } from 'vitest';
import { BILLING_VECTORS } from '../../packages/shared/src/billing-vectors';
import {
  addJobLine,
  addManager,
  createCustomer,
  createItem,
  createJob,
  createVehicle,
  joinedWorker,
  ownerWithBusiness,
  type JobLineInput,
} from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('job lines, approvals and delivery', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let manager: string;
  let mech: { user: string; staffId: string };
  let customer: string;
  let other: { owner: string; biz: string };
  let n = 0;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'wlowner', 'workshop'));
    manager = (await addManager(db, biz, 'wlmgr')).user;
    mech = await joinedWorker(db, owner, biz, 'wlmech');
    customer = await asUser(db, owner, (tx) =>
      createCustomer(tx, biz, { name: 'Asha', phone: '9876543210' }),
    );
    other = await ownerWithBusiness(db, 'wlother', 'workshop');
  });

  const as = <T>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, (tx) => rows<T>(tx, sql, params));
  const newJob = async (input = {}) => {
    const v = await asUser(db, owner, (tx) =>
      createVehicle(tx, biz, customer, { regNo: `MH12CC${1000 + ++n}` }),
    );
    return asUser(db, owner, (tx) => createJob(tx, biz, v, input));
  };
  const line = (job: string, input: JobLineInput = {}, user = owner) =>
    asUser(db, user, (tx) => addJobLine(tx, job, input));
  const approve = (job: string, user = owner, method = 'phone', by = 'Asha') =>
    as<{ id: string }>(user, 'select public.approve_job_estimate($1, $2, $3, null) as id', [
      job,
      method,
      by,
    ]).then((r) => r[0]!.id);
  const deliver = (
    job: string,
    user = owner,
    o: {
      mode?: string;
      amount?: number | null;
      method?: string;
      returned?: boolean;
      nextOn?: string | null;
      nextKm?: number | null;
    } = {},
  ) =>
    as<{ id: string }>(
      user,
      'select public.deliver_job_card($1, $2, $3, $4, $5, $6::date, $7) as id',
      [
        job,
        o.mode ?? 'full',
        o.amount ?? null,
        o.method ?? 'cash',
        o.returned ?? false,
        o.nextOn ?? null,
        o.nextKm ?? null,
      ],
    ).then((r) => r[0]!.id);
  const estimate = async (job: string) =>
    (
      await rows<{ e: Record<string, string> }>(db, 'select public.job_estimate($1) as e', [job])
    )[0]!.e;
  const counter = async () =>
    (
      await rows<{ next_no: number }>(
        db,
        'select coalesce(sum(next_no), 0)::int as next_no from public.invoice_counters where business_id = $1',
        [biz],
      )
    )[0]!.next_no;
  const stock = async (item: string) =>
    Number(
      (
        await rows<{ q: string }>(
          db,
          'select stock_qty::text as q from public.items where id = $1',
          [item],
        )
      )[0]!.q,
    );

  describe('lines', () => {
    it('validates lines like invoice lines', async () => {
      const j = await newJob();
      await expect(line(j, { description: '' })).rejects.toThrow(/INVALID_LINE/);
      await expect(line(j, { description: 'x'.repeat(121) })).rejects.toThrow(/TEXT_TOO_LONG/);
      await expect(line(j, { qty: 0 })).rejects.toThrow(/INVALID_QTY/);
      await expect(line(j, { gstRate: 12 })).rejects.toThrow(/INVALID_GST_RATE/);
      await expect(line(j, { discount: 600 })).rejects.toThrow(/INVALID_DISCOUNT/);
      await expect(line(j, { hsn: '12' })).rejects.toThrow(/HSN_INVALID/);
      await expect(line(j, { kind: 'wash' as 'part' })).rejects.toThrow(/INVALID_LINE/);
    });

    it('takes a part line from an item, and refuses items of other businesses or on labour lines', async () => {
      const j = await newJob();
      const item = await asUser(db, owner, (tx) =>
        createItem(tx, biz, { name: 'Oil filter', unit: 'pcs', salePrice: 250 }),
      );
      const id = await line(j, { kind: 'part', itemId: item, description: null, rate: 250 });
      const [l] = await rows<Record<string, unknown>>(
        db,
        'select description, unit::text, item_id from public.job_card_lines where id = $1',
        [id],
      );
      expect(l).toEqual({ description: 'Oil filter', unit: 'pcs', item_id: item });
      await expect(line(j, { kind: 'labour', itemId: item })).rejects.toThrow(/INVALID_LINE/);
      const foreign = await asUser(db, other.owner, (tx) =>
        createItem(tx, other.biz, { name: 'Foreign' }),
      );
      await expect(line(j, { kind: 'part', itemId: foreign })).rejects.toThrow(/NOT_ALLOWED/);
    });

    it('edits and removes a line before approval; workers and other owners cannot', async () => {
      const j = await newJob();
      const id = await line(j);
      await as(
        owner,
        "select public.save_job_line($1, $2, 'labour', null, 'Brake work', null, null, 2, 300, 0, 0)",
        [j, id],
      );
      const [l] = await rows<Record<string, string>>(
        db,
        'select description, qty::text, rate::text from public.job_card_lines where id = $1',
        [id],
      );
      expect(l).toEqual({ description: 'Brake work', qty: '2.000', rate: '300.00' });
      await expect(line(j, {}, mech.user)).rejects.toThrow(/NOT_ALLOWED/);
      await expect(line(j, {}, other.owner)).rejects.toThrow(/NOT_ALLOWED/);
      await as(manager, 'select public.remove_job_line($1)', [id]);
      expect(await rows(db, 'select id from public.job_card_lines where id = $1', [id])).toEqual(
        [],
      );
    });
  });

  describe('approvals', () => {
    it('approves every pending line, records who/how/total, and refuses when nothing is pending', async () => {
      const j = await newJob();
      await line(j, { rate: 500 });
      await line(j, { rate: 250 });
      const a = await approve(j, manager, 'whatsapp', 'Asha sister');
      const [r] = await rows<Record<string, unknown>>(
        db,
        'select method, approved_by, total::text, recorded_by from public.job_card_approvals where id = $1',
        [a],
      );
      expect(r).toEqual({
        method: 'whatsapp',
        approved_by: 'Asha sister',
        total: '750.00',
        recorded_by: manager,
      });
      expect(
        await rows(
          db,
          'select id from public.job_card_lines where job_card_id = $1 and approval_id is null',
          [j],
        ),
      ).toEqual([]);
      await expect(approve(j)).rejects.toThrow(/NOTHING_TO_APPROVE/);
      await expect(
        as(owner, "select public.approve_job_estimate($1, 'sms', 'Asha', null)", [j]),
      ).rejects.toThrow(/INVALID_APPROVAL_METHOD/);
    });

    it('locks approved lines against edits but allows removing them, audited', async () => {
      const j = await newJob();
      const id = await line(j);
      await approve(j);
      await expect(
        as(
          owner,
          "select public.save_job_line($1, $2, 'labour', null, 'Labour', null, null, 1, 900, 0, 0)",
          [j, id],
        ),
      ).rejects.toThrow(/LINE_APPROVED/);
      await as(owner, 'select public.remove_job_line($1)', [id]);
      const actions = (
        await rows<{ action: string }>(
          db,
          'select action from public.audit_log where entity_id = $1 order by created_at',
          [id],
        )
      ).map((r) => r.action);
      expect(actions).toEqual(['job.line_saved', 'job.line_removed']);
    });

    it('leaves a line added after approval waiting for OK, shown on the board', async () => {
      const j = await newJob();
      await line(j, { rate: 500 });
      await approve(j);
      await line(j, { rate: 200, description: 'Extra wash' });
      const e = await estimate(j);
      expect(Number(e.grand_total)).toBe(700);
      expect(Number(e.unapproved_total)).toBe(200);
      const [b] = await as<{ needs_ok: number; estimate_total: string }>(
        owner,
        'select needs_ok, estimate_total::text from public.job_board where id = $1',
        [j],
      );
      expect(b).toEqual({ needs_ok: 1, estimate_total: '700.00' });
    });
  });

  describe('estimate math', () => {
    it.each(BILLING_VECTORS)(
      'matches the shared vector: $name',
      async ({ options, lines, expected }) => {
        await db.query(
          "update public.businesses set gstin = '27ABCDE1234F1Z5', charge_gst = $2 where id = $1",
          [biz, options.chargeGst],
        );
        const j = await newJob({ pricesIncludeGst: options.pricesIncludeGst });
        for (const l of lines)
          await line(j, { qty: l.qty, rate: l.rate, discount: l.discount, gstRate: l.gstRate });
        const e = await estimate(j);
        expect({
          subtotal: Number(e.subtotal),
          cgst: Number(e.cgst),
          sgst: Number(e.sgst),
          roundOff: Number(e.round_off),
          grandTotal: Number(e.grand_total),
        }).toEqual(expected);
        await db.query('update public.businesses set charge_gst = false where id = $1', [biz]);
      },
    );
  });

  describe('delivery', () => {
    it('refuses unapproved lines, no lines, and uses no invoice number', async () => {
      const empty = await newJob();
      await expect(deliver(empty)).rejects.toThrow(/NO_LINES/);
      const j = await newJob();
      await line(j);
      await approve(j);
      await line(j, { description: 'Not approved' });
      const before = await counter();
      await expect(deliver(j)).rejects.toThrow(/UNAPPROVED_LINES/);
      expect(await counter()).toBe(before);
      expect(
        (
          await rows<{ status: string }>(db, 'select status from public.job_cards where id = $1', [
            j,
          ])
        )[0]!.status,
      ).toBe('open');
    });

    it('turns the job into an invoice: stock out for item parts, text lines for the rest, totals equal', async () => {
      const item = await asUser(db, owner, (tx) =>
        createItem(tx, biz, { name: 'Brake pad set', unit: 'set', salePrice: 1200, openingQty: 5 }),
      );
      const j = await newJob({ mechanicIds: [mech.staffId] });
      await line(j, { kind: 'part', itemId: item, description: null, qty: 2, rate: 1200 });
      await line(j, { kind: 'part', description: 'Bought-out sensor', rate: 800 });
      await line(j, { kind: 'labour', description: 'Brake service', rate: 600, discount: 100 });
      await approve(j);
      const e = await estimate(j);
      const inv = await deliver(j, manager, {
        mode: 'part',
        amount: 1000,
        method: 'upi',
        returned: true,
        nextOn: '2027-06-25',
        nextKm: 55000,
      });
      const [i] = await rows<Record<string, string>>(
        db,
        'select customer_id, grand_total::text, paid_amount::text, note from public.invoices where id = $1',
        [inv],
      );
      expect(i).toMatchObject({
        customer_id: customer,
        grand_total: Number(e.grand_total).toFixed(2),
        paid_amount: '1000.00',
      });
      expect(i!.note).toMatch(/^JC-\d{4} · MH12CC\d{4}$/);
      const il = await rows<Record<string, unknown>>(
        db,
        'select item_id, description, qty::text, movement_id is not null as moved from public.invoice_lines where invoice_id = $1 order by position',
        [inv],
      );
      expect(il).toEqual([
        { item_id: item, description: 'Brake pad set', qty: '2.000', moved: true },
        { item_id: null, description: 'Bought-out sensor', qty: '1.000', moved: false },
        { item_id: null, description: 'Brake service', qty: '1.000', moved: false },
      ]);
      expect(await stock(item)).toBe(3);
      const [jr] = await rows<Record<string, unknown>>(
        db,
        'select status, invoice_id, parts_returned, delivered_at is not null as d, vehicle_id from public.job_cards where id = $1',
        [j],
      );
      expect(jr).toMatchObject({
        status: 'delivered',
        invoice_id: inv,
        parts_returned: true,
        d: true,
      });
      const [v] = await rows<Record<string, unknown>>(
        db,
        'select next_service_on::text, next_service_km from public.vehicles where id = $1',
        [jr!.vehicle_id],
      );
      expect(v).toEqual({ next_service_on: '2027-06-25', next_service_km: 55000 });
      expect(
        (
          await rows<{ action: string }>(
            db,
            "select action from public.audit_log where entity_id = $1 and action = 'job.delivered'",
            [j],
          )
        ).length,
      ).toBe(1);
    });

    it('delivers once only, and nothing changes afterwards', async () => {
      const j = await newJob();
      const l = await line(j);
      await approve(j);
      await deliver(j);
      const before = await counter();
      await expect(deliver(j)).rejects.toThrow(/JOB_CLOSED/);
      expect(await counter()).toBe(before);
      await expect(line(j)).rejects.toThrow(/JOB_CLOSED/);
      await expect(as(owner, 'select public.remove_job_line($1)', [l])).rejects.toThrow(
        /JOB_CLOSED/,
      );
      await expect(approve(j)).rejects.toThrow(/JOB_CLOSED/);
    });

    it('refuses workers, other businesses, and a business without invoices (nothing written)', async () => {
      const j = await newJob({ mechanicIds: [mech.staffId] });
      await line(j);
      await approve(j);
      await expect(deliver(j, mech.user)).rejects.toThrow(/NOT_ALLOWED/);
      await expect(deliver(j, other.owner)).rejects.toThrow(/NOT_ALLOWED/);
      await db.query(
        "update public.business_modules set enabled = false where business_id = $1 and module_key = 'invoices'",
        [biz],
      );
      await expect(deliver(j)).rejects.toThrow(/MODULE_DISABLED/);
      await db.query(
        "update public.business_modules set enabled = true where business_id = $1 and module_key = 'invoices'",
        [biz],
      );
      expect(
        (
          await rows<{ status: string }>(db, 'select status from public.job_cards where id = $1', [
            j,
          ])
        )[0]!.status,
      ).toBe('open');
    });

    it('passes the payment mode through: none leaves the whole amount owed', async () => {
      const j = await newJob();
      await line(j, { rate: 400 });
      await approve(j);
      const inv = await deliver(j, owner, { mode: 'none' });
      const [i] = await rows<Record<string, string>>(
        db,
        'select paid_amount::text, balance_due::text from public.invoices where id = $1',
        [inv],
      );
      expect(i).toEqual({ paid_amount: '0.00', balance_due: '400.00' });
    });

    it('cannot be cancelled after delivery', async () => {
      const j = await newJob();
      await line(j);
      await approve(j);
      await deliver(j);
      await expect(as(owner, "select public.cancel_job_card($1, 'oops')", [j])).rejects.toThrow(
        /JOB_CLOSED/,
      );
    });
  });

  it('keeps lines and approvals away from workers', async () => {
    const j = await newJob({ mechanicIds: [mech.staffId] });
    await line(j);
    await approve(j);
    expect(
      await as(mech.user, 'select id from public.job_card_lines where job_card_id = $1', [j]),
    ).toEqual([]);
    expect(
      await as(mech.user, 'select id from public.job_card_approvals where job_card_id = $1', [j]),
    ).toEqual([]);
  });
});
