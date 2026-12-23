import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, createBusiness, createStaff, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, createUser, rows, type Db } from './harness';

describe('staff, pay and shifts', () => {
  let db: Db;
  let owner: string;
  let biz: string;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'staffowner'));
  });

  it('a new business gets the General shift 09:00–18:00, grace 10, break 60, Sunday off', async () => {
    const shifts = await asUser(db, owner, (tx) =>
      rows<Record<string, unknown>>(tx, 'select name, start_time, end_time, grace_minutes, break_minutes, weekly_off, is_default from public.shifts where business_id = $1', [biz]),
    );
    expect(shifts).toEqual([
      { name: 'General', start_time: '09:00:00', end_time: '18:00:00', grace_minutes: 10, break_minutes: 60, weekly_off: [0], is_default: true },
    ]);
  });

  it('owner adds a staff member with pay; it uses the default shift and is audited', async () => {
    const id = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: '  Asha Patil ', phone: '98765 43210', designation: 'Stylist', payType: 'daily', baseRate: 700, otRate: 90 }));
    const [s] = await rows<{ name: string; phone: string; active: boolean; is_default: boolean }>(db,
      'select s.name, s.phone, s.active, sh.is_default from public.staff s join public.shifts sh on sh.id = s.shift_id where s.id = $1', [id]);
    expect(s).toEqual({ name: 'Asha Patil', phone: '98765 43210', active: true, is_default: true });
    const [p] = await rows<{ pay_type: string; base_rate: string; ot_rate: string }>(db, 'select pay_type, base_rate, ot_rate from public.staff_pay where staff_id = $1', [id]);
    expect(p).toEqual({ pay_type: 'daily', base_rate: '700.00', ot_rate: '90.00' });
    const audit = await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'staff.created' and actor_id = $2", [id, owner]);
    expect(audit).toHaveLength(1);
  });

  it('manager and staff cannot add staff', async () => {
    const manager = await createUser(db, 'mgr@test.dev');
    const worker = await createUser(db, 'wrk@test.dev');
    await addMember(db, biz, manager, 'manager');
    await addMember(db, biz, worker, 'staff');
    await expect(asUser(db, manager, (tx) => createStaff(tx, biz))).rejects.toThrow('NOT_ALLOWED');
    await expect(asUser(db, worker, (tx) => createStaff(tx, biz))).rejects.toThrow('NOT_ALLOWED');
  });

  it('adding staff with the staff module switched off fails', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'nomodule');
    await db.query("update public.business_modules set enabled = false where business_id = $1 and module_key = 'staff'", [b]);
    await expect(asUser(db, o, (tx) => createStaff(tx, b))).rejects.toThrow('MODULE_DISABLED');
  });

  it('the 26th active staff member on Pro is refused, and the 6th on Free', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'prolimit');
    await asUser(db, o, async (tx) => {
      for (let i = 0; i < 25; i++) await createStaff(tx, b, { name: `Worker ${i}` });
    });
    await expect(asUser(db, o, (tx) => createStaff(tx, b))).rejects.toThrow('PLAN_LIMIT_STAFF');

    const { owner: f, biz: fb } = await ownerWithBusiness(db, 'freelimit');
    await db.query("update public.organizations set plan = 'free', plan_status = 'active' where owner_id = $1", [f]);
    await asUser(db, f, async (tx) => {
      for (let i = 0; i < 5; i++) await createStaff(tx, fb, { name: `Worker ${i}` });
    });
    await expect(asUser(db, f, (tx) => createStaff(tx, fb))).rejects.toThrow('PLAN_LIMIT_STAFF');
  });

  it('the staff limit counts every business of the organization', async () => {
    const o = await createUser(db, 'multi@test.dev');
    const b1 = await asUser(db, o, (tx) => createBusiness(tx, 'Multi One'));
    await db.query("update public.organizations set plan = 'business' where owner_id = $1", [o]);
    const b2 = await asUser(db, o, (tx) => createBusiness(tx, 'Multi Two'));
    await db.query("update public.plans set max_staff = 3 where key = 'business'");
    try {
      await asUser(db, o, async (tx) => {
        await createStaff(tx, b1, { name: 'One A' });
        await createStaff(tx, b1, { name: 'One B' });
        await createStaff(tx, b2, { name: 'Two A' });
      });
      await expect(asUser(db, o, (tx) => createStaff(tx, b2, { name: 'Two B' }))).rejects.toThrow('PLAN_LIMIT_STAFF');
    } finally {
      await db.query("update public.plans set max_staff = 100 where key = 'business'");
    }
  });

  it('deactivated staff do not count, and reactivating at the limit is refused', async () => {
    const { owner: o, biz: b } = await ownerWithBusiness(db, 'reactivate');
    await db.query("update public.organizations set plan = 'free', plan_status = 'active' where owner_id = $1", [o]);
    const ids = await asUser(db, o, async (tx) => {
      const out: string[] = [];
      for (let i = 0; i < 5; i++) out.push(await createStaff(tx, b, { name: `Worker ${i}` }));
      return out;
    });
    await asUser(db, o, (tx) => tx.query('select public.set_staff_active($1, false)', [ids[0]]));
    const [d] = await rows<{ active: boolean; left_on: string | null }>(db, "select active, to_char(left_on, 'YYYY-MM-DD') as left_on from public.staff where id = $1", [ids[0]]);
    expect(d!.active).toBe(false);
    expect(d!.left_on).not.toBeNull();
    await asUser(db, o, (tx) => createStaff(tx, b, { name: 'Replacement' }));
    await expect(asUser(db, o, (tx) => tx.query('select public.set_staff_active($1, true)', [ids[0]]))).rejects.toThrow('PLAN_LIMIT_STAFF');
    const audit = await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'staff.deactivated'", [ids[0]]);
    expect(audit).toHaveLength(1);
  });

  it('deactivating a joined worker removes their membership', async () => {
    const { user, staffId } = await joinedWorker(db, owner, biz, 'leaver');
    expect(await asUser(db, user, (tx) => rows<{ ok: boolean }>(tx, 'select public.has_role($1) as ok', [biz]))).toEqual([{ ok: true }]);
    await asUser(db, owner, (tx) => tx.query('select public.set_staff_active($1, false)', [staffId]));
    expect(await asUser(db, user, (tx) => rows<{ ok: boolean }>(tx, 'select public.has_role($1) as ok', [biz]))).toEqual([{ ok: false }]);
  });

  it('update_staff records before and after in the audit log', async () => {
    const id = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: 'Before Name', baseRate: 10000 }));
    await asUser(db, owner, (tx) =>
      tx.query("select public.update_staff($1, 'After Name', null, 'Helper', null, null, 'monthly', 12000, null, null)", [id]),
    );
    const [a] = await rows<{ before: { name: string; base_rate: number }; after: { name: string; base_rate: number } }>(db,
      "select before, after from public.audit_log where entity_id = $1 and action = 'staff.updated'", [id]);
    expect(a!.before.name).toBe('Before Name');
    expect(a!.after.name).toBe('After Name');
    expect(Number(a!.before.base_rate)).toBe(10000);
    expect(Number(a!.after.base_rate)).toBe(12000);
  });

  it('managers read the staff list but never pay; a worker reads only their own staff and pay rows; another business reads nothing', async () => {
    const manager = await createUser(db, 'reader-mgr@test.dev');
    await addMember(db, biz, manager, 'manager');
    const { user: worker, staffId } = await joinedWorker(db, owner, biz, 'reader-wrk');
    const { owner: other } = await ownerWithBusiness(db, 'outsider');

    const total = (await rows<{ n: number }>(db, 'select count(*)::int as n from public.staff where business_id = $1', [biz]))[0]!.n;
    await asUser(db, manager, async (tx) => {
      expect(await rows(tx, 'select id from public.staff where business_id = $1', [biz])).toHaveLength(total);
      expect(await rows(tx, 'select 1 from public.staff_pay where business_id = $1', [biz])).toEqual([]);
    });
    await asUser(db, worker, async (tx) => {
      expect((await rows<{ id: string }>(tx, 'select id from public.staff')).map((r) => r.id)).toEqual([staffId]);
      expect((await rows<{ staff_id: string }>(tx, 'select staff_id from public.staff_pay')).map((r) => r.staff_id)).toEqual([staffId]);
    });
    await asUser(db, other, async (tx) => {
      expect(await rows(tx, 'select 1 from public.staff where business_id = $1', [biz])).toEqual([]);
      expect(await rows(tx, 'select 1 from public.staff_pay where business_id = $1', [biz])).toEqual([]);
      expect(await rows(tx, 'select 1 from public.shifts where business_id = $1', [biz])).toEqual([]);
    });
  });
});
