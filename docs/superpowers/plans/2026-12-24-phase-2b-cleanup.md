# Phase 2b: Selfie and Invite-Attempt Cleanup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete selfie photos older than 90 days (keeping the punches) and invite-code attempts older than 30 days, nightly, at no cost on the free plan.

**Architecture:** A migration adds the SQL side: a `selfie_deleted_at` column, service-role-only RPCs that pick expired selfie paths and mark punches, a run-throttle table, the invite-attempt cleanup, and two pg_cron jobs. A Supabase Edge Function (`cleanup-selfies`) deletes the files through the Storage API; its logic lives in a dependency-injected module tested with Vitest, and a thin Deno entry wires in the service-role client. The app shows "Photo deleted after 90 days" on such punches.

**Tech Stack:** Supabase Postgres (pg_cron, pg_net, Vault), Supabase Edge Functions (Deno, `npm:@supabase/supabase-js@2`), Vitest + PGlite (`@vyapora/db`), Expo/React Native + jest-expo.

**Spec:** `docs/superpowers/specs/2026-12-24-phase-2b-cleanup-design.md` (parent: `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §4, §8.2, §12)

## Global Constraints

- Selfies are deleted after **90 days**; attendance records stay forever. Invite attempts are deleted after **30 days**.
- Files are deleted through the Storage API (`storage.from('selfies').remove(paths)`), never by deleting `storage.objects` rows in SQL.
- At most **1,000** files per run, oldest first.
- Nightly at **21:00 UTC** (02:30 IST), after the attendance roll-up (19:30 UTC).
- The function deploys with JWT verification off and does nothing if the last run started under **1 hour** ago.
- Supabase conventions: RLS on every table; `revoke all … from anon, authenticated` before explicit grants; RPCs `security definer`, `set search_path = ''`; errors UPPER_SNAKE with errcode P0001. Cron/extension setup guarded by `pg_available_extensions` (PGlite has neither), as in `20261223000009_attendance_days.sql`.
- Strings in en/hi/mr; the i18n parity test must pass.
- No Claude attribution lines in commits. Never push to GitHub or the cloud project; the owner does both.
- C: drive is full: set `TEMP`, `TMP`, `npm_config_cache` to `A:\claude-tmp\claude\s\030469175400\scratchpad\…` before node/pnpm commands.

## Review Focus

1. A punch whose file is already gone from storage (deleted by hand, or upload never finished) — it is still marked deleted and not picked again every night.
2. A backlog larger than 1,000 — one run takes exactly 1,000, oldest first; the rest come on later nights.
3. A selfie in a month whose salary is finalized — clearing it is allowed (the payroll lock must not refuse it).
4. A punch younger than 90 days, and a selfie file a recent punch points to — never selected.
5. A storage error mid-run — nothing is marked, so those paths are retried next night.

---

### Task 1: Database cleanup migration

**Files:**
- Create: `supabase/migrations/20261224000015_cleanup.sql`
- Create: `supabase/tests/016_cleanup.test.ts`
- Modify: `packages/shared/src/database.types.ts` (by hand: new column, new table, new functions, in the file's existing style; it is regenerated from the cloud after the push)

**Interfaces:**
- Produces (all `security definer`, `set search_path = ''`, execute granted to `service_role` only, revoked from `public, anon, authenticated`):
  - `public.claim_maintenance_run(p_job text, p_min_gap interval) returns boolean` — true and records `now()` when the job's last run is older than `p_min_gap` (or it never ran); false otherwise. Atomic (single upsert).
  - `public.expired_selfie_paths(p_limit int default 1000) returns setof text` — oldest first: `selfie_path` of punches with `punched_at < now() - interval '90 days'`, plus names of `storage.objects` in bucket `selfies` with `created_at < now() - interval '90 days'` that no punch's `selfie_path` references.
  - `public.mark_selfies_deleted(p_paths text[]) returns int` — for punches with `selfie_path = any(p_paths)` and `punched_at < now() - interval '90 days'`: `selfie_path = null`, `selfie_deleted_at = now()`; returns rows changed.
  - `public.cleanup_invite_attempts() returns int` — deletes `invite_attempts` with `attempted_at < now() - interval '30 days'`.
  - Column `public.attendance_events.selfie_deleted_at timestamptz` (null).
  - Table `public.maintenance_runs (job text primary key, last_run_at timestamptz not null)`, RLS on, no grants to anon/authenticated.
  - pg_cron jobs (only when pg_cron is available): `vyapora-selfie-cleanup` at `0 21 * * *` running `net.http_post` to `<Vault secret project_url>/functions/v1/cleanup-selfies` with body `{}`; `vyapora-invite-attempts-cleanup` at `0 21 * * *` running `select public.cleanup_invite_attempts()`. `create extension if not exists pg_net` when available.

- [ ] **Step 1: Write the failing tests** in `supabase/tests/016_cleanup.test.ts` (punches inserted as superuser like `008_rollup.test.ts`; storage files as rows in `storage.objects`; RPCs called after `set local role service_role` inside a transaction — add an `asService(db, fn)` helper to `harness.ts` mirroring `asAnon`):
  - `'picks selfies of punches older than 90 days, oldest first, and leaves younger ones'` — punches at 91, 120 and 89 days ago with selfie paths → `expired_selfie_paths()` returns `[120-day path, 91-day path]`.
  - `'stops at the limit'` — 3 expired punches, `expired_selfie_paths(2)` returns the 2 oldest.
  - `'also picks old files no punch points to, never a file a recent punch uses'` — object `b/s/orphan.jpg` 100 days old with no punch → included; object 100 days old whose name is a 10-day-old punch's `selfie_path` → not included.
  - `'marking keeps the punch, clears the path and records when'` — after `mark_selfies_deleted(array[path])`: the row still exists, `selfie_path` is null, `selfie_deleted_at` is not null; returns 1; calling `expired_selfie_paths()` again no longer returns it.
  - `'marking ignores punches younger than 90 days'` — returns 0, path unchanged.
  - `'clearing a selfie works in a finalized month'` — `finalizeMonth` for the punch's month (fixtures), then `mark_selfies_deleted` returns 1 without error.
  - `'a run is claimed once per hour'` — `claim_maintenance_run('cleanup-selfies', '1 hour')` → true, again → false; after setting `last_run_at = now() - interval '2 hours'` → true.
  - `'invite attempts older than 30 days are deleted, recent ones kept'` — attempts at 31 and 5 days → `cleanup_invite_attempts()` returns 1, one row left.
  - `'signed-in users cannot call the cleanup functions'` — each of the four RPCs as an owner (`asUser`) rejects with `/permission denied/`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- 016`
Expected: FAIL — functions/column do not exist.

- [ ] **Step 3: Write the migration** with the interfaces above. Header comment points to the design doc and says why files are deleted via the Storage API. Note in a comment that the payroll lock trigger (`20261223000012_payroll_lock.sql`) only fires on punched_at/kind/status/staff_id, so clearing `selfie_path` is allowed in finalized months.

- [ ] **Step 4: Run to verify they pass, then the whole db suite**

Run: `cd supabase && pnpm test`
Expected: all files pass (16 + 1).

- [ ] **Step 5: Update `database.types.ts` by hand and typecheck**

Run: `pnpm --filter @vyapora/mobile typecheck && pnpm --filter @vyapora/db typecheck`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261224000015_cleanup.sql supabase/tests/016_cleanup.test.ts supabase/tests/harness.ts packages/shared/src/database.types.ts
git commit -m "feat(db): pick and mark expired selfies, clear old invite attempts, nightly jobs"
```

### Task 2: `cleanup-selfies` Edge Function

**Files:**
- Create: `supabase/functions/cleanup-selfies/cleanup.ts` (plain TypeScript, no Deno or npm imports)
- Create: `supabase/functions/cleanup-selfies/index.ts` (Deno entry)
- Create: `supabase/tests/cleanup-selfies.test.ts`
- Modify: `supabase/config.jsonc` (function entry with JWT verification off, if the CLI's `functions deploy --help` shows no `--no-verify-jwt` flag; otherwise the README deploy command carries the flag)

**Interfaces:**
- Consumes: Task 1's `claim_maintenance_run`, `expired_selfie_paths`, `mark_selfies_deleted`.
- Produces:
  ```ts
  export interface CleanupDeps {
    claimRun(): Promise<boolean>;
    expiredPaths(limit: number): Promise<string[]>;
    removeFiles(paths: string[]): Promise<void>; // throws on a storage error
    markDeleted(paths: string[]): Promise<number>;
  }
  export interface CleanupResult { skipped: boolean; removed: number; marked: number }
  export async function runCleanup(deps: CleanupDeps, limit = 1000): Promise<CleanupResult>;
  ```
  `index.ts`: `Deno.serve` handler that builds a client from `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, maps the deps to `rpc('claim_maintenance_run', { p_job: 'cleanup-selfies', p_min_gap: '1 hour' })`, `rpc('expired_selfie_paths', { p_limit })`, `storage.from('selfies').remove(paths)` (throw on `error`), `rpc('mark_selfies_deleted', { p_paths })`, and returns the result as JSON (status 500 with `{ error }` on a thrown error).

- [ ] **Step 1: Write the failing tests** in `supabase/tests/cleanup-selfies.test.ts` (fake deps recording calls; import from `'../functions/cleanup-selfies/cleanup'`):
  - `'does nothing when a run started within the hour'` — `claimRun` false → `{ skipped: true, removed: 0, marked: 0 }`, `expiredPaths` not called.
  - `'removes the expired files then marks those punches'` — paths `['a.jpg','b.jpg']` → `removeFiles` and then `markDeleted` called with both, in that order; result `{ skipped: false, removed: 2, marked: <markDeleted's return> }`.
  - `'asks for at most the limit'` — `runCleanup(deps, 1000)` calls `expiredPaths(1000)`.
  - `'nothing expired means no storage call'` — `[]` → `removeFiles` not called, `{ skipped: false, removed: 0, marked: 0 }`.
  - `'a storage error marks nothing'` — `removeFiles` rejects → `runCleanup` rejects and `markDeleted` was not called.

- [ ] **Step 2: Run to verify they fail**

Run: `cd supabase && pnpm test -- cleanup-selfies`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `cleanup.ts`, then `index.ts`.** `index.ts` imports `./cleanup.ts` (Deno needs the extension) and is not part of the Vitest/tsc run.

- [ ] **Step 4: Run tests, typecheck and lint**

Run: `cd supabase && pnpm test && pnpm typecheck` then from the root `pnpm turbo run lint --filter @vyapora/db`
Expected: all pass. If root ESLint reports `index.ts` (Deno globals / `npm:` import), add `supabase/functions/**/index.ts` to the root ESLint ignores with a comment.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions supabase/tests/cleanup-selfies.test.ts supabase/config.jsonc eslint.config.mjs
git commit -m "feat(db): cleanup-selfies function deletes expired selfie files and marks their punches"
```

### Task 3: App shows deleted selfies

**Files:**
- Modify: `apps/mobile/src/attendance/use-attendance.ts` (punch select gains `selfie_deleted_at`; its row type too)
- Modify: `apps/mobile/src/attendance/staff-day-screen.tsx`
- Modify: `apps/mobile/src/i18n/locales/en.json`, `hi.json`, `mr.json` — key `attendance.selfieDeleted`: en "Photo deleted after 90 days", hi "फ़ोटो 90 दिन बाद हटा दी गई", mr "फोटो 90 दिवसांनंतर काढून टाकला"
- Test: `apps/mobile/src/attendance/staff-day-screen.test.tsx`

**Interfaces:**
- Consumes: Task 1's `attendance_events.selfie_deleted_at`.

- [ ] **Step 1: Write the failing test** — `'a punch whose selfie was deleted says so instead of showing a photo'`: a punch with `selfie_path: null, selfie_deleted_at: '2026-12-20T21:00:00Z'` → `getByTestId('selfie-deleted-<id>')` has text `i18n.t('attendance.selfieDeleted')`, and no `selfie-<id>` image.

- [ ] **Step 2: Run to verify it fails**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/attendance/staff-day-screen`
Expected: FAIL — testID not found.

- [ ] **Step 3: Implement** — where the selfie image renders, show `AppText variant="small"` with testID `selfie-deleted-${p.id}` when `selfie_deleted_at` is set.

- [ ] **Step 4: Run attendance + i18n tests**

Run: `cd apps/mobile && node ../../node_modules/jest/bin/jest.js src/attendance src/i18n`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/attendance apps/mobile/src/i18n/locales
git commit -m "feat(mobile): show when a punch's selfie was deleted after 90 days"
```

### Task 4: README setup steps and full check

**Files:**
- Modify: `README.md` — a "Phase 2b: cleanup" section: what is deleted and when; the owner's one-time steps after `supabase db push --remote` (which now applies migrations up to 15): (1) `pnpm exec supabase functions deploy cleanup-selfies` (with `--no-verify-jwt` if Task 2 chose the flag); (2) confirm `pg_net` is enabled under Database → Extensions; (3) in the SQL editor: `select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');`; (4) optional check: `select net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/cleanup-selfies', body := '{}'::jsonb);` then Edge Functions → cleanup-selfies → Logs.

- [ ] **Step 1: Write the README section.**

- [ ] **Step 2: Full check**

Run: `pnpm turbo run typecheck lint test --concurrency=1 --force`
Expected: `Tasks: 14 successful, 14 total` (exit 0).

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: Phase 2b cleanup and its one-time setup"
```

## Notes

- Design change from the design doc: the cron job sends no API key. With JWT verification off the function needs none, so only the project URL is stored in Vault (one secret instead of two).
