/**
 * Test harness with two drivers:
 *
 * - **pglite** (default): an in-memory Postgres that imitates the parts of Supabase our
 *   migrations rely on — the `anon` / `authenticated` / `service_role` roles, their default
 *   grants, `auth.users`, and `auth.uid()` — then applies every migration in order. No Docker.
 * - **pg**: when `DB_TEST_URL` is set, the same tests run against a real, already-migrated
 *   database (CI uses the local Supabase stack), which catches any difference from the stub.
 */
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const SUPABASE_STUB = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Supabase Vault, as far as the nightly cleanup trigger reads it (no secrets in tests).
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);

-- Supabase Storage, as far as our policies need it.
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now()
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end
$$;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert on storage.objects to authenticated;

-- Like new Supabase projects: schema usage only, no automatic table grants to anon/authenticated.
-- Migrations must grant table access explicitly.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;
`;

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

export interface QueryResult<T> {
  rows: T[];
  affectedRows?: number;
}

/** The query surface tests use, implemented by both drivers. */
export interface Tx {
  query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  exec(sql: string): Promise<unknown>;
}

export interface Db extends Tx {
  driver: 'pglite' | 'pg';
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

/**
 * `legacyDefaultGrants` mimics older Supabase projects and the local stack, which grant every new
 * table to anon/authenticated by default; migrations must still end up with only what they grant.
 */
export async function createPgliteDb(opts: { legacyDefaultGrants?: boolean } = {}): Promise<Db> {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  if (opts.legacyDefaultGrants) {
    await db.exec(
      'alter default privileges in schema public grant all on tables to anon, authenticated;',
    );
  }
  for (const file of readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
  }
  return {
    driver: 'pglite',
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    transaction: (fn) =>
      db.transaction((tx) => fn({ query: (q, p) => tx.query(q, p), exec: (q) => tx.exec(q) })),
  };
}

let sharedClient: Promise<pg.Client> | undefined;

/** One connection per test worker; tests in a file run sequentially, so sharing is safe. */
async function createPgDb(url: string): Promise<Db> {
  sharedClient ??= (async () => {
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    return c;
  })();
  const client = await sharedClient;
  const query = async <T>(sql: string, params?: unknown[]): Promise<QueryResult<T>> => {
    const res = await client.query(sql, params as unknown[]);
    return { rows: res.rows as T[], affectedRows: res.rowCount ?? 0 };
  };
  const tx: Tx = { query, exec: (sql) => client.query(sql) };
  return {
    driver: 'pg',
    ...tx,
    transaction: async (fn) => {
      await client.query('begin');
      try {
        const result = await fn(tx);
        await client.query('commit');
        return result;
      } catch (e) {
        await client.query('rollback');
        throw e;
      }
    },
  };
}

export function createTestDb(): Promise<Db> {
  const url = process.env.DB_TEST_URL;
  return url ? createPgDb(url) : createPgliteDb();
}

/** Creates an auth user. Emails get a unique suffix so suites can rerun on a shared database. */
export async function createUser(
  db: Db,
  email: string,
  meta: Record<string, unknown> = {},
): Promise<string> {
  const unique = email.replace('@', `+${randomUUID().slice(0, 8)}@`);
  const res = await db.query<{ id: string }>(
    'insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), $1, $2) returning id',
    [unique, JSON.stringify(meta)],
  );
  return res.rows[0]!.id;
}

/** Run `fn` as a signed-in user (role `authenticated`, auth.uid() = userId). */
export function asUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await tx.exec('set local role authenticated');
    return fn(tx);
  });
}

/** Run `fn` as a signed-out visitor (role `anon`). */
export function asAnon<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role anon');
    return fn(tx);
  });
}

/** Run `fn` as the service role (what Edge Functions use with the secret key). */
export function asService<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role service_role');
    return fn(tx);
  });
}

export async function rows<T>(tx: Tx, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await tx.query<T>(sql, params)).rows;
}
