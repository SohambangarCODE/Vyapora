import { beforeAll, describe, expect, it } from 'vitest';
import { addMember, createStaff, joinedWorker, ownerWithBusiness } from './fixtures';
import { asUser, createTestDb, createUser, rows, type Db, type Tx } from './harness';

const createInvite = async (tx: Tx, staffId: string, role = 'staff') =>
  (await rows<{ code: string }>(tx, 'select public.create_invite($1, $2::public.member_role) as code', [staffId, role]))[0]!.code;
const acceptInvite = async (tx: Tx, code: string) =>
  (await rows<{ biz: string | null }>(tx, 'select public.accept_invite($1) as biz', [code]))[0]!.biz;

describe('invites and joining', () => {
  let db: Db;
  let owner: string;
  let biz: string;

  beforeAll(async () => {
    db = await createTestDb();
    ({ owner, biz } = await ownerWithBusiness(db, 'inviteowner'));
  });

  const newStaff = (name = 'Invitee') => asUser(db, owner, (tx) => createStaff(tx, biz, { name }));

  it('owner creates a 6-character code from the allowed alphabet', async () => {
    const code = await asUser(db, owner, async (tx) => createInvite(tx, await createStaff(tx, biz, { name: 'Coded' })));
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  });

  it('creating a new invite for the same staff replaces the old code', async () => {
    const staffId = await newStaff('Replaced');
    const first = await asUser(db, owner, (tx) => createInvite(tx, staffId));
    const second = await asUser(db, owner, (tx) => createInvite(tx, staffId));
    const codes = await rows<{ code: string }>(db, 'select code from public.invites where staff_id = $1 and used_at is null', [staffId]);
    expect(codes.map((c) => c.code)).toEqual([second]);
    expect(first).not.toBe(second);
  });

  it('a worker joins with the code typed in lowercase with spaces', async () => {
    const staffId = await newStaff('Joiner');
    const code = await asUser(db, owner, (tx) => createInvite(tx, staffId));
    const worker = await createUser(db, 'joiner@test.dev');
    const typed = ` ${code.slice(0, 3).toLowerCase()} ${code.slice(3).toLowerCase()} `;
    expect(await asUser(db, worker, (tx) => acceptInvite(tx, typed))).toBe(biz);
    const [m] = await rows<{ role: string; status: string; staff_id: string }>(db,
      'select role, status, staff_id from public.memberships where business_id = $1 and user_id = $2', [biz, worker]);
    expect(m).toEqual({ role: 'staff', status: 'active', staff_id: staffId });
    expect((await rows<{ user_id: string }>(db, 'select user_id from public.staff where id = $1', [staffId]))[0]!.user_id).toBe(worker);
    const [inv] = await rows<{ used_at: string | null; used_by: string }>(db, 'select used_at, used_by from public.invites where staff_id = $1', [staffId]);
    expect(inv!.used_at).not.toBeNull();
    expect(inv!.used_by).toBe(worker);
  });

  it('an invite for a manager makes the joiner a manager', async () => {
    const staffId = await newStaff('Future Manager');
    const code = await asUser(db, owner, (tx) => createInvite(tx, staffId, 'manager'));
    const user = await createUser(db, 'futuremgr@test.dev');
    await asUser(db, user, (tx) => acceptInvite(tx, code));
    const [m] = await rows<{ role: string }>(db, 'select role from public.memberships where business_id = $1 and user_id = $2', [biz, user]);
    expect(m!.role).toBe('manager');
  });

  it('a used code returns null for the next person', async () => {
    const code = await asUser(db, owner, async (tx) => createInvite(tx, await createStaff(tx, biz, { name: 'Once Only' })));
    await asUser(db, await createUser(db, 'first@test.dev'), (tx) => acceptInvite(tx, code));
    expect(await asUser(db, await createUser(db, 'second@test.dev'), (tx) => acceptInvite(tx, code))).toBeNull();
  });

  it('an expired code returns null', async () => {
    const staffId = await newStaff('Expired');
    const code = await asUser(db, owner, (tx) => createInvite(tx, staffId));
    await db.query("update public.invites set expires_at = now() - interval '1 minute' where staff_id = $1", [staffId]);
    expect(await asUser(db, await createUser(db, 'late@test.dev'), (tx) => acceptInvite(tx, code))).toBeNull();
  });

  it('after 10 wrong codes in an hour even a valid code is throttled', async () => {
    const code = await asUser(db, owner, async (tx) => createInvite(tx, await createStaff(tx, biz, { name: 'Guarded' })));
    const guesser = await createUser(db, 'guesser@test.dev');
    for (let i = 0; i < 10; i++) {
      expect(await asUser(db, guesser, (tx) => acceptInvite(tx, 'ZZZZZZ'))).toBeNull();
    }
    await expect(asUser(db, guesser, (tx) => acceptInvite(tx, code))).rejects.toThrow('INVITE_TOO_MANY_ATTEMPTS');
  });

  it('a user who is already a member gets ALREADY_MEMBER and the invite stays unused', async () => {
    const { user } = await joinedWorker(db, owner, biz, 'already');
    const staffId = await newStaff('Second Record');
    const code = await asUser(db, owner, (tx) => createInvite(tx, staffId));
    await expect(asUser(db, user, (tx) => acceptInvite(tx, code))).rejects.toThrow('ALREADY_MEMBER');
    expect((await rows<{ used_at: string | null }>(db, 'select used_at from public.invites where staff_id = $1', [staffId]))[0]!.used_at).toBeNull();
  });

  it('a removed worker can rejoin with a new invite', async () => {
    const { user, staffId } = await joinedWorker(db, owner, biz, 'rejoiner');
    await asUser(db, owner, (tx) => tx.query('select public.set_staff_active($1, false)', [staffId]));
    const newRecord = await newStaff('Rejoiner Again');
    const code = await asUser(db, owner, (tx) => createInvite(tx, newRecord));
    expect(await asUser(db, user, (tx) => acceptInvite(tx, code))).toBe(biz);
    const [m] = await rows<{ status: string; staff_id: string }>(db, 'select status, staff_id from public.memberships where business_id = $1 and user_id = $2', [biz, user]);
    expect(m).toEqual({ status: 'active', staff_id: newRecord });
  });

  it('only the owner can create invites', async () => {
    const manager = await createUser(db, 'invmgr@test.dev');
    await addMember(db, biz, manager, 'manager');
    const staffId = await newStaff('Not Yours');
    await expect(asUser(db, manager, (tx) => createInvite(tx, staffId))).rejects.toThrow('NOT_ALLOWED');
  });

  it('inviting a staff member who already joined fails', async () => {
    const { staffId } = await joinedWorker(db, owner, biz, 'joinedalready');
    await expect(asUser(db, owner, (tx) => createInvite(tx, staffId))).rejects.toThrow('STAFF_ALREADY_JOINED');
  });

  it("owner changes a member's role and it is audited; managers and the owner membership are refused", async () => {
    const { user } = await joinedWorker(db, owner, biz, 'promoted');
    const membershipId = (await rows<{ id: string }>(db, 'select id from public.memberships where business_id = $1 and user_id = $2', [biz, user]))[0]!.id;
    await asUser(db, owner, (tx) => tx.query("select public.set_member_role($1, 'manager')", [membershipId]));
    expect((await rows<{ role: string }>(db, 'select role from public.memberships where id = $1', [membershipId]))[0]!.role).toBe('manager');
    expect(await rows(db, "select 1 from public.audit_log where entity_id = $1 and action = 'member.role_changed'", [membershipId])).toHaveLength(1);

    await expect(asUser(db, user, (tx) => tx.query("select public.set_member_role($1, 'staff')", [membershipId]))).rejects.toThrow('NOT_ALLOWED');
    const ownerMembership = (await rows<{ id: string }>(db, "select id from public.memberships where business_id = $1 and role = 'owner'", [biz]))[0]!.id;
    await expect(asUser(db, owner, (tx) => tx.query("select public.set_member_role($1, 'staff')", [ownerMembership]))).rejects.toThrow('NOT_ALLOWED');
  });

  it('deactivating staff deletes their unused invite', async () => {
    const staffId = await newStaff('Never Joined');
    await asUser(db, owner, (tx) => createInvite(tx, staffId));
    await asUser(db, owner, (tx) => tx.query('select public.set_staff_active($1, false)', [staffId]));
    expect(await rows(db, 'select 1 from public.invites where staff_id = $1', [staffId])).toEqual([]);
  });

  it('the owner can read invites; staff and managers cannot', async () => {
    const staffId = await newStaff('Visible');
    await asUser(db, owner, (tx) => createInvite(tx, staffId));
    expect(await asUser(db, owner, (tx) => rows(tx, 'select 1 from public.invites where staff_id = $1', [staffId]))).toHaveLength(1);
    const manager = await createUser(db, 'peeker@test.dev');
    await addMember(db, biz, manager, 'manager');
    expect(await asUser(db, manager, (tx) => rows(tx, 'select 1 from public.invites'))).toEqual([]);
  });
});
