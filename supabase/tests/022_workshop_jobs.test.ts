import { beforeAll, describe, expect, it } from 'vitest';
import {
  addManager,
  createCustomer,
  createJob,
  createStaff,
  createVehicle,
  joinedWorker,
  ownerWithBusiness,
} from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('vehicles and job cards', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let manager: string;
  let mech: { user: string; staffId: string };
  let mech2: { user: string; staffId: string };
  let customer: string;
  let other: { owner: string; biz: string; customer: string };
  let n = 0;
  const reg = () => `MH12AB${String(1000 + ++n)}`;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'wsowner', 'workshop'));
    manager = (await addManager(db, biz, 'wsmgr')).user;
    mech = await joinedWorker(db, owner, biz, 'wsmech');
    mech2 = await joinedWorker(db, owner, biz, 'wsmech2');
    customer = await asUser(db, owner, (tx) =>
      createCustomer(tx, biz, { name: 'Asha', phone: '9876543210' }),
    );
    const o = await ownerWithBusiness(db, 'wsother', 'workshop');
    other = { ...o, customer: await asUser(db, o.owner, (tx) => createCustomer(tx, o.biz)) };
  });

  const as = <T>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, (tx) => rows<T>(tx, sql, params));
  const vehicle = (user = owner, regNo = reg()) =>
    asUser(db, user, (tx) => createVehicle(tx, biz, customer, { regNo }));
  const job = (vehicleId: string, input = {}, user = owner) =>
    asUser(db, user, (tx) => createJob(tx, biz, vehicleId, input));
  const jobRow = async (id: string) =>
    (
      await rows<Record<string, unknown>>(
        db,
        `select number, status, odometer_km, fuel_level, complaint, condition_note, belongings, customer_id,
                promised_at, note, started_at, ready_at, cancelled_at, cancel_reason, rework_of
         from public.job_cards where id = $1`,
        [id],
      )
    )[0]!;
  const mechanics = async (id: string) =>
    (
      await rows<{ staff_id: string }>(
        db,
        'select staff_id from public.job_card_staff where job_card_id = $1 order by staff_id',
        [id],
      )
    ).map((r) => r.staff_id);

  describe('vehicles', () => {
    it('saves the registration number normalised and edits it', async () => {
      const id = await asUser(db, manager, (tx) =>
        createVehicle(tx, biz, customer, { regNo: 'mh 14-cd 7777' }),
      );
      const [v] = await rows<{ reg_no: string; make: string }>(
        db,
        'select reg_no, make from public.vehicles where id = $1',
        [id],
      );
      expect(v).toEqual({ reg_no: 'MH14CD7777', make: 'Maruti' });
      await as(
        owner,
        "select public.save_vehicle($1, $2, $3, 'MH14CD7777', 'Hyundai', 'i20', 'petrol', 2021, 'red')",
        [biz, id, customer],
      );
      const [w] = await rows<Record<string, unknown>>(
        db,
        'select make, model, fuel, year, note from public.vehicles where id = $1',
        [id],
      );
      expect(w).toEqual({ make: 'Hyundai', model: 'i20', fuel: 'petrol', year: 2021, note: 'red' });
    });

    it('refuses a bad or duplicate registration number, bad fuel and bad year', async () => {
      await expect(vehicle(owner, 'AB1')).rejects.toThrow(/REG_NO_INVALID/);
      await vehicle(owner, 'GJ01XX0001');
      await expect(vehicle(owner, 'gj 01 xx 0001')).rejects.toThrow(/REG_NO_TAKEN/);
      await expect(
        as(
          owner,
          "select public.save_vehicle($1, null, $2, 'GJ01XX0002', null, null, 'coal', null, null)",
          [biz, customer],
        ),
      ).rejects.toThrow(/INVALID_FUEL/);
      await expect(
        as(
          owner,
          "select public.save_vehicle($1, null, $2, 'GJ01XX0003', null, null, null, 1900, null)",
          [biz, customer],
        ),
      ).rejects.toThrow(/INVALID_YEAR/);
    });

    it('archives, frees the number, and refuses a restore that would duplicate it', async () => {
      const id = await vehicle(owner, 'DL01ZZ0001');
      await as(owner, 'select public.set_vehicle_active($1, false)', [id]);
      const id2 = await vehicle(owner, 'DL01ZZ0001');
      expect(id2).not.toBe(id);
      await expect(as(owner, 'select public.set_vehicle_active($1, true)', [id])).rejects.toThrow(
        /REG_NO_TAKEN/,
      );
    });

    it('refuses customers of another business, workers, and a disabled module', async () => {
      await expect(
        asUser(db, owner, (tx) => createVehicle(tx, biz, other.customer, { regNo: reg() })),
      ).rejects.toThrow(/NOT_ALLOWED/);
      await expect(vehicle(mech.user)).rejects.toThrow(/NOT_ALLOWED/);
      await db.query(
        "update public.business_modules set enabled = false where business_id = $1 and module_key = 'workshop'",
        [biz],
      );
      await expect(vehicle(owner)).rejects.toThrow(/MODULE_DISABLED/);
      await db.query(
        "update public.business_modules set enabled = true where business_id = $1 and module_key = 'workshop'",
        [biz],
      );
    });

    it('is not readable by workers or other businesses', async () => {
      await vehicle();
      expect(
        await as(mech.user, 'select id from public.vehicles where business_id = $1', [biz]),
      ).toEqual([]);
      expect(
        await as(other.owner, 'select id from public.vehicles where business_id = $1', [biz]),
      ).toEqual([]);
    });
  });

  describe('job cards', () => {
    it('numbers jobs JC-0001, JC-0002 per business and copies the customer', async () => {
      const { owner: o, biz: b } = await ownerWithBusiness(db, 'wsnum', 'workshop');
      const c = await asUser(db, o, (tx) => createCustomer(tx, b));
      const v = await asUser(db, o, (tx) => createVehicle(tx, b, c, { regNo: 'KA01AA0001' }));
      const j1 = await asUser(db, o, (tx) => createJob(tx, b, v));
      const j2 = await asUser(db, o, (tx) => createJob(tx, b, v));
      expect((await jobRow(j1)).number).toBe('JC-0001');
      expect((await jobRow(j2)).number).toBe('JC-0002');
      expect((await jobRow(j1)).customer_id).toBe(c);
      expect((await jobRow(j1)).status).toBe('open');
    });

    it('validates the check-in record and mechanics', async () => {
      const v = await vehicle();
      await expect(job(v, { odometerKm: -1 })).rejects.toThrow(/INVALID_KM/);
      await expect(job(v, { odometerKm: 10_000_000 })).rejects.toThrow(/INVALID_KM/);
      await expect(job(v, { fuelLevel: 30 })).rejects.toThrow(/INVALID_FUEL_LEVEL/);
      await expect(job(v, { complaint: '   ' })).rejects.toThrow(/COMPLAINT_REQUIRED/);
      await expect(job(v, { complaint: 'x'.repeat(501) })).rejects.toThrow(/TEXT_TOO_LONG/);
      const six = await asUser(db, owner, async (tx) => {
        const ids: string[] = [];
        for (let i = 0; i < 6; i++) ids.push(await createStaff(tx, biz, { name: `Extra ${i}` }));
        return ids;
      });
      await expect(job(v, { mechanicIds: six })).rejects.toThrow(/TOO_MANY_MECHANICS/);
      const foreign = await asUser(db, other.owner, (tx) =>
        createStaff(tx, other.biz, { name: 'Foreign' }),
      );
      await expect(job(v, { mechanicIds: [foreign] })).rejects.toThrow(/NOT_ALLOWED/);
    });

    it('refuses an archived vehicle, a vehicle of another business, and workers', async () => {
      const v = await vehicle();
      await expect(job(v, {}, mech.user)).rejects.toThrow(/NOT_ALLOWED/);
      const ov = await asUser(db, other.owner, (tx) =>
        createVehicle(tx, other.biz, other.customer, { regNo: reg() }),
      );
      await expect(job(ov)).rejects.toThrow(/NOT_ALLOWED/);
      await as(owner, 'select public.set_vehicle_active($1, false)', [v]);
      await expect(job(v)).rejects.toThrow(/VEHICLE_ARCHIVED/);
    });

    it('keeps the vehicle last km at the highest reading', async () => {
      const v = await vehicle();
      await job(v, { odometerKm: 50000 });
      await job(v, { odometerKm: 40000 });
      const [r] = await rows<{ last_km: number }>(
        db,
        'select last_km from public.vehicles where id = $1',
        [v],
      );
      expect(r!.last_km).toBe(50000);
    });

    it('updates promised time, mechanics and note but never the check-in record', async () => {
      const v = await vehicle();
      const j = await job(v, {
        mechanicIds: [mech.staffId],
        complaint: 'AC not cooling',
        belongings: 'Umbrella',
      });
      await as(
        manager,
        "select public.update_job_card($1, '2026-12-30T10:00:00Z', $2::uuid[], 'call first', false)",
        [j, [mech2.staffId]],
      );
      const r = await jobRow(j);
      expect(r.complaint).toBe('AC not cooling');
      expect(r.belongings).toBe('Umbrella');
      expect(r.note).toBe('call first');
      expect(new Date(r.promised_at as string).toISOString()).toBe('2026-12-30T10:00:00.000Z');
      expect(await mechanics(j)).toEqual([mech2.staffId]);
    });

    it('moves between open, in progress and ready, recording when', async () => {
      const v = await vehicle();
      const j = await job(v);
      await as(owner, "select public.set_job_status($1, 'in_progress')", [j]);
      const started = (await jobRow(j)).started_at;
      expect(started).not.toBeNull();
      await as(owner, "select public.set_job_status($1, 'ready')", [j]);
      expect((await jobRow(j)).ready_at).not.toBeNull();
      await as(owner, "select public.set_job_status($1, 'in_progress')", [j]);
      expect((await jobRow(j)).started_at).toEqual(started);
      await expect(as(owner, "select public.set_job_status($1, 'delivered')", [j])).rejects.toThrow(
        /INVALID_STATUS/,
      );
    });

    it('lets an assigned mechanic move status, not others', async () => {
      const v = await vehicle();
      const j = await job(v, { mechanicIds: [mech.staffId] });
      await as(mech.user, "select public.set_job_status($1, 'in_progress')", [j]);
      expect((await jobRow(j)).status).toBe('in_progress');
      await expect(
        as(mech2.user, "select public.set_job_status($1, 'ready')", [j]),
      ).rejects.toThrow(/NOT_ALLOWED/);
      await expect(
        as(other.owner, "select public.set_job_status($1, 'ready')", [j]),
      ).rejects.toThrow(/NOT_ALLOWED/);
    });

    it('cancels with a reason, after which nothing changes', async () => {
      const v = await vehicle();
      const j = await job(v);
      await expect(as(owner, "select public.cancel_job_card($1, ' ')", [j])).rejects.toThrow(
        /NOTE_REQUIRED/,
      );
      await as(owner, "select public.cancel_job_card($1, 'customer took car away')", [j]);
      const r = await jobRow(j);
      expect(r.status).toBe('cancelled');
      expect(r.cancel_reason).toBe('customer took car away');
      await expect(as(owner, "select public.set_job_status($1, 'open')", [j])).rejects.toThrow(
        /JOB_CLOSED/,
      );
      await expect(as(owner, "select public.cancel_job_card($1, 'again')", [j])).rejects.toThrow(
        /JOB_CLOSED/,
      );
      await expect(
        as(owner, 'select public.update_job_card($1, null, $2::uuid[], null, true)', [j, []]),
      ).rejects.toThrow(/JOB_CLOSED/);
    });

    it('accepts re-work only of a delivered job of the same vehicle within a year', async () => {
      const v = await vehicle();
      const v2 = await vehicle();
      const first = await job(v);
      await expect(job(v, { reworkOf: first })).rejects.toThrow(/INVALID_REWORK/);
      await db.query(
        "update public.job_cards set status = 'delivered', delivered_at = now() where id = $1",
        [first],
      );
      await expect(job(v2, { reworkOf: first })).rejects.toThrow(/INVALID_REWORK/);
      const again = await job(v, { reworkOf: first });
      expect((await jobRow(again)).rework_of).toBe(first);
      await db.query(
        "update public.job_cards set delivered_at = now() - interval '400 days' where id = $1",
        [first],
      );
      await expect(job(v, { reworkOf: first })).rejects.toThrow(/INVALID_REWORK/);
    });

    it('is not readable by workers, and writes audit rows', async () => {
      const v = await vehicle();
      const j = await job(v, { mechanicIds: [mech.staffId] });
      expect(await as(mech.user, 'select id from public.job_cards where id = $1', [j])).toEqual([]);
      expect(
        await as(
          mech.user,
          'select job_card_id from public.job_card_staff where job_card_id = $1',
          [j],
        ),
      ).toEqual([]);
      const actions = (
        await rows<{ action: string }>(
          db,
          'select action from public.audit_log where entity_id = $1',
          [j],
        )
      ).map((r) => r.action);
      expect(actions).toContain('job.created');
    });

    it('shows on the job board with vehicle, customer and mechanic names', async () => {
      const v = await asUser(db, owner, (tx) =>
        createVehicle(tx, biz, customer, { regNo: 'BR01BB0001' }),
      );
      const j = await job(v, { mechanicIds: [mech.staffId] });
      const [b] = await as<Record<string, unknown>>(
        manager,
        'select number, reg_no, make, customer_name, customer_phone, mechanic_names, needs_ok, estimate_total from public.job_board where id = $1',
        [j],
      );
      expect(b).toMatchObject({
        reg_no: 'BR01BB0001',
        make: 'Maruti',
        customer_name: 'Asha',
        customer_phone: '9876543210',
      });
      expect(b!.mechanic_names).toEqual(['wsmech']);
      expect(await as(mech.user, 'select id from public.job_board where id = $1', [j])).toEqual([]);
    });
  });
});
