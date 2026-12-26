import { computePayroll, type PayrollInputs } from '@vyapora/payroll';
/** Shared setup helpers for Phase 1+ database tests. */
import { asUser, createUser, rows, type Db, type Tx } from './harness';

export const createBusiness = async (tx: Tx, name: string, type = 'generic') =>
  (
    await rows<{ id: string }>(
      tx,
      'select public.create_business($1, $2::public.business_type) as id',
      [name, type],
    )
  )[0]!.id;

/** A new owner with one business (Pro trial). */
export async function ownerWithBusiness(db: Db, label = 'owner', type = 'generic') {
  const owner = await createUser(db, `${label}@test.dev`, { full_name: label });
  const biz = await asUser(db, owner, (tx) => createBusiness(tx, `${label} shop`, type));
  return { owner, biz };
}

export interface StaffInput {
  name?: string;
  phone?: string | null;
  designation?: string | null;
  joinDate?: string | null;
  shiftId?: string | null;
  payType?: 'monthly' | 'daily' | 'hourly';
  baseRate?: number;
  otRate?: number | null;
  commissionPct?: number | null;
}

/** Calls create_staff as the current user of `tx`. */
export async function createStaff(tx: Tx, biz: string, input: StaffInput = {}): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    `select public.create_staff($1, $2, $3, $4, $5::date, $6::uuid, $7::public.pay_type, $8, $9, $10) as id`,
    [
      biz,
      input.name ?? 'Ravi Kumar',
      input.phone ?? null,
      input.designation ?? null,
      input.joinDate ?? null,
      input.shiftId ?? null,
      input.payType ?? 'monthly',
      input.baseRate ?? 15000,
      input.otRate ?? null,
      input.commissionPct ?? null,
    ],
  );
  return r!.id;
}

/** Inserts an active membership directly (as superuser). */
export async function addMember(
  db: Db,
  biz: string,
  userId: string,
  role: 'manager' | 'staff',
  staffId: string | null = null,
) {
  await db.query(
    'insert into public.memberships (business_id, user_id, role, staff_id) values ($1, $2, $3, $4)',
    [biz, userId, role, staffId],
  );
}

/** A worker account linked to a new staff record (as if they joined with an invite). */
export async function joinedWorker(
  db: Db,
  owner: string,
  biz: string,
  label = 'worker',
  role: 'manager' | 'staff' = 'staff',
) {
  const user = await createUser(db, `${label}@test.dev`, { full_name: label });
  const staffId = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: label }));
  await db.query('update public.staff set user_id = $1 where id = $2', [user, staffId]);
  await addMember(db, biz, user, role, staffId);
  return { user, staffId };
}

/** A manager account in the business (no staff record). Returns the user and membership ids. */
export async function addManager(db: Db, biz: string, label = 'manager') {
  const user = await createUser(db, `${label}@test.dev`, { full_name: label });
  const [m] = await rows<{ id: string }>(
    db,
    "insert into public.memberships (business_id, user_id, role) values ($1, $2, 'manager') returning id",
    [biz, user],
  );
  return { user, membershipId: m!.id };
}

/** A manager the owner has given payroll access. */
export async function managerWithPayroll(db: Db, owner: string, biz: string, label = 'paymanager') {
  const mgr = await addManager(db, biz, label);
  await asUser(db, owner, (tx) =>
    tx.query('select public.set_payroll_access($1, true)', [mgr.membershipId]),
  );
  return mgr;
}

export interface AdvanceInput {
  amount?: number;
  givenOn?: string;
  paidVia?: 'cash' | 'upi' | 'bank';
  note?: string | null;
  mode?: 'full' | 'instalment' | 'manual';
  instalment?: number | null;
  startMonth?: string | null;
}

/** Calls record_advance as the current user of `tx`. */
export async function recordAdvance(
  tx: Tx,
  staffId: string,
  a: AdvanceInput = {},
): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    `select public.record_advance($1, $2, $3::date, $4::public.advance_paid_via, $5, $6::public.recovery_mode, $7, $8::date) as id`,
    [
      staffId,
      a.amount ?? 5000,
      a.givenOn ?? '2026-01-10',
      a.paidVia ?? 'cash',
      a.note ?? null,
      a.mode ?? 'full',
      a.instalment ?? null,
      a.startMonth ?? null,
    ],
  );
  return r!.id;
}

/** Works out a month the way the app does (inputs → engine → save) and finalizes it. Returns the run id. */
export async function finalizeMonth(
  db: Db,
  user: string,
  biz: string,
  month: string,
): Promise<string> {
  return asUser(db, user, async (tx) => {
    const [r] = await rows<{ i: PayrollInputs & { fingerprint: string } }>(
      tx,
      'select public.payroll_inputs($1, $2::date) as i',
      [biz, month],
    );
    const drafts = computePayroll(r!.i).map((d) => ({
      staffId: d.staffId,
      lines: d.lines,
      days: d.days,
    }));
    const [run] = await rows<{ id: string }>(
      tx,
      'select public.save_payroll_draft($1, $2::date, $3::jsonb, $4) as id',
      [biz, month, JSON.stringify(drafts), r!.i.fingerprint],
    );
    await tx.query('select public.finalize_payroll($1)', [run!.id]);
    return run!.id;
  });
}

export interface ItemInput {
  name?: string;
  categoryId?: string | null;
  unit?: string;
  sku?: string | null;
  costPrice?: number | null;
  salePrice?: number | null;
  reorderLevel?: number;
  openingQty?: number | null;
}

/** Calls save_item (create) as the current user of `tx`. */
export async function createItem(tx: Tx, biz: string, input: ItemInput = {}): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.save_item($1, null, $2, $3::uuid, $4::public.stock_unit, $5, $6, $7, $8, $9) as id',
    [
      biz,
      input.name ?? 'Brake pad',
      input.categoryId ?? null,
      input.unit ?? 'pcs',
      input.sku ?? null,
      input.costPrice ?? null,
      input.salePrice ?? null,
      input.reorderLevel ?? 0,
      input.openingQty ?? null,
    ],
  );
  return r!.id;
}

/** Calls save_customer (create) as the current user of `tx`. */
export async function createCustomer(
  tx: Tx,
  biz: string,
  input: { name?: string; phone?: string | null } = {},
): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.save_customer($1, null, $2, $3, null, null, null) as id',
    [biz, input.name ?? 'Asha Patil', input.phone ?? null],
  );
  return r!.id;
}

export interface InvoiceLineInput {
  item_id?: string | null;
  description?: string | null;
  unit?: string | null;
  hsn?: string | null;
  qty: number;
  rate: number;
  discount: number;
  gst_rate: number;
}
export interface InvoiceInput {
  customerId?: string | null;
  date?: string | null;
  pricesIncludeGst?: boolean;
  note?: string | null;
  lines?: InvoiceLineInput[];
  paymentMode?: 'full' | 'part' | 'none';
  paymentAmount?: number | null;
  paymentMethod?: string;
}

/** Calls create_invoice as the current user of `tx`. Defaults: walk-in, today, one ₹100 text line, paid in cash. */
export async function createInvoice(
  tx: Tx,
  biz: string,
  input: InvoiceInput = {},
): Promise<string> {
  const lines = input.lines ?? [
    { description: 'Labour', qty: 1, rate: 100, discount: 0, gst_rate: 0 },
  ];
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.create_invoice($1, $2::uuid, $3::date, $4, $5, $6::jsonb, $7, $8, $9) as id',
    [
      biz,
      input.customerId ?? null,
      input.date ?? null,
      input.pricesIncludeGst ?? true,
      input.note ?? null,
      JSON.stringify(lines),
      input.paymentMode ?? 'full',
      input.paymentAmount ?? null,
      input.paymentMethod ?? 'cash',
    ],
  );
  return r!.id;
}

/** Calls save_vehicle (create) as the current user of `tx`. */
export async function createVehicle(
  tx: Tx,
  biz: string,
  customerId: string,
  input: { regNo?: string; make?: string | null; model?: string | null } = {},
): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.save_vehicle($1, null, $2, $3, $4, $5, null, null, null) as id',
    [biz, customerId, input.regNo ?? 'MH12AB1234', input.make ?? 'Maruti', input.model ?? 'Swift'],
  );
  return r!.id;
}

export interface JobInput {
  odometerKm?: number;
  fuelLevel?: number;
  complaint?: string;
  conditionNote?: string | null;
  belongings?: string | null;
  promisedAt?: string | null;
  mechanicIds?: string[];
  reworkOf?: string | null;
  pricesIncludeGst?: boolean;
}

/** Calls create_job_card as the current user of `tx`. */
export async function createJob(
  tx: Tx,
  biz: string,
  vehicleId: string,
  input: JobInput = {},
): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    `select public.create_job_card($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::uuid[], $10::uuid, $11) as id`,
    [
      biz,
      vehicleId,
      input.odometerKm ?? 45000,
      input.fuelLevel ?? 50,
      input.complaint ?? 'Brake noise',
      input.conditionNote ?? null,
      input.belongings ?? null,
      input.promisedAt ?? null,
      input.mechanicIds ?? [],
      input.reworkOf ?? null,
      input.pricesIncludeGst ?? true,
    ],
  );
  return r!.id;
}

export interface JobLineInput {
  kind?: 'part' | 'labour';
  itemId?: string | null;
  description?: string | null;
  unit?: string | null;
  hsn?: string | null;
  qty?: number;
  rate?: number;
  discount?: number;
  gstRate?: number;
}

/** Calls save_job_line (new line) as the current user of `tx`. Default: one labour line of ₹500. */
export async function addJobLine(tx: Tx, jobId: string, input: JobLineInput = {}): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.save_job_line($1, null, $2, $3::uuid, $4, $5, $6, $7, $8, $9, $10) as id',
    [
      jobId,
      input.kind ?? 'labour',
      input.itemId ?? null,
      input.description === undefined ? 'Labour' : input.description,
      input.unit ?? null,
      input.hsn ?? null,
      input.qty ?? 1,
      input.rate ?? 500,
      input.discount ?? 0,
      input.gstRate ?? 0,
    ],
  );
  return r!.id;
}

export interface StudentInput {
  name?: string;
  classLabel?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  joinedOn?: string | null;
}

/** Calls save_student (new) as the current user of `tx`. */
export async function createStudent(
  tx: Tx,
  biz: string,
  input: StudentInput = {},
): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.save_student($1, null, $2, $3, $4, $5, null, $6::date, null) as id',
    [
      biz,
      input.name ?? 'Riya Patil',
      input.classLabel ?? '10th',
      input.guardianName ?? 'Sunil Patil',
      input.guardianPhone === undefined ? '9822012345' : input.guardianPhone,
      input.joinedOn ?? null,
    ],
  );
  return r!.id;
}

export interface BatchInput {
  name?: string;
  subject?: string | null;
  teacherStaffId?: string | null;
  days?: number[];
  start?: string;
  end?: string;
  capacity?: number | null;
  monthlyFee?: number | null;
}

/** Calls save_batch (new) as the current user of `tx`. Meets every day by default. */
export async function createBatch(tx: Tx, biz: string, input: BatchInput = {}): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.save_batch($1, null, $2, $3, $4, $5::smallint[], $6::time, $7::time, $8, $9) as id',
    [
      biz,
      input.name ?? 'Maths 10th',
      input.subject ?? 'Maths',
      input.teacherStaffId ?? null,
      input.days ?? [0, 1, 2, 3, 4, 5, 6],
      input.start ?? '17:00',
      input.end ?? '18:00',
      input.capacity ?? null,
      input.monthlyFee === undefined ? 1500 : input.monthlyFee,
    ],
  );
  return r!.id;
}

export interface EnrolInput {
  startsOn?: string | null;
  plan?: 'monthly' | 'course' | 'free';
  amount?: number;
  instalments?: number | null;
}

/** Calls enroll_student as the current user of `tx`. */
export async function enrol(
  tx: Tx,
  studentId: string,
  batchId: string,
  input: EnrolInput = {},
): Promise<string> {
  const [r] = await rows<{ id: string }>(
    tx,
    'select public.enroll_student($1, $2, $3::date, $4, $5, $6) as id',
    [
      studentId,
      batchId,
      input.startsOn ?? null,
      input.plan ?? 'monthly',
      input.amount ?? 1500,
      input.instalments ?? null,
    ],
  );
  return r!.id;
}
