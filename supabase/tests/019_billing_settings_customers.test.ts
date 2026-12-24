import { beforeAll, describe, expect, it } from 'vitest';
import {
  addManager,
  createCustomer,
  createItem,
  joinedWorker,
  ownerWithBusiness,
} from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('billing settings, customers and item GST fields', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let manager: string;
  let worker: { user: string; staffId: string };
  let other: { owner: string; biz: string };
  let n = 0;
  const uniq = (s: string) => `${s} ${++n}`;
  let phoneSeq = 9000000000;
  const phone = () => String(++phoneSeq);

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'billowner'));
    manager = (await addManager(db, biz, 'billmgr')).user;
    worker = await joinedWorker(db, owner, biz, 'billworker');
    other = await ownerWithBusiness(db, 'billother');
  });

  const one = async <T = unknown>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, async (tx) => {
      const r = await rows<Record<string, T>>(tx, sql, params);
      return r[0] ? Object.values(r[0])[0] : undefined;
    });
  const saveSettings = (
    user: string,
    b: string,
    s: {
      name?: string;
      address?: string | null;
      gstin?: string | null;
      chargeGst?: boolean;
      upiId?: string | null;
      phone?: string | null;
      footer?: string | null;
    } = {},
  ) =>
    one(user, 'select public.save_billing_settings($1, $2, $3, $4, $5, $6, $7, $8)', [
      b,
      s.name ?? 'Bill Owner Shop',
      s.address ?? null,
      s.gstin ?? null,
      s.chargeGst ?? false,
      s.upiId ?? null,
      s.phone ?? null,
      s.footer ?? null,
    ]);
  const business = async (b: string) =>
    (
      await rows<{
        name: string;
        address: string | null;
        gstin: string | null;
        charge_gst: boolean;
        upi_id: string | null;
        invoice_phone: string | null;
        invoice_footer: string | null;
      }>(
        db,
        'select name, address, gstin, charge_gst, upi_id, invoice_phone, invoice_footer from public.businesses where id = $1',
        [b],
      )
    )[0]!;
  const saveCustomer = (
    user: string,
    c: {
      id?: string | null;
      biz?: string;
      name?: string;
      phone?: string | null;
      gstin?: string | null;
      address?: string | null;
      note?: string | null;
    },
  ) =>
    one<string>(user, 'select public.save_customer($1, $2, $3, $4, $5, $6, $7)', [
      c.biz ?? biz,
      c.id ?? null,
      c.name ?? uniq('Customer'),
      c.phone ?? null,
      c.gstin ?? null,
      c.address ?? null,
      c.note ?? null,
    ]);
  const customer = async (id: string) =>
    (
      await rows<{ name: string; phone: string | null; gstin: string | null; active: boolean }>(
        db,
        'select name, phone, gstin, active from public.customers where id = $1',
        [id],
      )
    )[0]!;

  it('the owner saves billing settings; values are trimmed and the GSTIN upper-cased', async () => {
    await saveSettings(owner, biz, {
      name: '  Ravi Motors ',
      address: ' 12 MG Road, Pune ',
      gstin: ' 27abcde1234f1z5 ',
      chargeGst: true,
      upiId: ' RaviMotors@OKAXIS ',
      phone: ' 98765 43210 ',
      footer: ' Thank you, visit again ',
    });
    expect(await business(biz)).toEqual({
      name: 'Ravi Motors',
      address: '12 MG Road, Pune',
      gstin: '27ABCDE1234F1Z5',
      charge_gst: true,
      upi_id: 'ravimotors@okaxis',
      invoice_phone: '98765 43210',
      invoice_footer: 'Thank you, visit again',
    });
    await saveSettings(owner, biz, { name: 'Ravi Motors', gstin: '', upiId: '' });
    const b = await business(biz);
    expect(b.gstin).toBeNull();
    expect(b.upi_id).toBeNull();
    expect(b.charge_gst).toBe(false);
  });

  it('a manager cannot save billing settings, and nobody updates gstin, upi_id, name or address directly', async () => {
    await expect(saveSettings(manager, biz)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(saveSettings(worker.user, biz)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(saveSettings(other.owner, biz)).rejects.toThrow(/NOT_ALLOWED/);
    for (const col of ['upi_id', 'gstin', 'name', 'address']) {
      await expect(
        asUser(db, owner, (tx) =>
          tx.query(`update public.businesses set ${col} = 'x@y' where id = $1`, [biz]),
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('Charge GST needs a GSTIN; bad GSTIN, UPI ID, name and long text are refused', async () => {
    await expect(saveSettings(owner, biz, { chargeGst: true })).rejects.toThrow(/GST_NEEDS_GSTIN/);
    await expect(saveSettings(owner, biz, { gstin: '27ABC' })).rejects.toThrow(/GSTIN_INVALID/);
    for (const upi of ['nope', 'a@b@c', 'x y@ok', 'a@' + 'b'.repeat(60)]) {
      await expect(saveSettings(owner, biz, { upiId: upi })).rejects.toThrow(/UPI_ID_INVALID/);
    }
    await expect(saveSettings(owner, biz, { name: 'R' })).rejects.toThrow(/INVALID_NAME/);
    await expect(saveSettings(owner, biz, { footer: 'x'.repeat(201) })).rejects.toThrow(
      /TEXT_TOO_LONG/,
    );
    await expect(saveSettings(owner, biz, { phone: '1'.repeat(21) })).rejects.toThrow(
      /TEXT_TOO_LONG/,
    );
    await expect(saveSettings(owner, biz, { address: 'a'.repeat(201) })).rejects.toThrow(
      /TEXT_TOO_LONG/,
    );
  });

  it('the shop-location update of lat/lng still works for the owner', async () => {
    await asUser(db, owner, (tx) =>
      tx.query(
        'update public.businesses set lat = 18.52, lng = 73.85, geofence_radius_m = 200 where id = $1',
        [biz],
      ),
    );
    const [r] = await rows<{ lat: string }>(
      db,
      'select lat::text from public.businesses where id = $1',
      [biz],
    );
    expect(r!.lat).toBe('18.520000');
  });

  it('customers: create, edit, archive and restore; phone normalised to 10 digits', async () => {
    const id = (await saveCustomer(owner, { name: ' Asha Patil ', phone: '+91 98111 22333' }))!;
    expect(await customer(id)).toEqual({
      name: 'Asha Patil',
      phone: '9811122333',
      gstin: null,
      active: true,
    });
    await saveCustomer(manager, {
      id,
      name: 'Asha P',
      phone: '98111-22333',
      gstin: '27abcde1234f1z5',
    });
    expect(await customer(id)).toMatchObject({ name: 'Asha P', gstin: '27ABCDE1234F1Z5' });
    await one(manager, 'select public.set_customer_active($1, false)', [id]);
    expect((await customer(id)).active).toBe(false);
    await one(owner, 'select public.set_customer_active($1, true)', [id]);
    expect((await customer(id)).active).toBe(true);
  });

  it('two active customers cannot share a phone; an archived one frees it; same names are fine', async () => {
    const p = phone();
    const a = (await saveCustomer(owner, { name: 'Rahul', phone: p }))!;
    await expect(saveCustomer(owner, { name: 'Rahul S', phone: p })).rejects.toThrow(/PHONE_TAKEN/);
    await saveCustomer(owner, { name: 'Rahul' });
    await one(owner, 'select public.set_customer_active($1, false)', [a]);
    const b = (await saveCustomer(owner, { name: 'Rahul S', phone: p }))!;
    expect(b).toBeTruthy();
    await expect(one(owner, 'select public.set_customer_active($1, true)', [a])).rejects.toThrow(
      /PHONE_TAKEN/,
    );
  });

  it('bad phone, GSTIN, name and long text are refused', async () => {
    await expect(saveCustomer(owner, { phone: '12345' })).rejects.toThrow(/PHONE_INVALID/);
    await expect(saveCustomer(owner, { gstin: '27abc' })).rejects.toThrow(/GSTIN_INVALID/);
    await expect(saveCustomer(owner, { name: 'A' })).rejects.toThrow(/INVALID_NAME/);
    await expect(saveCustomer(owner, { address: 'a'.repeat(201) })).rejects.toThrow(
      /TEXT_TOO_LONG/,
    );
    await expect(saveCustomer(owner, { note: 'a'.repeat(201) })).rejects.toThrow(/TEXT_TOO_LONG/);
  });

  it('a worker sees no customers and cannot call customer RPCs', async () => {
    await saveCustomer(owner, {});
    const seen = await asUser(db, worker.user, (tx) =>
      rows(tx, 'select id from public.customers where business_id = $1', [biz]),
    );
    expect(seen).toHaveLength(0);
    await expect(saveCustomer(worker.user, {})).rejects.toThrow(/NOT_ALLOWED/);
    const mgrSees = await asUser(db, manager, (tx) =>
      rows(tx, 'select id from public.customers where business_id = $1', [biz]),
    );
    expect(mgrSees.length).toBeGreaterThan(0);
  });

  it('customers cannot be written directly', async () => {
    await expect(
      asUser(db, owner, (tx) =>
        tx.query("insert into public.customers (business_id, name) values ($1, 'Direct')", [biz]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('with the customers module off, customer RPCs say MODULE_DISABLED', async () => {
    const solo = await ownerWithBusiness(db, 'billnomod');
    await db.query(
      "update public.business_modules set enabled = false where business_id = $1 and module_key = 'customers'",
      [solo.biz],
    );
    await expect(saveCustomer(solo.owner, { biz: solo.biz })).rejects.toThrow(/MODULE_DISABLED/);
  });

  it('save_item stores gst_rate and hsn; 12 is INVALID_GST_RATE and "12a" is HSN_INVALID', async () => {
    const save = (rate: number, hsn: string | null) =>
      one<string>(
        owner,
        "select public.save_item($1, null, $2, null, 'pcs', null, null, 100, 0, null, $3, $4)",
        [biz, uniq('GST item'), rate, hsn],
      );
    const id = (await save(18, ' 8708 '))!;
    const [r] = await rows<{ gst_rate: string; hsn: string }>(
      db,
      'select gst_rate::text, hsn from public.items where id = $1',
      [id],
    );
    expect(r).toEqual({ gst_rate: '18.00', hsn: '8708' });
    await expect(save(12, null)).rejects.toThrow(/INVALID_GST_RATE/);
    await expect(save(5, '12a')).rejects.toThrow(/HSN_INVALID/);
    await expect(save(5, '123')).rejects.toThrow(/HSN_INVALID/);
    expect(await save(0.25, '71023100')).toBeTruthy();
  });

  it('existing save_item callers without the new params still work (defaults 0 and null)', async () => {
    const id = await asUser(db, owner, (tx) => createItem(tx, biz, { name: uniq('Old style') }));
    const [r] = await rows<{ gst_rate: string; hsn: string | null }>(
      db,
      'select gst_rate::text, hsn from public.items where id = $1',
      [id],
    );
    expect(r).toEqual({ gst_rate: '0.00', hsn: null });
  });

  it('a customer id from another business is refused', async () => {
    const theirs = await asUser(db, other.owner, (tx) => createCustomer(tx, other.biz));
    await expect(
      one(owner, 'select public.set_customer_active($1, false)', [theirs]),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(saveCustomer(owner, { id: theirs })).rejects.toThrow(/NOT_ALLOWED/);
  });

  it('writes are audited', async () => {
    await saveSettings(owner, biz, { name: 'Audited Shop' });
    const id = (await saveCustomer(owner, { name: uniq('Audited') }))!;
    await one(owner, 'select public.set_customer_active($1, false)', [id]);
    await one(owner, 'select public.set_customer_active($1, true)', [id]);
    const actions = (
      await rows<{ action: string }>(
        db,
        'select action from public.audit_log where business_id = $1',
        [biz],
      )
    ).map((r) => r.action);
    for (const a of [
      'billing.settings_saved',
      'customer.saved',
      'customer.archived',
      'customer.restored',
    ]) {
      expect(actions).toContain(a);
    }
  });
});
