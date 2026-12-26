import { beforeAll, describe, expect, it } from 'vitest';
import {
  addManager,
  createBatch,
  createStudent,
  enrol,
  joinedWorker,
  ownerWithBusiness,
} from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('tuition students, batches, enrolments and dues', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let manager: string;
  let teacher: { user: string; staffId: string };
  let other: { owner: string; biz: string };
  let today: string;
  let monthStart: string;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'tuowner', 'tuition'));
    manager = (await addManager(db, biz, 'tumgr')).user;
    teacher = await joinedWorker(db, owner, biz, 'tuteacher');
    other = await ownerWithBusiness(db, 'tuother', 'tuition');
    const [d] = await rows<{ today: string; m: string }>(
      db,
      `select public.local_today($1)::text as today, date_trunc('month', public.local_today($1))::date::text as m`,
      [biz],
    );
    today = d!.today;
    monthStart = d!.m;
  });

  const as = <T>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, (tx) => rows<T>(tx, sql, params));
  const student = (input = {}, user = owner) =>
    asUser(db, user, (tx) => createStudent(tx, biz, input));
  const batch = (input = {}, user = owner) => asUser(db, user, (tx) => createBatch(tx, biz, input));
  const join = (s: string, b: string, input = {}, user = owner) =>
    asUser(db, user, (tx) => enrol(tx, s, b, input));
  const sync = () => as(owner, 'select public.sync_fee_dues($1)', [biz]);
  const dues = (enrollmentId: string) =>
    rows<{ period: string; due_on: string; amount: string; paid: string }>(
      db,
      `select period::text, due_on::text, amount::text, paid::text from public.fee_dues
       where enrollment_id = $1 order by period`,
      [enrollmentId],
    );
  const monthsAgo = (n: number) =>
    rows<{ d: string }>(db, `select ($1::date - make_interval(months => $2))::date::text as d`, [
      monthStart,
      n,
    ]).then((r) => r[0]!.d);

  describe('students', () => {
    it('saves a student, tidying the phone, and edits it', async () => {
      const id = await student({ name: '  Aarav Shah ', guardianPhone: '98220 12345' });
      const [s] = await rows<Record<string, unknown>>(
        db,
        'select name, guardian_phone, joined_on::text from public.students where id = $1',
        [id],
      );
      expect(s).toEqual({ name: 'Aarav Shah', guardian_phone: '9822012345', joined_on: today });
      await as(
        owner,
        `select public.save_student($1, $2, 'Aarav S', '11th', null, null, null, null, null)`,
        [biz, id],
      );
      const [e] = await rows<Record<string, unknown>>(
        db,
        'select name, class_label, guardian_phone from public.students where id = $1',
        [id],
      );
      expect(e).toEqual({ name: 'Aarav S', class_label: '11th', guardian_phone: null });
    });

    it('refuses bad names and phones', async () => {
      await expect(student({ name: 'A' })).rejects.toThrow(/INVALID_NAME/);
      await expect(student({ guardianPhone: '12345' })).rejects.toThrow(/PHONE_INVALID/);
    });

    it('lets owners and managers in, nobody else', async () => {
      await expect(student({}, manager)).resolves.toBeTruthy();
      await expect(student({}, teacher.user)).rejects.toThrow(/NOT_ALLOWED/);
      await expect(student({}, other.owner)).rejects.toThrow(/NOT_ALLOWED/);
      expect(
        await as(teacher.user, 'select id from public.students where business_id = $1', [biz]),
      ).toEqual([]);
    });
  });

  describe('batches', () => {
    it('saves a batch with sorted unique days and a teacher', async () => {
      const id = await batch({ days: [5, 1, 3, 1], teacherStaffId: teacher.staffId });
      const [b] = await rows<{ days: number[]; teacher_name: string; enrolled: number }>(
        db,
        'select days, teacher_name, enrolled from public.batch_list where id = $1',
        [id],
      );
      expect(b).toEqual({ days: [1, 3, 5], teacher_name: 'tuteacher', enrolled: 0 });
    });

    it('refuses bad batches', async () => {
      await expect(batch({ days: [] })).rejects.toThrow(/DAYS_REQUIRED/);
      await expect(batch({ days: [7] })).rejects.toThrow(/DAYS_REQUIRED/);
      await expect(batch({ start: '18:00', end: '17:00' })).rejects.toThrow(/INVALID_RANGE/);
      await expect(batch({ capacity: 0 })).rejects.toThrow(/INVALID_CAPACITY/);
      await expect(batch({ monthlyFee: -1 })).rejects.toThrow(/INVALID_AMOUNT/);
      const otherStaff = (await joinedWorker(db, other.owner, other.biz, 'tuotherteacher')).staffId;
      await expect(batch({ teacherStaffId: otherStaff })).rejects.toThrow(/NOT_ALLOWED/);
    });

    it("can't be archived while students are in it", async () => {
      const b = await batch();
      const e = await join(await student(), b);
      await expect(as(owner, 'select public.set_batch_active($1, false)', [b])).rejects.toThrow(
        /BATCH_HAS_STUDENTS/,
      );
      await as(owner, 'select public.end_enrollment($1, $2::date)', [e, today]);
      // Still counts on the leaving day itself.
      await expect(as(owner, 'select public.set_batch_active($1, false)', [b])).rejects.toThrow(
        /BATCH_HAS_STUDENTS/,
      );
    });
  });

  describe('enrolment', () => {
    it('creates monthly dues from the start month to this month, once', async () => {
      const start = await monthsAgo(2);
      const e = await join(await student(), await batch(), { startsOn: start, amount: 1200 });
      expect(await dues(e)).toEqual([]);
      await sync();
      await sync();
      const d = await dues(e);
      expect(d.map((x) => x.period)).toEqual([start, await monthsAgo(1), monthStart]);
      expect(d.every((x) => x.amount === '1200.00')).toBe(true);
      expect(d[0]!.due_on).toBe(start.slice(0, 8) + '10');
      const [s] = await rows<{ balance_due: string }>(
        db,
        'select balance_due::text from public.student_list where id = (select student_id from public.enrollments where id = $1)',
        [e],
      );
      expect(Number(s!.balance_due)).toBeGreaterThanOrEqual(2400);
    });

    it('dues a mid-month joiner on the joining day', async () => {
      const start = (await monthsAgo(1)).slice(0, 8) + '20';
      const e = await join(await student(), await batch(), { startsOn: start });
      await sync();
      expect((await dues(e))[0]!.due_on).toBe(start);
    });

    it('splits a course fee into instalments, the last taking the remainder', async () => {
      const e = await join(await student(), await batch(), {
        plan: 'course',
        amount: 1000,
        instalments: 3,
        startsOn: monthStart,
      });
      expect((await dues(e)).map((d) => d.amount)).toEqual(['333.33', '333.33', '333.34']);
      await sync();
      expect(await dues(e)).toHaveLength(3);
    });

    it('creates no dues on the free plan', async () => {
      const e = await join(await student(), await batch(), {
        plan: 'free',
        amount: 500,
        startsOn: await monthsAgo(1),
      });
      await sync();
      expect(await dues(e)).toEqual([]);
    });

    it('refuses duplicates, full batches and bad plans', async () => {
      const s = await student();
      const b = await batch({ capacity: 1 });
      await join(s, b);
      await expect(join(s, b)).rejects.toThrow(/ALREADY_ENROLLED/);
      await expect(join(await student(), b)).rejects.toThrow(/BATCH_FULL/);
      const b2 = await batch();
      await expect(join(s, b2, { plan: 'weekly' })).rejects.toThrow(/INVALID_FEE_PLAN/);
      await expect(join(s, b2, { plan: 'course', amount: 1000, instalments: 0 })).rejects.toThrow(
        /INVALID_INSTALMENTS/,
      );
      await expect(join(s, b2, { plan: 'course', amount: 0, instalments: 2 })).rejects.toThrow(
        /INVALID_AMOUNT/,
      );
    });

    it('refuses archived students and other businesses', async () => {
      const s = await student();
      await as(owner, 'select public.set_student_active($1, false)', [s]);
      await expect(join(s, await batch())).rejects.toThrow(/STUDENT_ARCHIVED/);
      await expect(join(await student(), await batch(), {}, other.owner)).rejects.toThrow(
        /NOT_ALLOWED/,
      );
    });
  });

  describe('leaving and adjusting', () => {
    it('drops unpaid instalments after the leaving month and stops monthly dues', async () => {
      const s = await student();
      const course = await join(s, await batch(), {
        plan: 'course',
        amount: 3000,
        instalments: 3,
        startsOn: monthStart,
      });
      await as(owner, 'select public.end_enrollment($1, $2::date)', [course, today]);
      expect(await dues(course)).toHaveLength(1);
      await expect(
        as(owner, 'select public.end_enrollment($1, $2::date)', [course, today]),
      ).rejects.toThrow(/ALREADY_ENDED/);

      const start = await monthsAgo(2);
      const monthly = await join(s, await batch(), { startsOn: start });
      await as(owner, 'select public.end_enrollment($1, $2::date)', [monthly, start]);
      await sync();
      expect(await dues(monthly)).toHaveLength(1);
    });

    it('ends open enrolments when a student is archived', async () => {
      const s = await student();
      const e = await join(s, await batch());
      await as(owner, 'select public.set_student_active($1, false)', [s]);
      const [r] = await rows<{ ends_on: string }>(
        db,
        'select ends_on::text from public.enrollments where id = $1',
        [e],
      );
      expect(r!.ends_on).toBe(today);
    });

    it('adjusts a due with a reason, never below what is paid', async () => {
      const e = await join(await student(), await batch(), {
        plan: 'course',
        amount: 900,
        instalments: 1,
        startsOn: monthStart,
      });
      const [d] = await rows<{ id: string }>(
        db,
        'select id from public.fee_dues where enrollment_id = $1',
        [e],
      );
      await expect(
        as(owner, 'select public.adjust_fee_due($1, 500, null)', [d!.id]),
      ).rejects.toThrow(/NOTE_REQUIRED/);
      await as(owner, `select public.adjust_fee_due($1, 500, 'sibling discount')`, [d!.id]);
      expect((await dues(e))[0]!.amount).toBe('500.00');
      await db.query('update public.fee_dues set paid = 200 where id = $1', [d!.id]);
      await expect(
        as(owner, `select public.adjust_fee_due($1, 100, 'x')`, [d!.id]),
      ).rejects.toThrow(/BELOW_PAID/);
      await expect(
        as(teacher.user, `select public.adjust_fee_due($1, 300, 'x')`, [d!.id]),
      ).rejects.toThrow(/NOT_ALLOWED/);
    });

    it('saves the fee due day', async () => {
      await expect(as(owner, 'select public.save_tuition_settings($1, 29)', [biz])).rejects.toThrow(
        /INVALID_DUE_DAY/,
      );
      await as(owner, 'select public.save_tuition_settings($1, 5)', [biz]);
      const e = await join(await student(), await batch(), { startsOn: await monthsAgo(1) });
      await sync();
      expect((await dues(e))[0]!.due_on.slice(8)).toBe('05');
      await as(owner, 'select public.save_tuition_settings($1, 10)', [biz]);
    });
  });

  it('refuses when the tuition module is off', async () => {
    const g = await ownerWithBusiness(db, 'tugeneric', 'generic');
    await expect(asUser(db, g.owner, (tx) => createStudent(tx, g.biz))).rejects.toThrow(
      /MODULE_DISABLED/,
    );
  });
});
