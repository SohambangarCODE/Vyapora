import { beforeAll, describe, expect, it } from 'vitest';
import { createBatch, createStudent, enrol, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('tuition batch attendance and dashboard', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let teacher: { user: string; staffId: string };
  let teacher2: { user: string; staffId: string };
  let today: string;
  let yesterday: string;
  let lastWeek: string;
  let tomorrow: string;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'attowner', 'tuition'));
    teacher = await joinedWorker(db, owner, biz, 'attteacher');
    teacher2 = await joinedWorker(db, owner, biz, 'attteacher2');
    const [d] = await rows<Record<string, string>>(
      db,
      `select public.local_today($1)::text as t, (public.local_today($1) - 1)::text as y,
              (public.local_today($1) - 7)::text as w, (public.local_today($1) + 1)::text as n`,
      [biz],
    );
    ({ t: today, y: yesterday, w: lastWeek, n: tomorrow } = d as Record<string, string>);
  });

  const as = <T>(user: string, sql: string, params: unknown[] = []) =>
    asUser(db, user, (tx) => rows<T>(tx, sql, params));
  /** A batch taught by `teacher` meeting every day, with three students enrolled from last week. */
  const setup = async () => {
    const b = await asUser(db, owner, (tx) =>
      createBatch(tx, biz, { teacherStaffId: teacher.staffId }),
    );
    const students: string[] = [];
    for (const name of ['Asha', 'Bala', 'Chetan']) {
      const s = await asUser(db, owner, (tx) => createStudent(tx, biz, { name }));
      await asUser(db, owner, (tx) => enrol(tx, s, b, { startsOn: lastWeek }));
      students.push(s);
    }
    return { b, students };
  };
  const mark = (user: string, b: string, date: string, absent: string[]) =>
    as(user, 'select public.mark_batch_attendance($1, $2::date, $3::uuid[])', [b, date, absent]);
  const marks = (b: string, date: string) =>
    rows<{ present: boolean }>(
      db,
      `select a.present from public.student_attendance a join public.class_sessions s on s.id = a.session_id
       join public.students st on st.id = a.student_id where s.batch_id = $1 and s.on_date = $2 order by st.name`,
      [b, date],
    ).then((r) => r.map((x) => x.present));

  it('marks everyone present except the absentees, and re-marking replaces', async () => {
    const { b, students } = await setup();
    await mark(teacher.user, b, today, [students[1]!]);
    expect(await marks(b, today)).toEqual([true, false, true]);
    await mark(teacher.user, b, today, []);
    expect(await marks(b, today)).toEqual([true, true, true]);
  });

  it('gives the teacher the roster with that day’s marks and no money', async () => {
    const { b, students } = await setup();
    await mark(teacher.user, b, today, [students[0]!]);
    const [r] = await as<{ r: Array<Record<string, unknown>> }>(
      teacher.user,
      'select public.batch_roster($1, $2::date) as r',
      [b, today],
    );
    expect(r!.r.map((x) => [x.name, x.present])).toEqual([
      ['Asha', false],
      ['Bala', true],
      ['Chetan', true],
    ]);
    expect(Object.keys(r!.r[0]!).sort()).toEqual([
      'class_label',
      'guardian_name',
      'guardian_phone',
      'name',
      'present',
      'student_id',
    ]);
  });

  it('lets a teacher mark only their own batch, today or yesterday', async () => {
    const { b } = await setup();
    await expect(mark(teacher.user, b, yesterday, [])).resolves.toBeTruthy();
    await expect(mark(teacher.user, b, lastWeek, [])).rejects.toThrow(/DATE_TOO_OLD/);
    await expect(mark(owner, b, lastWeek, [])).resolves.toBeTruthy();
    await expect(mark(teacher2.user, b, today, [])).rejects.toThrow(/NOT_ALLOWED/);
    await expect(as(teacher2.user, 'select public.batch_roster($1, null)', [b])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
    await expect(mark(owner, b, tomorrow, [])).rejects.toThrow(/DATE_IN_FUTURE/);
  });

  it('refuses absentees not in the batch and empty batches', async () => {
    const { b } = await setup();
    const stranger = await asUser(db, owner, (tx) => createStudent(tx, biz));
    await expect(mark(owner, b, today, [stranger])).rejects.toThrow(/NOT_ALLOWED/);
    const empty = await asUser(db, owner, (tx) => createBatch(tx, biz));
    await expect(mark(owner, empty, today, [])).rejects.toThrow(/NO_STUDENTS/);
  });

  it("lists a teacher's batches for the day", async () => {
    const { b, students } = await setup();
    await mark(teacher.user, b, today, [students[2]!]);
    const [r] = await as<{ r: Array<Record<string, unknown>> }>(
      teacher.user,
      'select public.my_batches($1, $2::date) as r',
      [biz, today],
    );
    expect(r!.r.find((x) => x.id === b)).toMatchObject({ students: 3, marked: true, absent: 1 });
    const [r2] = await as<{ r: unknown[] }>(
      teacher2.user,
      'select public.my_batches($1, $2::date) as r',
      [biz, today],
    );
    expect(r2!.r).toEqual([]);
  });

  it('gives the owner today’s numbers', async () => {
    const fresh = await ownerWithBusiness(db, 'attfresh', 'tuition');
    const b = await asUser(db, fresh.owner, (tx) =>
      createBatch(tx, fresh.biz, { monthlyFee: 1000 }),
    );
    const s = await asUser(db, fresh.owner, (tx) => createStudent(tx, fresh.biz));
    await asUser(db, fresh.owner, (tx) => enrol(tx, s, b, { startsOn: lastWeek, amount: 1000 }));
    const today0 = async () =>
      (
        await as<{ t: Record<string, unknown> }>(
          fresh.owner,
          'select public.tuition_today($1, null) as t',
          [fresh.biz],
        )
      )[0]!.t;
    const t = await today0();
    expect(t).toMatchObject({ unmarked: 1, students: 1, collected_month: 0 });
    expect(Number(t.due_total)).toBeGreaterThanOrEqual(0);
    await as(fresh.owner, `select public.collect_fee($1, $2, 100, 'upi', null, null, null)`, [
      fresh.biz,
      s,
    ]).catch(() => undefined);
    await mark(fresh.owner, b, today, []);
    expect(await today0()).toMatchObject({ unmarked: 0 });
    await expect(as(teacher.user, 'select public.tuition_today($1, null)', [biz])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
  });
});
