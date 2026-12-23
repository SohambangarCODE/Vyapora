/** Shared setup helpers for Phase 1+ database tests. */
import { asUser, createUser, rows, type Db, type Tx } from './harness';

export const createBusiness = async (tx: Tx, name: string, type = 'generic') =>
  (await rows<{ id: string }>(tx, 'select public.create_business($1, $2::public.business_type) as id', [name, type]))[0]!.id;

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
export async function addMember(db: Db, biz: string, userId: string, role: 'manager' | 'staff', staffId: string | null = null) {
  await db.query('insert into public.memberships (business_id, user_id, role, staff_id) values ($1, $2, $3, $4)', [biz, userId, role, staffId]);
}

/** A worker account linked to a new staff record (as if they joined with an invite). */
export async function joinedWorker(db: Db, owner: string, biz: string, label = 'worker', role: 'manager' | 'staff' = 'staff') {
  const user = await createUser(db, `${label}@test.dev`, { full_name: label });
  const staffId = await asUser(db, owner, (tx) => createStaff(tx, biz, { name: label }));
  await db.query('update public.staff set user_id = $1 where id = $2', [user, staffId]);
  await addMember(db, biz, user, role, staffId);
  return { user, staffId };
}
