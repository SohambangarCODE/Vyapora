import { beforeAll, describe, expect, it } from 'vitest';
import { asUser, createTestDb, createUser, rows, type Db } from './harness';

const REQUEST_ID = '11111111-1111-4111-8111-111111111111';
const create = (db: Db, user: string, requestId: string | null) =>
  asUser(db, user, async (tx) =>
    (await rows<{ id: string }>(tx,
      "select public.create_business('Retry Garage', 'workshop', null, null, null, 150, $1::uuid) as id", [requestId]))[0]!.id);

describe('create_business retries', () => {
  let db: Db;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    db = await createTestDb();
    owner = await createUser(db, 'retry@test.dev');
    other = await createUser(db, 'other@test.dev');
  });

  it('retrying with the same request id returns the same business instead of hitting the plan limit', async () => {
    const first = await create(db, owner, REQUEST_ID);
    const second = await create(db, owner, REQUEST_ID);
    expect(second).toBe(first);
    const [{ count }] = await rows<{ count: number }>(db,
      'select count(*)::int as count from public.businesses b join public.organizations o on o.id = b.org_id where o.owner_id = $1', [owner]);
    expect(count).toBe(1);
  });

  it("another user's request id never returns someone else's business", async () => {
    await expect(create(db, other, REQUEST_ID)).rejects.toThrow();
  });
});
