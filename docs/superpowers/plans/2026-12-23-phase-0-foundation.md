# Vyapora Phase 0 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An owner can sign up, create a business of any type, and land on a home screen whose tabs come from that business's enabled modules, with every business's data isolated by Row Level Security.

**Architecture:** pnpm + Turborepo monorepo. `packages/shared` (zod schemas, DB types) and `packages/modules` (module manifests, pure tab logic) feed `apps/mobile` (Expo Router). Supabase holds the tenancy schema; all writes that span tables go through a `create_business` RPC; RLS helpers `has_role` / `module_enabled` guard every table and are proven by pgTAP tests.

**Tech Stack:** Node 22, pnpm 9+, Turborepo, TypeScript (strict), Vitest, Expo (latest stable SDK via `create-expo-app`) + Expo Router, NativeWind, TanStack Query, Zustand, react-hook-form + zod, i18next, Supabase (Postgres, Auth, CLI as root devDependency), pgTAP + basejump `supabase_test_helpers`, jest-expo + @testing-library/react-native, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` (sections 4, 6, 7, 8.1, 8.8, 9, 10, 11, 12 row "0. Foundation").

## Global Constraints

- Market defaults: timezone `Asia/Kolkata`, currency `INR`, languages `en`, `hi`, `mr` (fallback `en`).
- Business types: `workshop`, `tuition`, `salon`, `generic`. Roles: `owner`, `manager`, `staff`. Plans: `free`, `pro`, `business`.
- Plan limits (config table, not code): free = 1 business / 5 staff / ₹0; pro = 1 / 25 / ₹299; business = 5 / 100 / ₹799.
- New organizations start on `pro` with `plan_status = 'trialing'` and `trial_ends_at = now() + 14 days` (spec §8.8). Expiry handling is Phase 5.
- Geofence radius default 150 m, allowed 50–1000.
- Sign-in v1: email OTP + Google. No SMS OTP.
- RLS on every table in `public`; no client ever holds the service-role key.
- Android first. Google sign-in needs a dev build (not Expo Go); email OTP must work in Expo Go.
- `.npmrc` has `node-linker=hoisted` (React Native in a pnpm monorepo).
- Local Supabase needs Docker Desktop running (Windows dev machine).
- Production email: Supabase's built-in SMTP is heavily rate-limited; before real users, configure a free custom SMTP (e.g. Resend/Brevo). Not part of this plan's code, note it in the README.
- Commit messages end with the repo's attribution trailer.

## Review Focus

1. **Signed-in user with no business** (abandoned onboarding, or removed from every business) → lands on onboarding, never a blank/crashing home. Test: Task 6 `resolveRoute` + Task 8 `pickActiveBusiness`.
2. **Stored active business the user no longer belongs to** → falls back to their first business. Test: Task 8.
3. **Double-tap "Create business" on a slow network** → exactly one business is created. Test: Task 7.
4. **Owner at plan limit adds another business** → translated friendly message, never raw Postgres text. Tests: Task 3 (DB raises `PLAN_LIMIT_BUSINESSES`), Task 7 (`mapRpcError`).
5. **Wrong or expired email code** → inline error on the code screen, user stays there and can resend after 60 s. Test: Task 6.

---

### Task 1: Monorepo skeleton + shared domain schemas

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.npmrc`, `.nvmrc` (`22`), `.gitignore`, `eslint.config.mjs`, `.prettierrc`
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/index.ts`, `packages/shared/src/domain.ts`
- Test: `packages/shared/src/domain.test.ts`

**Interfaces:**
- Produces (from `@vyapora/shared`):
  - `BUSINESS_TYPES = ['workshop','tuition','salon','generic'] as const`, `type BusinessType`
  - `ROLES = ['owner','manager','staff'] as const`, `type Role`
  - `PLANS = ['free','pro','business'] as const`, `type PlanKey`
  - `createBusinessSchema` (zod) → `type CreateBusinessInput = { name: string; type: BusinessType; address?: string; lat?: number; lng?: number; geofenceRadiusM: number }`
- Root scripts: `typecheck`, `lint`, `test` (all via `turbo run`), `db:types` (added in Task 4).

- [ ] **Step 1:** `git init`, create root config files. Workspace globs: `apps/*`, `packages/*`. Turbo tasks `typecheck`, `lint`, `test` (no cache outputs). `tsconfig.base.json`: `strict: true`, `noUncheckedIndexedAccess: true`.
- [ ] **Step 2: Write the failing tests** in `domain.test.ts`:

```ts
it('applies default geofence radius', () => {
  expect(createBusinessSchema.parse({ name: 'Sharma Auto', type: 'workshop' }).geofenceRadiusM).toBe(150);
});
it('trims name and rejects names shorter than 2 chars', () => {
  expect(createBusinessSchema.safeParse({ name: ' A ', type: 'salon' }).success).toBe(false);
  expect(createBusinessSchema.parse({ name: '  Glow Salon ', type: 'salon' }).name).toBe('Glow Salon');
});
it('rejects lat without lng', () => {
  expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'generic', lat: 18.5 }).success).toBe(false);
});
it('rejects radius outside 50..1000', () => {
  expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'generic', geofenceRadiusM: 20 }).success).toBe(false);
});
it('rejects unknown business type', () => {
  expect(createBusinessSchema.safeParse({ name: 'Ok Name', type: 'gym' }).success).toBe(false);
});
```

- [ ] **Step 3:** Run `pnpm --filter @vyapora/shared test` → FAIL (module not found).
- [ ] **Step 4:** Implement `domain.ts`. Name: trimmed, 2–80 chars. Address: optional, ≤200. lat ∈ [-90, 90], lng ∈ [-180, 180], both or neither (`superRefine`). `geofenceRadiusM`: int 50–1000, default 150.
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck && pnpm lint` → all PASS.
- [ ] **Step 6: Commit** (include the existing `docs/` spec and this plan):
  `git add -A && git commit -m "chore: monorepo skeleton and shared domain schemas"`

---

### Task 2: Module registry package

**Files:**
- Create: `packages/modules/package.json`, `packages/modules/tsconfig.json`, `packages/modules/src/index.ts`, `packages/modules/src/registry.ts`, `packages/modules/src/tabs.ts`
- Test: `packages/modules/src/registry.test.ts`, `packages/modules/src/tabs.test.ts`

**Interfaces:**
- Consumes: `PlanKey` from `@vyapora/shared`.
- Produces (from `@vyapora/modules`):
  - `MODULE_KEYS` (exact order, also the display order): `['workshop','tuition','salon','attendance','staff','payroll','leave','inventory','customers','invoices','reports'] as const`, `type ModuleKey`
  - `interface ModuleManifest { key: ModuleKey; titleKey: string /* 'modules.<key>.title' */; icon: string /* Ionicons name */; dependsOn: ModuleKey[]; minPlan: PlanKey; phase: number }`
  - `MODULES: Record<ModuleKey, ModuleManifest>`
  - `resolveEnabledModules(keys: readonly string[]): ModuleManifest[]`
  - `buildTabs(modules: ModuleManifest[], maxModuleTabs = 3): { visible: ModuleManifest[]; overflow: ModuleManifest[] }`

Values to pin in `MODULES`:

| key | dependsOn | minPlan | phase |
|---|---|---|---|
| staff | — | free | 1 |
| attendance | staff | free | 1 |
| leave | attendance | free | 1 |
| payroll | attendance | free | 2 |
| inventory | — | free | 3 |
| customers | — | free | 3 |
| invoices | customers | pro | 3 |
| reports | — | pro | 3 |
| workshop | customers, inventory | pro | 4 |
| tuition | — | pro | 4 |
| salon | customers | pro | 4 |

- [ ] **Step 1: Write the failing tests:**

```ts
it('MODULE_KEYS is exactly the 11 spec modules', () => {
  expect([...MODULE_KEYS].sort()).toEqual(['attendance','customers','inventory','invoices','leave','payroll','reports','salon','staff','tuition','workshop']);
});
it('ignores unknown keys', () => {
  expect(resolveEnabledModules(['staff','gym']).map(m => m.key)).toEqual(['staff']);
});
it('drops modules with missing dependencies, transitively', () => {
  expect(resolveEnabledModules(['leave','attendance']).map(m => m.key)).toEqual([]);
  expect(resolveEnabledModules(['payroll','staff']).map(m => m.key)).toEqual(['staff']);
});
it('returns modules in MODULE_KEYS order regardless of input order', () => {
  expect(resolveEnabledModules(['customers','staff','attendance','salon']).map(m => m.key))
    .toEqual(['salon','attendance','staff','customers']);
});
it('buildTabs splits into 3 visible and the rest overflow', () => {
  const mods = resolveEnabledModules(['salon','customers','staff','attendance','payroll','leave']);
  const { visible, overflow } = buildTabs(mods);
  expect(visible.map(m => m.key)).toEqual(['salon','attendance','staff']);
  expect(overflow.map(m => m.key)).toEqual(['payroll','leave','customers']);
});
```

- [ ] **Step 2:** Run `pnpm --filter @vyapora/modules test` → FAIL.
- [ ] **Step 3:** Implement. `resolveEnabledModules`: filter to known keys, then repeatedly remove modules whose `dependsOn` are not all present until nothing changes, then sort by `MODULE_KEYS` index.
- [ ] **Step 4:** Run tests → PASS. Run `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(modules): module registry and tab builder`

---

### Task 3: Supabase setup + tenancy schema + `create_business`

**Files:**
- Modify: root `package.json` (devDependency `supabase`, scripts `db:start`, `db:stop`, `db:reset`, `db:test`)
- Create: `supabase/config.toml` (via `pnpm supabase init`), `supabase/templates/magic_link.html`
- Create: `supabase/migrations/20261223000001_tenancy.sql`
- Create: `supabase/tests/000_setup.test.sql` (installs test helpers), `supabase/tests/001_create_business.test.sql`

**Interfaces:**
- Produces (Postgres, schema `public`):
  - enums `business_type`, `member_role`, `plan_key`, `member_status ('active','invited','removed')`
  - tables `plans`, `profiles`, `organizations`, `businesses`, `memberships`, `modules`, `business_type_templates`, `business_modules`, `audit_log`, columns exactly as spec §9 "Platform & tenancy". Specifics: `organizations.owner_id` unique (one org per owner in v1); `businesses.lat/lng numeric(9,6)`, `geofence_radius_m int default 150 check (between 50 and 1000)`, `timezone default 'Asia/Kolkata'`, `currency default 'INR'`; `memberships` unique `(business_id, user_id)`, index `(user_id, business_id)`, `staff_id uuid null` (FK added in Phase 1); `profiles.locale text default 'en'`.
  - `plan_rank(p plan_key) returns int` (free 0, pro 1, business 2), immutable
  - `set_updated_at()` trigger on every table with `updated_at`
  - `handle_new_user()` trigger after insert on `auth.users` → inserts `profiles(id, full_name)` from `raw_user_meta_data->>'full_name'` or `->>'name'`
  - RPC `create_business(p_name text, p_type business_type, p_address text default null, p_lat numeric default null, p_lng numeric default null, p_geofence_radius_m int default 150) returns uuid`, `security definer`, `set search_path = ''`, executable by `authenticated` only
- Seeds (in the migration): `plans` per Global Constraints; `modules` with the 11 keys, `min_plan` and `depends_on` from Task 2's table; `business_type_templates`:
  - generic: staff, attendance, leave, payroll, inventory, customers, invoices, reports
  - workshop: generic + workshop
  - salon: generic + salon
  - tuition: staff, attendance, leave, payroll, customers, invoices, reports, tuition

`create_business` logic: raise if `auth.uid()` is null. Get the caller's organization, or create one (`name = p_name`, plan `pro`, `trialing`, trial 14 days). If the org's business count ≥ `plans.max_businesses` → `raise exception 'PLAN_LIMIT_BUSINESSES'`. Insert business, an `owner` membership, `business_modules` rows from the template with `enabled = plan_rank(module.min_plan) <= plan_rank(org.plan)`, and `audit_log(action 'business.created')`. Return the business id.

- [ ] **Step 1:** `pnpm add -Dw supabase`, `pnpm supabase init`. In `config.toml`: email signup on, `otp_length = 6`, `otp_expiry = 600`, magic-link template → `supabase/templates/magic_link.html` showing `{{ .Token }}` as the code; `[auth.external.google]` enabled with `client_id`/`secret` from `env(...)` and `skip_nonce_check = true` (native sign-in, per Supabase Google docs).
- [ ] **Step 2:** In `000_setup.test.sql`, install basejump `supabase_test_helpers` as described in Supabase's "Advanced pgTAP testing" guide.
- [ ] **Step 3: Write the failing test** `001_create_business.test.sql` (pgTAP, using `tests.create_supabase_user`, `tests.authenticate_as`, `tests.clear_authentication`):
  - creating user `owner1` creates a `profiles` row
  - as `owner1`, `create_business('Glow Salon','salon')` returns non-null
  - `owner1` has membership role `owner` on it
  - its org has `plan = 'pro'`, `plan_status = 'trialing'`, `trial_ends_at` within 14 days ± 1 minute of now
  - `business_modules` keys for it = the salon template (contains `salon`, `staff`; not `workshop`)
  - a second `create_business` call by `owner1` → `throws_ok(..., 'PLAN_LIMIT_BUSINESSES')`
  - as anon (`clear_authentication`), calling `create_business` throws
  - `select key from modules` equals the 11 keys of Task 2
- [ ] **Step 4:** Run `pnpm db:start && pnpm db:test` → FAIL.
- [ ] **Step 5:** Write the migration as specified above.
- [ ] **Step 6:** Run `pnpm db:reset && pnpm db:test` → PASS.
- [ ] **Step 7: Commit** `feat(db): tenancy schema and create_business rpc`

---

### Task 4: RLS helpers, policies, plan gating, generated types

**Files:**
- Create: `supabase/migrations/20261223000002_rls.sql`
- Test: `supabase/tests/002_rls.test.sql`
- Create: `packages/shared/src/database.types.ts` (generated), export `Database` from `packages/shared/src/index.ts`
- Modify: root `package.json` script `db:types` = `supabase gen types typescript --local > packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Task 3 schema.
- Produces:
  - `has_role(p_business_id uuid, p_roles member_role[] default '{owner,manager,staff}') returns boolean`. Stable, security definer, true only for a membership with `status = 'active'`.
  - `module_enabled(p_business_id uuid, p_module text) returns boolean`. Used by Phase 1+ policies.
  - trigger `enforce_module_plan` on `business_modules` before insert/update: if `enabled` and `plan_rank(min_plan) > plan_rank(org plan)` → `raise exception 'PLAN_LIMIT_MODULE'`
  - `Database` type for typed Supabase clients.

Policies:

| table | select | insert/update/delete |
|---|---|---|
| profiles | own row, or co-member of any shared business | update own row only |
| organizations | `owner_id = auth.uid()` | update by owner; no insert/delete (RPC only) |
| businesses | `has_role(id)` | update `has_role(id,'{owner}')`; no insert/delete |
| memberships | own rows, or `has_role(business_id,'{owner,manager}')` | owner only |
| business_modules | `has_role(business_id)` | update owner only |
| plans, modules, business_type_templates | `authenticated` | none |
| audit_log | `has_role(business_id,'{owner}')` | none (written by security-definer functions) |

- [ ] **Step 1: Write the failing test** `002_rls.test.sql`. Set up owners A and B, each with one business via `create_business`, then:
  - `tests.rls_enabled('public')` passes
  - as A: `select count(*) from businesses` = 1, and it's A's
  - as A: select B's business by id → 0 rows; `update businesses set name='x' where id = <B>` affects 0 rows; B's memberships, business_modules and audit_log are invisible
  - as A: disabling and re-enabling `inventory` on A's business works
  - after (as postgres) setting A's org plan to `free`: enabling `salon` on A's business → `throws_ok(..., 'PLAN_LIMIT_MODULE')`
  - after (as postgres) setting A's membership `status = 'removed'`: A sees 0 businesses
  - as anon: `businesses` and `plans` return 0 rows
- [ ] **Step 2:** Run `pnpm db:test` → FAIL.
- [ ] **Step 3:** Write the migration (helpers, `enable row level security` on every table, the policies above, the trigger).
- [ ] **Step 4:** Run `pnpm db:reset && pnpm db:test` → PASS.
- [ ] **Step 5:** Run `pnpm db:types`, then `pnpm typecheck` → PASS.
- [ ] **Step 6: Commit** `feat(db): rls helpers, policies, module plan gating, generated types`

---

### Task 5: Expo app scaffold — theme, i18n, Supabase client

**Files:**
- Create: `apps/mobile/` via `pnpm create expo-app@latest apps/mobile --template default`, then remove the example screens/components
- Create: `apps/mobile/src/lib/env.ts`, `apps/mobile/src/lib/supabase.ts`, `apps/mobile/src/lib/query-client.ts`
- Create: `apps/mobile/src/i18n/index.ts`, `apps/mobile/src/i18n/locales/en.json`, `hi.json`, `mr.json`
- Create: `apps/mobile/tailwind.config.js`, `apps/mobile/global.css`, `apps/mobile/src/theme/tokens.ts`
- Create: `apps/mobile/.env.example`
- Test: `apps/mobile/src/i18n/locales.test.ts`, `apps/mobile/src/lib/env.test.ts`

**Interfaces:**
- Consumes: `Database` from `@vyapora/shared`.
- Produces:
  - `env: { supabaseUrl: string; supabaseKey: string; googleWebClientId?: string }`. Reads `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. Throws `Error('Missing EXPO_PUBLIC_SUPABASE_URL')` (or `_KEY`) when absent.
  - `supabase: SupabaseClient<Database>`. Uses AsyncStorage, `persistSession`, `autoRefreshToken`, `detectSessionInUrl: false`, and an AppState listener that starts/stops auto-refresh (Supabase Expo guide).
  - `queryClient: QueryClient`
  - `initI18n(locale?: string): void`. Supported `en|hi|mr`; anything else → `en`; `fallbackLng: 'en'`. Default from `expo-localization`.
  - Locale key namespaces: `common.*`, `auth.*`, `onboarding.*`, `businessTypes.<type>.{label,description}`, `modules.<key>.title`, `errors.*`, `home.*`

Deps: `@supabase/supabase-js`, `@react-native-async-storage/async-storage`, `@tanstack/react-query`, `zustand`, `i18next`, `react-i18next`, `expo-localization`, `react-hook-form`, `@hookform/resolvers`, `nativewind`, `tailwindcss`, workspace `@vyapora/shared`, `@vyapora/modules`. Dev: `jest-expo`, `@testing-library/react-native`.

- [ ] **Step 1: Write the failing tests:**

```ts
// locales.test.ts
it.each(['hi','mr'])('%s has exactly the same keys as en', (lng) => {
  expect(flattenKeys(locales[lng]).sort()).toEqual(flattenKeys(locales.en).sort());
});
it('en has a title for every module and a label for every business type', () => {
  for (const k of MODULE_KEYS) expect(get(locales.en, `modules.${k}.title`)).toBeTruthy();
  for (const t of BUSINESS_TYPES) expect(get(locales.en, `businessTypes.${t}.label`)).toBeTruthy();
});
// env.test.ts
it('throws a clear error when the Supabase URL is missing', () => {
  expect(() => readEnv({ EXPO_PUBLIC_SUPABASE_KEY: 'k' })).toThrow('Missing EXPO_PUBLIC_SUPABASE_URL');
});
```

  (`readEnv(source: Record<string, string | undefined>)` is the pure function behind `env`.)
- [ ] **Step 2:** Run `pnpm --filter mobile test` → FAIL.
- [ ] **Step 3:** Implement the files. Hindi and Marathi strings are written by the implementer and flagged in the PR for native-speaker review.
- [ ] **Step 4:** Run tests → PASS. `pnpm --filter mobile exec expo start` boots without red screen (empty root screen is fine).
- [ ] **Step 5: Commit** `feat(mobile): expo scaffold with theme, i18n and supabase client`

---

### Task 6: Authentication and route gating

**Files:**
- Create: `apps/mobile/src/auth/session-provider.tsx`, `apps/mobile/src/auth/google.ts`, `apps/mobile/src/navigation/resolve-route.ts`
- Create/Modify: `apps/mobile/app/_layout.tsx`, `apps/mobile/app/(auth)/sign-in.tsx`, `apps/mobile/app/(auth)/verify.tsx`
- Test: `apps/mobile/src/navigation/resolve-route.test.ts`, `apps/mobile/app/(auth)/verify.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `env`, `initI18n`, `queryClient` (Task 5).
- Produces:
  - `SessionProvider`, `useSession(): { session: Session | null; loading: boolean }` (subscribes to `onAuthStateChange`)
  - `signInWithGoogle(): Promise<void>` via `@react-native-google-signin/google-signin` → `supabase.auth.signInWithIdToken({ provider: 'google', token })`. The Google button only renders when `env.googleWebClientId` is set.
  - `resolveRoute(s: { loading: boolean; session: Session | null; businessCount: number | null }): 'loading' | 'auth' | 'onboarding' | 'app'`. `businessCount: null` = still fetching → `'loading'`.

Flow: sign-in screen → `signInWithOtp({ email, options: { shouldCreateUser: true } })` → verify screen (6-digit code) → `verifyOtp({ email, token, type: 'email' })`. Error → `t('auth.invalidCode')` shown inline. The resend button is disabled for 60 s after each send. Root layout wraps providers and redirects using `resolveRoute`.

- [ ] **Step 1: Write the failing tests:**

```ts
it.each([
  [{ loading: true,  session: null,    businessCount: null }, 'loading'],
  [{ loading: false, session: null,    businessCount: null }, 'auth'],
  [{ loading: false, session: SESSION, businessCount: null }, 'loading'],
  [{ loading: false, session: SESSION, businessCount: 0 },    'onboarding'],
  [{ loading: false, session: SESSION, businessCount: 2 },    'app'],
])('resolveRoute(%o) = %s', (input, expected) => expect(resolveRoute(input)).toBe(expected));
```

  `verify.test.tsx` (mock `supabase.auth.verifyOtp` to return `{ error: { message: 'Token has expired or is invalid' } }`): after entering `123456` and submitting, the text for `auth.invalidCode` is shown and the code screen stays mounted. The resend button is disabled right after mount and enabled after advancing fake timers by 60 000 ms.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests → PASS. Manual: with `pnpm db:start`, sign in on the Android emulator with an email, read the code at Mailpit `http://127.0.0.1:54324`, and land on the onboarding route.
- [ ] **Step 5: Commit** `feat(mobile): email otp and google sign-in with route gating`

---

### Task 7: Onboarding — create a business

**Files:**
- Create: `apps/mobile/app/(onboarding)/create-business.tsx`, `apps/mobile/src/business/use-create-business.ts`, `apps/mobile/src/business/map-rpc-error.ts`, `apps/mobile/src/business/business-type-cards.tsx`
- Test: `apps/mobile/src/business/map-rpc-error.test.ts`, `apps/mobile/app/(onboarding)/create-business.test.tsx`

**Interfaces:**
- Consumes: `createBusinessSchema`, `BUSINESS_TYPES` (Task 1); `supabase` (Task 5); `create_business` RPC (Task 3).
- Produces:
  - `useCreateBusiness(): UseMutationResult<string, Error, CreateBusinessInput>`. Calls `supabase.rpc('create_business', { p_name, p_type, p_address, p_lat, p_lng, p_geofence_radius_m })`. On success: invalidates query key `['my-businesses']` and sets the new id as the active business (Task 8 store; until Task 8 lands, the invalidation alone).
  - `mapRpcError(e: { message?: string } | null | undefined): string` (returns an i18n key). `PLAN_LIMIT_BUSINESSES` → `errors.planLimitBusinesses`, `PLAN_LIMIT_MODULE` → `errors.planLimitModule`, network failure (`message` includes `Failed to fetch` or `Network request failed`) → `errors.network`, anything else → `errors.generic`.

Screen: business name → 4 type cards (icon, label, one-line description) → address (optional) → "Use my current location" (`expo-location` foreground permission). If permission is denied, show `onboarding.locationSkipped`; the business is still created with null lat/lng → submit. The submit button is disabled while the mutation is pending. Validation through `zodResolver(createBusinessSchema)`.

- [ ] **Step 1: Write the failing tests:**

```ts
it('maps plan limit errors to friendly keys', () => {
  expect(mapRpcError({ message: 'PLAN_LIMIT_BUSINESSES' })).toBe('errors.planLimitBusinesses');
  expect(mapRpcError({ message: 'TypeError: Network request failed' })).toBe('errors.network');
  expect(mapRpcError({ message: 'duplicate key value violates…' })).toBe('errors.generic');
  expect(mapRpcError(null)).toBe('errors.generic');
});
```

  `create-business.test.tsx` (mock `supabase.rpc` with a promise that resolves only when the test says so):
  - fill name `Glow Salon`, pick `salon`, press submit twice → `supabase.rpc` called exactly once
  - location permission mocked as denied → submit still calls `rpc` with `p_lat: null, p_lng: null`
  - rpc rejects with `PLAN_LIMIT_BUSINESSES` → `errors.planLimitBusinesses` text is visible
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run tests → PASS. Manual: create a `salon` business on the emulator; a row appears in Supabase Studio (`http://127.0.0.1:54323`).
- [ ] **Step 5: Commit** `feat(mobile): onboarding create-business flow`

---

### Task 8: App shell — active business, switcher, module-driven tabs

**Files:**
- Create: `apps/mobile/src/business/use-my-businesses.ts`, `apps/mobile/src/business/active-business-store.ts`, `apps/mobile/src/business/pick-active-business.ts`, `apps/mobile/src/business/use-enabled-modules.ts`, `apps/mobile/src/business/business-switcher.tsx`, `apps/mobile/src/navigation/module-tab-bar.tsx`
- Create: `apps/mobile/app/(app)/_layout.tsx`, `apps/mobile/app/(app)/index.tsx`, `apps/mobile/app/(app)/more.tsx`, `apps/mobile/app/(app)/m/[module].tsx`
- Modify: `apps/mobile/app/_layout.tsx` (feed `businessCount` into `resolveRoute`), `apps/mobile/src/business/use-create-business.ts` (set active id on success)
- Test: `apps/mobile/src/business/pick-active-business.test.ts`, `apps/mobile/src/navigation/module-tab-bar.test.tsx`

**Interfaces:**
- Consumes: `resolveEnabledModules`, `buildTabs`, `MODULES` (Task 2); `supabase` (Task 5); `resolveRoute` (Task 6).
- Produces:
  - `useMyBusinesses(): UseQueryResult<MyBusiness[]>`, key `['my-businesses']`, where `type MyBusiness = { id: string; name: string; type: BusinessType; role: Role }`. Built from `memberships` (status `active`, `user_id = me`) joined to `businesses`.
  - `useActiveBusinessStore`: Zustand store persisted to AsyncStorage, `{ activeBusinessId: string | null; setActiveBusinessId(id: string | null): void }`
  - `pickActiveBusiness(stored: string | null, available: { id: string }[]): string | null`
  - `useActiveBusiness(): MyBusiness | null`. Applies `pickActiveBusiness` and writes back to the store when the stored id was stale.
  - `useEnabledModules(businessId: string | null): ModuleManifest[]`. Queries `business_modules` where `enabled`, then `resolveEnabledModules`.
  - `ModuleTabBar` (custom `tabBar` for expo-router `Tabs`): Home, then `buildTabs(...).visible`, then More. A module tab navigates to `/m/<key>` and is highlighted by pathname.

Screens: Home shows a header with the business name and a switcher (lists `useMyBusinesses`, "Add business" → onboarding route, where a plan-limit error shows through Task 7's mapping), plus one card per enabled module. More lists the `overflow` modules. `/m/[module]` is a placeholder: module title + `t('home.comingInPhase', { phase })`.

- [ ] **Step 1: Write the failing tests:**

```ts
it('keeps a stored id that is still available', () =>
  expect(pickActiveBusiness('b2', [{ id: 'b1' }, { id: 'b2' }])).toBe('b2'));
it('falls back to the first business when the stored one is gone', () =>
  expect(pickActiveBusiness('gone', [{ id: 'b1' }, { id: 'b2' }])).toBe('b1'));
it('returns null when there are no businesses', () =>
  expect(pickActiveBusiness('b1', [])).toBeNull());
```

  `module-tab-bar.test.tsx`: given the modules of a salon business (`salon, attendance, staff, payroll, leave, customers`), the tab bar renders, in order, labels for Home, `modules.salon.title`, `modules.attendance.title`, `modules.staff.title`, More, and does not render `modules.payroll.title`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm test` → PASS. Manual on the emulator:
  - as the salon owner, the tabs show Home · Salon · Attendance · Staff · More
  - More lists Payroll, Leave, Inventory, Customers, Invoices, Reports
  - "Add business" shows the plan-limit message
  - deleting your membership in Studio and reopening the app → onboarding
- [ ] **Step 5: Commit** `feat(mobile): app shell with business switcher and module tabs`

---

### Task 9: CI and developer README

**Files:**
- Create: `.github/workflows/ci.yml`, `README.md`

**Interfaces:**
- Consumes: root scripts `typecheck`, `lint`, `test`, `db:types`; Supabase tests.

- [ ] **Step 1:** Write `ci.yml`, running on push and pull_request:
  - checkout → `pnpm/action-setup` → `actions/setup-node` (22, pnpm cache) → `pnpm install --frozen-lockfile` → `pnpm turbo run typecheck lint test`
  - `supabase/setup-cli` → `supabase db start` → `supabase test db`
  - `pnpm db:types` followed by `git diff --exit-code packages/shared/src/database.types.ts`, so CI fails when the types are stale
- [ ] **Step 2:** Write `README.md`:
  - prerequisites: Node 22, pnpm, Docker Desktop, Android Studio emulator or a device
  - setup: `pnpm install`, `pnpm db:start`, copy `.env.example` with the local URL/key from `supabase status`, `pnpm --filter mobile start`
  - Mailpit and Studio URLs
  - Google sign-in needs a dev build (`eas build --profile development` or `expo run:android`) plus Google Cloud OAuth client IDs
  - production email needs custom SMTP
  - free-tier project pause note
- [ ] **Step 3:** Run every CI command locally in order → all PASS.
- [ ] **Step 4: Commit** `ci: typecheck, lint, unit and database tests`

---

## Phase 0 done when

Fresh clone → README steps → on an Android emulator: sign in by email code → create a salon business → see Home · Salon · Attendance · Staff · More. `pnpm test` and `pnpm db:test` pass, and CI is green.
