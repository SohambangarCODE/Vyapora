/** Test helpers for faking the Supabase client's chained query builder. */
type Result = { data: unknown; error: { message: string } | null };

const CHAIN = [
  'select',
  'eq',
  'neq',
  'in',
  'is',
  'gt',
  'gte',
  'lt',
  'lte',
  'order',
  'limit',
  'range',
  'single',
  'or',
  'ilike',
  'maybeSingle',
  'insert',
  'update',
  'delete',
];

/** A query builder whose every method chains, and which resolves to `result` when awaited. */
export function fakeQuery(data: unknown, error: { message: string } | null = null) {
  const q: Record<string, unknown> = {};
  for (const m of CHAIN) q[m] = jest.fn(() => q);
  q.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve({ data, error }).then(resolve, reject);
  return q;
}

/** Make `supabase.from(table)` resolve to the rows given per table (an explicit null stays null, as maybeSingle gives). */
export function fakeTables(from: jest.Mock, tables: Record<string, unknown>) {
  from.mockImplementation((table: string) => fakeQuery(table in tables ? tables[table] : []));
}
