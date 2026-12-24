import { beforeAll, describe, expect, it } from 'vitest';
import { asAnon, asUser, createTestDb, createUser, rows, type Db, type Tx } from './harness';

const createBusiness = async (tx: Tx, name: string, type = 'generic') =>
  (await rows<{ id: string }>(tx, 'select public.create_business($1, $2::public.business_type) as id', [name, type]))[0]!.id;

describe('row level security', () => {
  let db: Db;
  let ownerA: string;
  let ownerB: string;
  let staffA: string;
  let bizA: string;
  let bizB: string;

  beforeAll(async () => {
    db = await createTestDb();
    ownerA = await createUser(db, 'a@test.dev', { full_name: 'Owner A' });
    ownerB = await createUser(db, 'b@test.dev', { full_name: 'Owner B' });
    staffA = await createUser(db, 'staff@test.dev', { full_name: 'Staff A' });
    bizA = await asUser(db, ownerA, (tx) => createBusiness(tx, 'A Salon', 'salon'));
    bizB = await asUser(db, ownerB, (tx) => createBusiness(tx, 'B Garage', 'workshop'));
    await db.query("insert into public.memberships (business_id, user_id, role) values ($1, $2, 'staff')", [bizA, staffA]);
  });

  it('every table in public has RLS enabled', async () => {
    const off = await rows<{ relname: string }>(db, `
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
    expect(off).toEqual([]);
  });

  it('owner sees only their own business', async () => {
    const list = await asUser(db, ownerA, (tx) => rows<{ id: string }>(tx, 'select id from public.businesses'));
    expect(list.map((b) => b.id)).toEqual([bizA]);
  });

  it("owner cannot read or change another business's data", async () => {
    await asUser(db, ownerA, async (tx) => {
      expect(await rows(tx, 'select id from public.businesses where id = $1', [bizB])).toEqual([]);
      expect((await tx.query("update public.businesses set geofence_radius_m = 999 where id = $1", [bizB])).affectedRows).toBe(0);
      expect(await rows(tx, 'select 1 from public.memberships where business_id = $1', [bizB])).toEqual([]);
      expect(await rows(tx, 'select 1 from public.business_modules where business_id = $1', [bizB])).toEqual([]);
      expect(await rows(tx, 'select 1 from public.audit_log where business_id = $1', [bizB])).toEqual([]);
      expect(await rows(tx, 'select 1 from public.organizations where owner_id = $1', [ownerB])).toEqual([]);
      expect(await rows(tx, 'select 1 from public.profiles where id = $1', [ownerB])).toEqual([]);
    });
  });

  it('owner can toggle a module on their business', async () => {
    await asUser(db, ownerA, async (tx) => {
      await tx.query("update public.business_modules set enabled = false where business_id = $1 and module_key = 'inventory'", [bizA]);
      await tx.query("update public.business_modules set enabled = true where business_id = $1 and module_key = 'inventory'", [bizA]);
      const [r] = await rows<{ enabled: boolean }>(tx,
        "select enabled from public.business_modules where business_id = $1 and module_key = 'inventory'", [bizA]);
      expect(r!.enabled).toBe(true);
    });
  });

  it('enabling a module above the plan raises PLAN_LIMIT_MODULE', async () => {
    const db2 = await createTestDb();
    const owner = await createUser(db2, 'free@test.dev');
    const biz = await asUser(db2, owner, (tx) => createBusiness(tx, 'Free Salon', 'salon'));
    await db2.query("update public.business_modules set enabled = false where business_id = $1 and module_key = 'salon'", [biz]);
    await db2.query("update public.organizations set plan = 'free' where owner_id = $1", [owner]);
    await expect(asUser(db2, owner, (tx) => tx.query(
      "update public.business_modules set enabled = true where business_id = $1 and module_key = 'salon'", [biz])))
      .rejects.toThrow('PLAN_LIMIT_MODULE');
  });

  it('owner cannot change their own plan or move a business to another org', async () => {
    await expect(asUser(db, ownerA, (tx) => tx.query("update public.organizations set plan = 'business' where owner_id = $1", [ownerA])))
      .rejects.toThrow(/permission denied/);
    await expect(asUser(db, ownerA, (tx) => tx.query(
      'update public.businesses set org_id = (select org_id from public.businesses where id = $2) where id = $1', [bizA, bizB])))
      .rejects.toThrow(/permission denied/);
  });

  it('owner can rename their organization and business', async () => {
    await asUser(db, ownerA, async (tx) => {
      expect((await tx.query("update public.organizations set name = 'A Group' where owner_id = $1", [ownerA])).affectedRows).toBe(1);
      // Name, address, GSTIN and UPI ID change through save_billing_settings (Phase 3b); other columns directly.
      await tx.query("select public.save_billing_settings($1, 'A Salon & Spa', null, null, false, null, null, null)", [bizA]);
      expect((await rows<{ name: string }>(tx, 'select name from public.businesses where id = $1', [bizA]))[0]!.name).toBe('A Salon & Spa');
      expect((await tx.query('update public.businesses set geofence_radius_m = 200 where id = $1', [bizA])).affectedRows).toBe(1);
    });
  });

  it('clients cannot insert businesses or memberships directly', async () => {
    await expect(asUser(db, ownerA, (tx) => tx.query(
      "insert into public.businesses (org_id, name, type) select org_id, 'Sneaky', 'generic' from public.businesses where id = $1", [bizA])))
      .rejects.toThrow();
    await expect(asUser(db, ownerA, (tx) => tx.query(
      "insert into public.memberships (business_id, user_id, role) values ($1, $2, 'owner')", [bizB, ownerA])))
      .rejects.toThrow();
  });

  it('staff can see their business but not change it or its modules', async () => {
    await asUser(db, staffA, async (tx) => {
      expect((await rows<{ id: string }>(tx, 'select id from public.businesses')).map((b) => b.id)).toEqual([bizA]);
      expect((await tx.query("update public.businesses set geofence_radius_m = 999 where id = $1", [bizA])).affectedRows).toBe(0);
      expect((await tx.query("update public.business_modules set enabled = false where business_id = $1", [bizA])).affectedRows).toBe(0);
    });
  });

  it("staff see only their own membership and profile, owners see their members' profiles", async () => {
    await asUser(db, staffA, async (tx) => {
      const ms = await rows<{ user_id: string }>(tx, 'select user_id from public.memberships');
      expect(ms.map((m) => m.user_id)).toEqual([staffA]);
      expect((await rows<{ id: string }>(tx, 'select id from public.profiles')).map((p) => p.id)).toEqual([staffA]);
    });
    await asUser(db, ownerA, async (tx) => {
      const ids = (await rows<{ id: string }>(tx, 'select id from public.profiles order by full_name')).map((p) => p.id);
      expect(ids).toEqual([ownerA, staffA]);
    });
  });

  it('audit log is visible to the owner but not to staff', async () => {
    expect((await asUser(db, ownerA, (tx) => rows(tx, 'select 1 from public.audit_log'))).length).toBeGreaterThan(0);
    expect(await asUser(db, staffA, (tx) => rows(tx, 'select 1 from public.audit_log'))).toEqual([]);
  });

  it('a removed member loses access', async () => {
    await db.query("update public.memberships set status = 'removed' where user_id = $1", [staffA]);
    expect(await asUser(db, staffA, (tx) => rows(tx, 'select id from public.businesses'))).toEqual([]);
    await db.query("update public.memberships set status = 'active' where user_id = $1", [staffA]);
  });

  it('signed-in users can read the plan and module catalogs', async () => {
    expect((await asUser(db, ownerA, (tx) => rows(tx, 'select key from public.plans'))).length).toBe(3);
    expect((await asUser(db, ownerA, (tx) => rows(tx, 'select key from public.modules'))).length).toBe(11);
  });

  it('signed-out visitors see nothing', async () => {
    // Either no rows or no access at all: a signed-out visitor must never see data.
    for (const table of ['businesses', 'plans', 'profiles', 'memberships']) {
      const seen = await asAnon(db, (tx) => rows(tx, `select 1 from public.${table}`)).catch((e: { code?: string }) => {
        if (e.code === '42501') return [];
        throw e;
      });
      expect(seen).toEqual([]);
    }
  });
});
