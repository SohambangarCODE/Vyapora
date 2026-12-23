import { beforeAll, describe, expect, it } from 'vitest';
import { asAnon, asUser, createTestDb, createUser, rows, type Db } from './harness';

const SPEC_MODULE_KEYS = [
  'attendance', 'customers', 'inventory', 'invoices', 'leave', 'payroll',
  'reports', 'salon', 'staff', 'tuition', 'workshop',
];

describe('tenancy schema + create_business', () => {
  let db: Db;
  let owner1: string;
  let businessId: string;

  beforeAll(async () => {
    db = await createTestDb();
    owner1 = await createUser(db, 'owner1@test.dev', { full_name: 'Owner One' });
    businessId = await asUser(db, owner1, async (tx) => {
      const [r] = await rows<{ id: string }>(tx, "select public.create_business('Glow Salon', 'salon') as id");
      return r!.id;
    });
  });

  it('creating a user creates a profile', async () => {
    const [p] = await rows<{ full_name: string; locale: string }>(
      db, 'select full_name, locale from public.profiles where id = $1', [owner1]);
    expect(p).toEqual({ full_name: 'Owner One', locale: 'en' });
  });

  it('create_business returns an id and applies business defaults', async () => {
    expect(businessId).toMatch(/^[0-9a-f-]{36}$/);
    const [b] = await rows<{ name: string; type: string; timezone: string; currency: string; geofence_radius_m: number }>(
      db, 'select name, type, timezone, currency, geofence_radius_m from public.businesses where id = $1', [businessId]);
    expect(b).toEqual({ name: 'Glow Salon', type: 'salon', timezone: 'Asia/Kolkata', currency: 'INR', geofence_radius_m: 150 });
  });

  it('caller becomes owner', async () => {
    const [m] = await rows<{ role: string; status: string }>(
      db, 'select role, status from public.memberships where business_id = $1 and user_id = $2', [businessId, owner1]);
    expect(m).toEqual({ role: 'owner', status: 'active' });
  });

  it('new organization starts on a 14-day pro trial', async () => {
    const [o] = await rows<{ plan: string; plan_status: string; trial_ok: boolean }>(db, `
      select o.plan, o.plan_status,
             abs(extract(epoch from (o.trial_ends_at - (now() + interval '14 days')))) < 60 as trial_ok
      from public.organizations o join public.businesses b on b.org_id = o.id where b.id = $1`, [businessId]);
    expect(o).toEqual({ plan: 'pro', plan_status: 'trialing', trial_ok: true });
  });

  it('enables the salon template modules', async () => {
    const mods = (await rows<{ module_key: string }>(db,
      'select module_key from public.business_modules where business_id = $1 and enabled order by module_key', [businessId]))
      .map((r) => r.module_key);
    expect(mods).toEqual(['attendance', 'customers', 'inventory', 'invoices', 'leave', 'payroll', 'reports', 'salon', 'staff']);
    expect(mods).not.toContain('workshop');
  });

  it('writes an audit log entry', async () => {
    const logs = await rows<{ action: string }>(db,
      'select action from public.audit_log where business_id = $1', [businessId]);
    expect(logs.map((l) => l.action)).toEqual(['business.created']);
  });

  it('second business on a 1-business plan raises PLAN_LIMIT_BUSINESSES', async () => {
    await expect(asUser(db, owner1, (tx) => tx.query("select public.create_business('Second', 'generic')")))
      .rejects.toThrow('PLAN_LIMIT_BUSINESSES');
  });

  it('rejects invalid geofence radius', async () => {
    const owner2 = await createUser(db, 'owner2@test.dev');
    await expect(asUser(db, owner2, (tx) => tx.query("select public.create_business('Bad', 'generic', null, null, null, 10)")))
      .rejects.toThrow();
  });

  it('anon cannot call create_business', async () => {
    await expect(asAnon(db, (tx) => tx.query("select public.create_business('Anon Shop', 'generic')"))).rejects.toThrow();
  });

  it('modules table holds exactly the 11 spec modules', async () => {
    const keys = (await rows<{ key: string }>(db, 'select key from public.modules order by key')).map((r) => r.key);
    expect(keys).toEqual(SPEC_MODULE_KEYS);
  });

  it('plans are seeded with spec limits', async () => {
    const plans = await rows(db, 'select key, max_businesses, max_staff, price_inr_monthly from public.plans order by price_inr_monthly');
    expect(plans).toEqual([
      { key: 'free', max_businesses: 1, max_staff: 5, price_inr_monthly: 0 },
      { key: 'pro', max_businesses: 1, max_staff: 25, price_inr_monthly: 299 },
      { key: 'business', max_businesses: 5, max_staff: 100, price_inr_monthly: 799 },
    ]);
  });
});
