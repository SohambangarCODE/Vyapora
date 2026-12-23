/**
 * Generates packages/shared/src/database.types.ts from the migrations, without Docker:
 * applies them to the in-memory PGlite database the tests use, then reads the catalog.
 *
 * Output follows `supabase gen types typescript` (tables, enums, functions), except that only
 * functions signed-in users may execute are listed. Prefer `pnpm db:types:linked` once the
 * migrations are on the cloud project; use this before that (`pnpm db:types:local`).
 *
 * Run: node supabase/scripts/gen-types.ts > packages/shared/src/database.types.ts
 */
import { createPgliteDb } from '../tests/harness.ts';

const db = await createPgliteDb();
const q = async <T>(sql: string): Promise<T[]> => (await db.query<T>(sql)).rows;

const enums = await q<{ name: string; labels: string[] }>(`
  select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
  from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' group by t.typname order by t.typname`);
const enumNames = new Set(enums.map((e) => e.name));

function tsType(udt: string): string {
  if (udt.startsWith('_')) return `${tsType(udt.slice(1))}[]`;
  if (enumNames.has(udt)) return `Database['public']['Enums']['${udt}']`;
  if (['int2', 'int4', 'int8', 'float4', 'float8', 'numeric'].includes(udt)) return 'number';
  if (udt === 'bool') return 'boolean';
  if (udt === 'json' || udt === 'jsonb') return 'Json';
  if (udt === 'void') return 'undefined';
  return 'string';
}

const columns = await q<{
  table_name: string; column_name: string; udt_name: string; is_nullable: string;
  column_default: string | null; is_identity: string; identity_generation: string | null;
}>(`
  select c.table_name, c.column_name, c.udt_name, c.is_nullable, c.column_default, c.is_identity, c.identity_generation
  from information_schema.columns c join information_schema.tables t
    on t.table_schema = c.table_schema and t.table_name = c.table_name
  where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
  order by c.table_name, c.column_name`);

const fks = await q<{ name: string; table: string; columns: string[]; ref_table: string; ref_columns: string[]; one_to_one: boolean }>(`
  select con.conname as name, rel.relname as table, ref.relname as ref_table,
         array(select a.attname from unnest(con.conkey) with ordinality k(n, i)
               join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.n order by k.i) as columns,
         array(select a.attname from unnest(con.confkey) with ordinality k(n, i)
               join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.n order by k.i) as ref_columns,
         exists (select 1 from pg_constraint u where u.conrelid = con.conrelid and u.contype in ('p', 'u')
                 and u.conkey::int[] @> con.conkey::int[] and u.conkey::int[] <@ con.conkey::int[]) as one_to_one
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid join pg_namespace rn on rn.oid = rel.relnamespace
  join pg_class ref on ref.oid = con.confrelid join pg_namespace fn on fn.oid = ref.relnamespace
  where con.contype = 'f' and rn.nspname = 'public' and fn.nspname = 'public'
  order by con.conname`);

const functions = await q<{
  name: string; arg_names: string[] | null; arg_types: string[]; arg_modes: string[] | null;
  n_defaults: number; returns: string; retset: boolean;
}>(`
  select p.proname as name, p.proargnames as arg_names, p.proargmodes::text[] as arg_modes, p.pronargdefaults as n_defaults,
         array(select t.typname from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality a(oid, i)
               join pg_type t on t.oid = a.oid order by a.i) as arg_types,
         rt.typname as returns, p.proretset as retset
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type rt on rt.oid = p.prorettype
  where n.nspname = 'public' and rt.typname <> 'trigger' and p.prokind = 'f'
    and has_function_privilege('authenticated', p.oid, 'execute')
  order by p.proname`);

const out: string[] = [];
const w = (line: string) => out.push(line);

w('// Supabase database types, generated from the migrations by supabase/scripts/gen-types.ts.');
w('// Regenerate with `pnpm db:types:local` (no Docker) or `pnpm db:types:linked` (cloud project).');
w('export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];');
w('');
w('export type Database = {');
w("  __InternalSupabase: { PostgrestVersion: '12' };");
w('  public: {');
w('    Tables: {');
for (const table of [...new Set(columns.map((c) => c.table_name))]) {
  const cols = columns.filter((c) => c.table_name === table);
  w(`      ${table}: {`);
  w('        Row: {');
  for (const c of cols) w(`          ${c.column_name}: ${tsType(c.udt_name)}${c.is_nullable === 'YES' ? ' | null' : ''};`);
  w('        };');
  w('        Insert: {');
  for (const c of cols) {
    const t = tsType(c.udt_name) + (c.is_nullable === 'YES' ? ' | null' : '');
    if (c.identity_generation === 'ALWAYS') w(`          ${c.column_name}?: never;`);
    else {
      const optional = c.is_nullable === 'YES' || c.column_default !== null || c.is_identity === 'YES';
      w(`          ${c.column_name}${optional ? '?' : ''}: ${t};`);
    }
  }
  w('        };');
  w('        Update: {');
  for (const c of cols) {
    if (c.identity_generation === 'ALWAYS') w(`          ${c.column_name}?: never;`);
    else w(`          ${c.column_name}?: ${tsType(c.udt_name)}${c.is_nullable === 'YES' ? ' | null' : ''};`);
  }
  w('        };');
  const rels = fks.filter((f) => f.table === table);
  if (rels.length === 0) w('        Relationships: [];');
  else {
    w('        Relationships: [');
    for (const f of rels) {
      w('          {');
      w(`            foreignKeyName: '${f.name}';`);
      w(`            columns: [${f.columns.map((c) => `'${c}'`).join(', ')}];`);
      w(`            isOneToOne: ${f.one_to_one};`);
      w(`            referencedRelation: '${f.ref_table}';`);
      w(`            referencedColumns: [${f.ref_columns.map((c) => `'${c}'`).join(', ')}];`);
      w('          },');
    }
    w('        ];');
  }
  w('      };');
}
w('    };');
w('    Views: { [_ in never]: never };');
w('    Functions: {');
for (const f of functions) {
  const modes = f.arg_modes ?? f.arg_types.map(() => 'i');
  const names = f.arg_names ?? [];
  const inputs = f.arg_types.map((t, i) => ({ t, name: names[i] ?? `arg${i}`, mode: modes[i] })).filter((a) => a.mode === 'i' || a.mode === 'b');
  const outputs = f.arg_types.map((t, i) => ({ t, name: names[i] ?? `col${i}`, mode: modes[i] })).filter((a) => a.mode === 't');
  const firstDefault = inputs.length - f.n_defaults;
  w(`      ${f.name}: {`);
  if (inputs.length === 0) w('        Args: never;');
  else {
    const args = [...inputs].map((a, i) => ({ ...a, optional: i >= firstDefault })).sort((a, b) => a.name.localeCompare(b.name));
    w(`        Args: { ${args.map((a) => `${a.name}${a.optional ? '?' : ''}: ${tsType(a.t)}`).join('; ')} };`);
  }
  if (outputs.length > 0) w(`        Returns: { ${[...outputs].sort((a, b) => a.name.localeCompare(b.name)).map((o) => `${o.name}: ${tsType(o.t)}`).join('; ')} }[];`);
  else w(`        Returns: ${tsType(f.returns)}${f.retset ? '[]' : ''};`);
  w('      };');
}
w('    };');
w('    Enums: {');
for (const e of enums) w(`      ${e.name}: ${e.labels.map((l) => `'${l}'`).join(' | ')};`);
w('    };');
w('    CompositeTypes: { [_ in never]: never };');
w('  };');
w('};');

process.stdout.write(out.join('\n') + '\n');
