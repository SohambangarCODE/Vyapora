import { describe, expect, it } from 'vitest';
import { createTestDb, createUser, rows } from './harness';

describe('test harness', () => {
  it('uses real Postgres when DB_TEST_URL is set, PGlite otherwise', async () => {
    const db = await createTestDb();
    expect(db.driver).toBe(process.env.DB_TEST_URL ? 'pg' : 'pglite');
  });

  it('gives every created user a unique email so suites can rerun on a shared database', async () => {
    const db = await createTestDb();
    const a = await createUser(db, 'same@test.dev');
    const b = await createUser(db, 'same@test.dev');
    const emails = await rows<{ email: string }>(db, 'select email from auth.users where id in ($1, $2)', [a, b]);
    expect(new Set(emails.map((e) => e.email)).size).toBe(2);
  });
});
