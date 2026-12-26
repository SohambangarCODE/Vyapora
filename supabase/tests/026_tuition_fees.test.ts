import { beforeAll, describe, expect, it } from 'vitest';
import { createBatch, createStudent, enrol, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, rows, type Db } from './harness';

describe('tuition fee receipts', () => {
  let db: Db;
  let owner: string;
  let biz: string;
  let teacher: string;
  let other: { owner: string; biz: string };
  let today: string;
  let monthStart: string;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'feeowner', 'tuition'));
    teacher = (await joinedWorker(db, owner, biz, 'feeteacher')).user;
    other = await ownerWithBusiness(db, 'feeother', 'tuition');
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
  /** A student with a 3-instalment course (1000 each) whose dues are all due by now. */
  const studentWithDues = async () => {
    const s = await asUser(db, owner, (tx) => createStudent(tx, biz, { name: 'Neha Joshi' }));
    const b = await asUser(db, owner, (tx) => createBatch(tx, biz));
    const [start] = await rows<{ d: string }>(
      db,
      `select ($1::date - interval '2 months')::date::text as d`,
      [monthStart],
    );
    await asUser(db, owner, (tx) =>
      enrol(tx, s, b, { plan: 'course', amount: 3000, instalments: 3, startsOn: start!.d }),
    );
    const dues = await rows<{ id: string }>(
      db,
      'select id from public.fee_dues where student_id = $1 order by period',
      [s],
    );
    return { s, dues: dues.map((d) => d.id) };
  };
  const collect = (
    s: string,
    amount: number,
    dueIds: string[] | null = null,
    user = owner,
    paidOn: string | null = null,
  ) =>
    as<{ id: string }>(
      user,
      `select public.collect_fee($1, $2, $3, 'cash', $4::date, 'thanks', $5::uuid[]) as id`,
      [biz, s, amount, paidOn, dueIds],
    ).then((r) => r[0]!.id);
  const paid = (s: string) =>
    rows<{ paid: string }>(
      db,
      'select paid::text from public.fee_dues where student_id = $1 order by period',
      [s],
    ).then((r) => r.map((x) => x.paid));

  it('pays the oldest dues first and numbers the receipt', async () => {
    const { s } = await studentWithDues();
    const id = await collect(s, 1500);
    expect(await paid(s)).toEqual(['1000.00', '500.00', '0.00']);
    const [r] = await rows<Record<string, unknown>>(
      db,
      'select number, student_name, amount::text, paid_on::text, fy from public.fee_receipts where id = $1',
      [id],
    );
    expect(r!.number).toMatch(/^REC\/\d{4}-\d{2}\/0001$/);
    expect(r).toMatchObject({ student_name: 'Neha Joshi', amount: '1500.00', paid_on: today });
    const lines = await rows(
      db,
      'select amount::text as a from public.fee_receipt_lines where receipt_id = $1 order by amount desc',
      [id],
    );
    expect(lines).toEqual([{ a: '1000.00' }, { a: '500.00' }]);
    const second = await collect(s, 100);
    const [r2] = await rows<{ number: string }>(
      db,
      'select number from public.fee_receipts where id = $1',
      [second],
    );
    expect(r2!.number).toMatch(/\/0002$/);
  });

  it('pays only the chosen dues', async () => {
    const { s, dues } = await studentWithDues();
    await collect(s, 1000, [dues[2]!]);
    expect(await paid(s)).toEqual(['0.00', '0.00', '1000.00']);
  });

  it('refuses over-payment, nothing due, future dates and bad amounts', async () => {
    const { s, dues } = await studentWithDues();
    await expect(collect(s, 3000.01)).rejects.toThrow(/PAYMENT_TOO_LARGE/);
    await expect(collect(s, 1001, [dues[0]!])).rejects.toThrow(/PAYMENT_TOO_LARGE/);
    await expect(collect(s, 0)).rejects.toThrow(/INVALID_AMOUNT/);
    const [tomorrow] = await rows<{ d: string }>(db, `select ($1::date + 1)::text as d`, [today]);
    await expect(collect(s, 10, null, owner, tomorrow!.d)).rejects.toThrow(/DATE_IN_FUTURE/);
    await collect(s, 3000);
    await expect(collect(s, 1)).rejects.toThrow(/NOTHING_DUE/);
  });

  it('refuses staff, other businesses and dues of another student', async () => {
    const { s } = await studentWithDues();
    const b = await studentWithDues();
    await expect(collect(s, 10, null, teacher)).rejects.toThrow(/NOT_ALLOWED/);
    await expect(
      as(other.owner, `select public.collect_fee($1, $2, 10, 'cash', null, null, null)`, [
        other.biz,
        s,
      ]),
    ).rejects.toThrow(/NOT_ALLOWED/);
    await expect(collect(s, 10, [b.dues[0]!])).rejects.toThrow(/NOT_ALLOWED/);
    expect(await as(teacher, 'select id from public.fee_receipts')).toEqual([]);
  });

  it('cancelling a receipt gives back what it paid, once', async () => {
    const { s } = await studentWithDues();
    const id = await collect(s, 1500);
    await expect(as(owner, 'select public.cancel_fee_receipt($1, null)', [id])).rejects.toThrow(
      /NOTE_REQUIRED/,
    );
    await as(owner, `select public.cancel_fee_receipt($1, 'wrong student')`, [id]);
    expect(await paid(s)).toEqual(['0.00', '0.00', '0.00']);
    await expect(as(owner, `select public.cancel_fee_receipt($1, 'again')`, [id])).rejects.toThrow(
      /ALREADY_CANCELLED/,
    );
  });

  it('keeps dues a cancelled receipt touched when the student leaves', async () => {
    const s = await asUser(db, owner, (tx) => createStudent(tx, biz));
    const b = await asUser(db, owner, (tx) => createBatch(tx, biz));
    const e = await asUser(db, owner, (tx) =>
      enrol(tx, s, b, { plan: 'course', amount: 2000, instalments: 2, startsOn: monthStart }),
    );
    const dues = await rows<{ id: string }>(
      db,
      'select id from public.fee_dues where enrollment_id = $1 order by period',
      [e],
    );
    // The second instalment falls due next month; pay it early, then cancel that receipt.
    const r = await collect(s, 1000, [dues[1]!.id]);
    await as(owner, `select public.cancel_fee_receipt($1, 'mistake')`, [r]);
    await as(owner, 'select public.end_enrollment($1, $2::date)', [e, today]);
    expect(
      await rows(db, 'select id from public.fee_dues where enrollment_id = $1', [e]),
    ).toHaveLength(2);
  });

  it('lists students who owe, oldest first, and marks reminders', async () => {
    const { s } = await studentWithDues();
    const list = await as<{ student_id: string; balance: string; dues: number }>(
      owner,
      'select student_id, balance::text, dues from public.fee_dues_list($1)',
      [biz],
    );
    expect(list.find((x) => x.student_id === s)).toEqual({
      student_id: s,
      balance: '3000.00',
      dues: 3,
    });
    await as(owner, 'select public.mark_fee_reminded($1)', [s]);
    const [x] = await as<{ reminded_on: string }>(
      owner,
      'select reminded_on::text from public.fee_dues_list($1) where student_id = $2',
      [biz, s],
    );
    expect(x!.reminded_on).toBe(today);
    await expect(as(teacher, 'select * from public.fee_dues_list($1)', [biz])).rejects.toThrow(
      /NOT_ALLOWED/,
    );
  });
});
