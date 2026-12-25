import { beforeAll, describe, expect, it } from 'vitest';
import {
  addJobLine,
  addManager,
  createCustomer,
  createJob,
  createVehicle,
  joinedWorker,
  ownerWithBusiness,
} from './fixtures';
import { asService, asUser, createTestDb, rows, type Db } from './harness';

describe('mechanic view, job photos, service due', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let manager: string;
  let mech: { user: string; staffId: string };
  let mech2: { user: string; staffId: string };
  let customer: string;
  let other: { owner: string; biz: string };
  let n = 0;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'wpowner', 'workshop'));
    manager = (await addManager(db, biz, 'wpmgr')).user;
    mech = await joinedWorker(db, owner, biz, 'wpmech');
    mech2 = await joinedWorker(db, owner, biz, 'wpmech2');
    customer = await asUser(db, owner, (tx) =>
      createCustomer(tx, biz, { name: 'Asha', phone: '9876543210' }),
    );
    other = await ownerWithBusiness(db, 'wpother', 'workshop');
  });

  const as = <T>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, (tx) => rows<T>(tx, sql, params));
  const vehicle = () =>
    asUser(db, owner, (tx) => createVehicle(tx, biz, customer, { regNo: `MH12DD${1000 + ++n}` }));
  const job = async (input = {}) => {
    const v = await vehicle();
    return asUser(db, owner, (tx) => createJob(tx, biz, v, input));
  };
  const myJobs = async (user: string, b = biz) =>
    (await as<{ j: Record<string, unknown>[] }>(user, 'select public.my_jobs($1) as j', [b]))[0]!.j;
  const addPhoto = (user: string, jobId: string, path: string, stage = 'check_in') =>
    as<{ id: string }>(user, 'select public.add_job_photo($1, $2, $3) as id', [
      jobId,
      path,
      stage,
    ]).then((r) => r[0]!.id);
  const upload = (user: string, path: string) =>
    asUser(db, user, (tx) =>
      tx.query("insert into storage.objects (bucket_id, name) values ('job-photos', $1)", [path]),
    );

  describe('my jobs', () => {
    it('lists only open jobs assigned to me, with lines and no money', async () => {
      const mine = await job({ mechanicIds: [mech.staffId], complaint: 'Clutch slipping' });
      await asUser(db, owner, (tx) =>
        addJobLine(tx, mine, { description: 'Clutch plate', kind: 'part', rate: 3000 }),
      );
      const notMine = await job({ mechanicIds: [mech2.staffId] });
      const cancelled = await job({ mechanicIds: [mech.staffId] });
      await as(owner, "select public.cancel_job_card($1, 'left')", [cancelled]);
      const list = await myJobs(mech.user);
      const ids = list.map((j) => j.id);
      expect(ids).toContain(mine);
      expect(ids).not.toContain(notMine);
      expect(ids).not.toContain(cancelled);
      const j = list.find((x) => x.id === mine)!;
      expect(j).toMatchObject({ complaint: 'Clutch slipping', status: 'open', make: 'Maruti' });
      expect(j.lines).toEqual([{ description: 'Clutch plate', qty: 1, unit: null, kind: 'part' }]);
      expect(JSON.stringify(j)).not.toMatch(/rate|total|amount|discount|price/);
    });

    it('refuses people who are not staff of the business', async () => {
      await expect(myJobs(other.owner)).rejects.toThrow(/NOT_A_STAFF_MEMBER/);
      await expect(myJobs(mech.user, other.biz)).rejects.toThrow(/NOT_A_STAFF_MEMBER/);
    });
  });

  describe('photos', () => {
    it('stores a photo for an assigned mechanic or a manager, checking the path', async () => {
      const j = await job({ mechanicIds: [mech.staffId] });
      const path = `${biz}/${j}/a.jpg`;
      await upload(mech.user, path);
      const id = await addPhoto(mech.user, j, path);
      const [p] = await rows<Record<string, unknown>>(
        db,
        'select stage, created_by from public.job_photos where id = $1',
        [id],
      );
      expect(p).toEqual({ stage: 'check_in', created_by: mech.user });
      await addPhoto(manager, j, `${biz}/${j}/b.jpg`, 'work');
      await expect(addPhoto(mech.user, j, `${biz}/${j}/c.png`)).rejects.toThrow(
        /INVALID_PHOTO_PATH/,
      );
      await expect(addPhoto(mech.user, j, `${other.biz}/${j}/d.jpg`)).rejects.toThrow(
        /INVALID_PHOTO_PATH/,
      );
      await expect(addPhoto(mech.user, j, `${biz}/${j}/x/../e.jpg`)).rejects.toThrow(
        /INVALID_PHOTO_PATH/,
      );
      await expect(addPhoto(mech.user, j, `${biz}/${j}/f.jpg`, 'after')).rejects.toThrow(
        /INVALID_PHOTO_STAGE/,
      );
      await expect(addPhoto(mech2.user, j, `${biz}/${j}/g.jpg`)).rejects.toThrow(/NOT_ALLOWED/);
    });

    it('keeps storage files to the job folder of allowed people', async () => {
      const j = await job({ mechanicIds: [mech.staffId] });
      await expect(upload(mech2.user, `${biz}/${j}/x.jpg`)).rejects.toThrow();
      await expect(upload(other.owner, `${biz}/${j}/x.jpg`)).rejects.toThrow();
      await upload(owner, `${biz}/${j}/y.jpg`);
      expect(
        await as(mech.user, 'select 1 from storage.objects where name = $1', [`${biz}/${j}/y.jpg`]),
      ).toHaveLength(1);
      expect(
        await as(mech2.user, 'select 1 from storage.objects where name = $1', [
          `${biz}/${j}/y.jpg`,
        ]),
      ).toEqual([]);
    });

    it('allows at most 10 photos, none on closed jobs, and hides them from others', async () => {
      const j = await job({ mechanicIds: [mech.staffId] });
      for (let i = 0; i < 10; i++) await addPhoto(owner, j, `${biz}/${j}/p${i}.jpg`);
      await expect(addPhoto(owner, j, `${biz}/${j}/p10.jpg`)).rejects.toThrow(/TOO_MANY_PHOTOS/);
      expect(
        await as(mech.user, 'select id from public.job_photos where job_card_id = $1', [j]),
      ).toHaveLength(10);
      expect(
        await as(mech2.user, 'select id from public.job_photos where job_card_id = $1', [j]),
      ).toEqual([]);
      const closed = await job();
      await as(owner, "select public.cancel_job_card($1, 'left')", [closed]);
      await expect(addPhoto(owner, closed, `${biz}/${closed}/a.jpg`)).rejects.toThrow(/JOB_CLOSED/);
    });

    it('expires photos 90 days after the job closed, and orphan files after 90 days', async () => {
      const j = await job();
      const keep = await job();
      await addPhoto(owner, j, `${biz}/${j}/old.jpg`);
      await addPhoto(owner, keep, `${biz}/${keep}/new.jpg`);
      await db.query(
        "update public.job_cards set status = 'cancelled', cancelled_at = now() - interval '91 days' where id = $1",
        [j],
      );
      await db.query(
        "insert into storage.objects (bucket_id, name, created_at) values ('job-photos', $1, now() - interval '91 days')",
        [`${biz}/orphan/z.jpg`],
      );
      const paths = await asService(db, async (tx) =>
        (await rows<{ p: string }>(tx, 'select public.expired_job_photo_paths(100) as p')).map(
          (r) => r.p,
        ),
      );
      expect(paths).toContain(`${biz}/${j}/old.jpg`);
      expect(paths).toContain(`${biz}/orphan/z.jpg`);
      expect(paths).not.toContain(`${biz}/${keep}/new.jpg`);
      const marked = await asService(
        db,
        async (tx) =>
          (
            await rows<{ n: number }>(tx, 'select public.mark_job_photos_deleted($1) as n', [paths])
          )[0]!.n,
      );
      expect(marked).toBe(1);
      const [p] = await rows<{ deleted: boolean }>(
        db,
        'select deleted_at is not null as deleted from public.job_photos where path = $1',
        [`${biz}/${j}/old.jpg`],
      );
      expect(p!.deleted).toBe(true);
      await expect(as(owner, 'select public.expired_job_photo_paths(10)')).rejects.toThrow();
    });
  });

  describe('service due', () => {
    // Offsets in days from the business's today.
    const setDue = (v: string, inDays: number, remindedDaysAgo: number | null = null) =>
      db.query(
        `update public.vehicles set next_service_on = public.local_today(business_id) + $2::int,
                reminded_on = case when $3::int is null then null else public.local_today(business_id) - $3::int end
         where id = $1`,
        [v, inDays, remindedDaysAgo],
      );
    const due = async () =>
      (await as<{ id: string }>(manager, 'select id from public.service_due($1)', [biz])).map(
        (r) => r.id,
      );

    it('lists cars due within 7 days or up to 60 days late, not reminded in the last 7 days', async () => {
      const soon = await vehicle();
      const late = await vehicle();
      const tooLate = await vehicle();
      const far = await vehicle();
      const remindedRecently = await vehicle();
      const remindedLongAgo = await vehicle();
      const archived = await vehicle();
      await setDue(soon, 5);
      await setDue(late, -30);
      await setDue(tooLate, -61);
      await setDue(far, 8);
      await setDue(remindedRecently, 0, 3);
      await setDue(remindedLongAgo, 0, 8);
      await setDue(archived, 1);
      await as(owner, 'select public.set_vehicle_active($1, false)', [archived]);
      const ids = await due();
      expect(ids).toEqual(expect.arrayContaining([soon, late, remindedLongAgo]));
      for (const v of [tooLate, far, remindedRecently, archived]) expect(ids).not.toContain(v);
      const [row] = await as<Record<string, unknown>>(
        manager,
        'select reg_no, customer_name, customer_phone from public.service_due($1) where id = $2',
        [biz, soon],
      );
      expect(row).toMatchObject({ customer_name: 'Asha', customer_phone: '9876543210' });
    });

    it('marks a car reminded so it drops off the list, owner/manager only', async () => {
      const v = await vehicle();
      await setDue(v, 2);
      expect(await due()).toContain(v);
      await expect(as(mech.user, 'select public.mark_vehicle_reminded($1)', [v])).rejects.toThrow(
        /NOT_ALLOWED/,
      );
      await as(manager, 'select public.mark_vehicle_reminded($1)', [v]);
      expect(await due()).not.toContain(v);
      await expect(as(mech.user, 'select id from public.service_due($1)', [biz])).rejects.toThrow(
        /NOT_ALLOWED/,
      );
    });
  });
});
