# Phase 1 — Staff & Attendance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Workers clock in from their own phones with a selfie and location proof (offline too), and the owner sees an accurate daily attendance board, reviews flags, manages staff, shifts, leave and holidays.

**Architecture:** New tables and security-definer RPCs in Supabase migrations (every write that spans tables or needs trusted logic is an RPC; RLS decides reads). All attendance maths (flags, day status, late/overtime) lives in SQL so the nightly roll-up, the live board and the worker's history agree. The app adds role-aware tabs (owner/manager vs staff), a persisted offline punch queue with idempotent sync, and screens for staff, attendance, and leave.

**Tech Stack:** Supabase Postgres (RLS, pg_cron, Storage), Vitest + PGlite DB tests, Expo SDK 58 (expo-camera, expo-location, expo-image-manipulator, expo-file-system, expo-network, @react-native-community/datetimepicker), TanStack Query, Zustand persist, React Hook Form + Zod, i18next.

**Spec:** `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` (Phase 1 row of §12; flows §8.1–8.3; data model §9; security §10). Builds on Phase 0 (`docs/superpowers/plans/2026-12-23-phase-0-foundation.md`).

**Branch:** `phase-1-staff-attendance`, created from `phase-0-foundation`.

## Global Constraints

- Everything in Phase 0's Global Constraints still holds (market defaults, roles, plans, RLS everywhere, Android first, attribution trailer).
- **New Supabase projects grant no table access automatically.** Every new table: `alter table … enable row level security`, explicit `grant select` (and only the column-level `grant update`/`insert`/`delete` it needs) to `authenticated`; nothing to `anon`. New functions: `revoke execute … from public, anon` then `grant execute … to authenticated` only for client-callable RPCs.
- RPCs are `security definer`, `set search_path = ''`, and raise UPPER_SNAKE error codes with `errcode = 'P0001'`. New codes this phase: `NOT_ALLOWED`, `MODULE_DISABLED`, `PLAN_LIMIT_STAFF`, `STAFF_ALREADY_JOINED`, `INVITE_TOO_MANY_ATTEMPTS`, `ALREADY_MEMBER`, `NOT_A_STAFF_MEMBER`, `NOTE_REQUIRED`, `LEAVE_OVERLAP`, `LEAVE_INVALID_RANGE`, `LEAVE_NOT_PENDING`. The app maps each to `errors.<camelCase>`; raw Postgres text never reaches the user.
- Staff management (create, edit, pay, invite, deactivate, role change) is **owner-only** in v1. Managers read the staff list (never pay), run the attendance board, review punches, decide leave, manage holidays. Staff see only their own rows.
- Staff limit = `plans.max_staff`, counted as **active staff across all businesses of the organization** (free 5, pro 25, business 100).
- Invite codes: 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no I, L, O, 0, 1), expire after 7 days, single use; typed codes are upper-cased and stripped of spaces. At most 10 failed codes per user per hour.
- Clock-in: location at high accuracy with a **15 s timeout**; geofence radius from `businesses.geofence_radius_m` (default 150 m); accuracy threshold **100 m**; selfie from the **front camera, resized to 320 px wide, JPEG quality 0.6** (~30 KB); device/server clock difference threshold **10 minutes**.
- Flags are shown for review, **never** a reason to reject a punch: `outside_geofence`, `no_shop_location`, `no_location`, `low_accuracy`, `mock_location`, `clock_mismatch`, `synced_late`, `no_selfie`.
- Every manual change (approve, reject, correct, add punch, override a day, decide leave, role change, deactivate) writes `audit_log` with actor and note.
- Dates are local to `businesses.timezone` (all `Asia/Kolkata` in v1), never UTC dates.
- Selfies: private bucket `selfies`, path `{business_id}/{staff_id}/{client_uuid}.jpg`, read through signed URLs (60 min).
- Every new UI string exists in `en`, `hi`, `mr` (the locale parity test enforces it).
- New native packages must run in Expo Go; install with `npx @expo/agent-cli install <pkg>`.
- DB tests run on PGlite (`supabase/tests`, one file at a time); `database.types.ts` is hand-maintained until Task 12 regenerates it from the linked project.
- Kiosk mode, payroll and push notifications are Phase 2. Selfie deletion after 90 days is deferred (needs an Edge Function to delete Storage files; 1 GB lasts ~65 business-months).

## Review Focus

1. **Worker clocks in with no internet and the app is killed before it syncs** → the punch survives the restart and reaches the server exactly once. Tests: Task 8 (queue survives store re-creation; sync is idempotent) + Task 3 (same `client_uuid` returns the same row).
2. **Punch near midnight** (23:50 and 00:10 Asia/Kolkata) → counted on the correct local dates, not UTC dates. Test: Task 5.
3. **Worker removed or deactivated while their app still has queued punches** → the server refuses with `NOT_A_STAFF_MEMBER`; the queue marks those punches failed and stops retrying them, and the worker sees why. Tests: Task 3 + Task 8.
4. **Business has no shop location yet** → punches are still recorded (flag `no_shop_location`) and the owner's board shows a "set shop location" prompt. Tests: Task 3 + Task 10.
5. **Invite code typed in lowercase with spaces, expired, already used, or guessed repeatedly** → valid codes still work, invalid ones show one friendly message, the 11th failure in an hour is throttled. Tests: Task 2 + Task 6.

---

### Task 1: Staff, pay and shifts (database)

**Files:**
- Create: `supabase/migrations/20261223000005_staff.sql`
- Test: `supabase/tests/004_staff.test.ts`
- Modify: `packages/shared/src/database.types.ts` (new tables, enum, RPCs)

**Interfaces:**
- Consumes: Phase 0 `has_role`, `module_enabled`, `plan_rank`, `plans`, `organizations`, `audit_log`, `set_updated_at`.
- Produces:
  - enum `pay_type ('monthly','daily','hourly')`
  - `shifts(id, business_id, name text 1–40, start_time time, end_time time check end_time > start_time, grace_minutes int 0–120 default 10, break_minutes int 0–240 default 60, min_full_day_minutes int default 360, min_half_day_minutes int default 180 check < min_full_day_minutes, weekly_off smallint[] default '{0}' check <@ '{0,1,2,3,4,5,6}', is_default bool, timestamps)`; unique partial index on `business_id where is_default`.
  - `staff(id, business_id, name text 2–80, phone text null check '^[0-9+ -]{6,20}$', designation text ≤ 40, join_date date default current_date, shift_id → shifts, user_id → profiles null on delete set null, active bool default true, left_on date null, timestamps)`; unique `(business_id, user_id)` where `user_id is not null`; index `(business_id, active)`.
  - `staff_pay(staff_id pk → staff on delete cascade, business_id, pay_type, base_rate numeric(12,2) ≥ 0, ot_rate numeric(10,2) null ≥ 0, commission_pct numeric(5,2) null 0–100, timestamps)`.
  - FK `memberships.staff_id → staff(id) on delete set null`.
  - trigger function `business_defaults()` after insert on `businesses` → inserts default shift `General` 09:00–18:00 (`is_default`); backfill for existing businesses in the migration. Task 4 extends this function.
  - `create_staff(p_business_id uuid, p_name text, p_phone text, p_designation text, p_join_date date, p_shift_id uuid, p_pay_type pay_type, p_base_rate numeric, p_ot_rate numeric, p_commission_pct numeric) returns uuid`
  - `update_staff(p_staff_id uuid, …same fields minus business) returns void`
  - `set_staff_active(p_staff_id uuid, p_active boolean, p_left_on date default null) returns void`

Rules: caller must be `has_role(business,'{owner}')` → else `NOT_ALLOWED`; `module_enabled(business,'staff')` → else `MODULE_DISABLED`. `create_staff` and reactivation lock the organization row (`for update`, as `create_business` does) and raise `PLAN_LIMIT_STAFF` when active staff across the org ≥ `max_staff`. A null or foreign `p_shift_id` falls back to the business's default shift. Deactivation sets `active = false`, `left_on = coalesce(p_left_on, local today)`, and marks the linked user's membership `removed` (Task 2 re-creates `set_staff_active` to also delete unused invites). Audit actions: `staff.created`, `staff.updated` (before/after), `staff.deactivated`, `staff.reactivated`.

Policies: `shifts` select `has_role(business_id)`, insert/update (all columns except `business_id`, `is_default`) owner only; `staff` select `has_role(business_id,'{owner,manager}') or user_id = auth.uid()`, no client writes; `staff_pay` select `has_role(business_id,'{owner}')` or the caller's own staff row, no client writes.

- [ ] **Step 1: Write the failing tests** in `004_staff.test.ts` (reuse `createUser`, `asUser`, `rows`; a helper creates an owner + business):
  - `a new business gets the General shift 09:00–18:00, grace 10, break 60, Sunday off`
  - `owner adds a staff member with pay; it uses the default shift and is audited` → rows in `staff`, `staff_pay`; `audit_log.action = 'staff.created'`
  - `manager and staff cannot add staff` → `NOT_ALLOWED`
  - `adding staff with the staff module switched off fails` → `MODULE_DISABLED`
  - `the 26th active staff member on Pro is refused` → `PLAN_LIMIT_STAFF`; on `free` (set as superuser) the 6th is refused
  - `the staff limit counts every business of the organization` (org on `business`, `max_staff` set to 3 as superuser, 2 + 2 across two businesses → 4th refused)
  - `deactivated staff do not count, and reactivating at the limit is refused`
  - `deactivating a joined worker removes their membership` → `has_role` false for that user
  - `update_staff records before and after in the audit log`
  - `managers read the staff list but never pay; a worker reads only their own staff and pay rows; another business reads nothing`
- [ ] **Step 2:** Run `pnpm db:test` → FAIL (relation `staff` does not exist).
- [ ] **Step 3:** Write the migration as specified; add the types to `database.types.ts`.
- [ ] **Step 4:** Run `pnpm db:test` → all pass (Phase 0 tests included).
- [ ] **Step 5: Commit** `feat(db): staff, pay and shifts with owner-only management and staff limit`

---

### Task 2: Invites and joining (database)

**Files:**
- Create: `supabase/migrations/20261223000006_invites.sql`
- Test: `supabase/tests/005_invites.test.ts`
- Modify: `packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Task 1 `staff`, `set_staff_active`.
- Produces:
  - `invites(id, business_id, staff_id → staff on delete cascade, code text check '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$', role member_role check in ('manager','staff'), expires_at default now() + 7 days, used_at, used_by, created_by, created_at)`; unique index on `code` where `used_at is null`.
  - `invite_attempts(user_id, attempted_at)` with index; no client access.
  - `create_invite(p_staff_id uuid, p_role member_role default 'staff') returns text` — owner only; staff must be active and not yet linked (`STAFF_ALREADY_JOINED`); deletes that staff's earlier unused invites; retries on code collision; audit `invite.created`.
  - `accept_invite(p_code text) returns uuid` — returns the business id, or **null** for an unknown/expired/used code (and records a failed attempt; raising would roll the attempt back). Raises `INVITE_TOO_MANY_ATTEMPTS` when the caller has ≥ 10 failed attempts in the last hour (checked before lookup), `ALREADY_MEMBER` when the caller is already an active member of that business (invite stays unused). On success: insert or reactivate the `(business, user)` membership with the invite's role and `staff_id`, set `staff.user_id`, mark the invite used, audit `invite.accepted`.
  - `set_member_role(p_membership_id uuid, p_role member_role) returns void` — owner only; target must not be the owner membership; role ∈ manager/staff; audit `member.role_changed`.
  - `set_staff_active` re-created to also delete unused invites on deactivation.

Code generation: each character is `alphabet[(get_byte(decode(md5(gen_random_uuid()::text), 'hex'), i) % 31) + 1]` for i = 0..5 (no pgcrypto needed).

- [ ] **Step 1: Write the failing tests** in `005_invites.test.ts`:
  - `owner creates a 6-character code from the allowed alphabet`
  - `creating a new invite for the same staff replaces the old code`
  - `a worker joins with the code typed in lowercase with spaces` → `accept_invite(' k7p2 qx ')`-style input returns the business id; membership role `staff` with `staff_id`; `staff.user_id` set; invite `used_at` set
  - `an invite for a manager makes the joiner a manager`
  - `a used code returns null for the next person`; `an expired code returns null`
  - `after 10 wrong codes in an hour even a valid code is throttled` → `INVITE_TOO_MANY_ATTEMPTS`
  - `a user who is already a member gets ALREADY_MEMBER and the invite stays unused`
  - `a removed worker can rejoin with a new invite` → membership `active` again
  - `only the owner can create invites`; `inviting a staff member who already joined fails` → `STAFF_ALREADY_JOINED`
  - `owner changes a member's role and it is audited`; manager calling → `NOT_ALLOWED`; changing the owner membership → `NOT_ALLOWED`
  - `deactivating staff deletes their unused invite`
- [ ] **Step 2:** Run `pnpm db:test` → FAIL.
- [ ] **Step 3:** Write the migration; update types.
- [ ] **Step 4:** Run `pnpm db:test` → all pass.
- [ ] **Step 5: Commit** `feat(db): invite codes, joining and member roles`

---

### Task 3: Punches and selfie storage (database)

**Files:**
- Create: `supabase/migrations/20261223000007_punches.sql`
- Modify: `supabase/tests/harness.ts` (stub `storage` schema), `packages/shared/src/database.types.ts`
- Test: `supabase/tests/006_punches.test.ts`

**Interfaces:**
- Consumes: Task 1 `staff`, memberships with `staff_id`.
- Produces:
  - enums `punch_kind ('in','out')`, `punch_source ('self','manager','kiosk')`
  - `attendance_events(id, business_id, staff_id, kind, punched_at timestamptz not null, device_time timestamptz, server_time timestamptz default now(), lat numeric(9,6), lng numeric(9,6), accuracy_m numeric(7,1), selfie_path text, source punch_source, client_uuid uuid unique, flags text[] default '{}', status text check in ('ok','flagged','approved','rejected'), note text, reviewed_by, reviewed_at, created_by, created_at)`; index `(business_id, staff_id, punched_at)`.
  - `distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns float8` — haversine, R = 6 371 000, immutable.
  - `record_punch(p_client_uuid uuid, p_business_id uuid, p_kind punch_kind, p_device_time timestamptz, p_lat numeric, p_lng numeric, p_accuracy_m numeric, p_mocked boolean, p_offline boolean, p_selfie_path text) returns uuid`
  - bucket `selfies` (private) + policies on `storage.objects`.

`record_punch` rules, in order: existing `client_uuid` → return its id (if it belongs to another staff → `NOT_ALLOWED`); caller needs an active membership in the business with a `staff_id` whose staff row is active → else `NOT_A_STAFF_MEMBER`; `module_enabled(business,'attendance')` → else `MODULE_DISABLED`. Flags: `no_shop_location` (business lat null); `no_location` (p_lat null); `outside_geofence` (both known and `distance_m > geofence_radius_m`); `low_accuracy` (> 100); `mock_location` (p_mocked); `clock_mismatch` (not offline and `|device_time − now()| > 10 min`); `synced_late` (offline and `now() − device_time > 10 min`); `no_selfie` (path null). `punched_at = least(p_device_time, now())` when offline, else `now()`. `status = 'flagged'` if any flag else `'ok'`. `source = 'self'`, `created_by = auth.uid()`.

Storage: `insert into storage.buckets (id, name, public) values ('selfies','selfies', false)`. Helper `is_own_staff_folder(p_business text, p_staff text) returns boolean` (security definer, compares as text, never casts user input). Policies: insert when `bucket_id = 'selfies' and is_own_staff_folder((storage.foldername(name))[1], (storage.foldername(name))[2])`; select when own folder or `has_role(business,'{owner,manager}')` (compare business id as text). Harness stub adds `storage.buckets(id, name, public)`, `storage.objects(id uuid default gen_random_uuid(), bucket_id, name, owner uuid, created_at)` with RLS enabled, `grant select, insert on storage.objects to authenticated`, and `storage.foldername(name text) returns text[]` (all path segments except the last).

Policies on `attendance_events`: select `has_role(business_id,'{owner,manager}')` or the caller's own staff; no client writes.

- [ ] **Step 1: Write the failing tests** in `006_punches.test.ts` (shop at 18.5204, 73.8567, radius 150):
  - `distance between two Pune points 0.0016° of longitude apart is about 169 m` → between 165 and 172
  - `a punch at the shop is ok with no flags and stamped with server time`
  - `a punch about 200 m away is flagged outside_geofence`
  - `a punch for a business without a shop location is kept and flagged no_shop_location`
  - `low accuracy, mock location and a missing selfie are flagged`
  - `an online punch whose device clock is 15 minutes off is flagged clock_mismatch and uses server time`
  - `an offline punch synced 2 hours later keeps its device time and is flagged synced_late`
  - `sending the same client_uuid twice stores one punch and returns the same id`
  - `a deactivated or removed worker is refused with NOT_A_STAFF_MEMBER`; `an owner without a staff record is refused`
  - `punching with attendance switched off fails with MODULE_DISABLED`
  - `a worker sees only their own punches; a manager sees all of the business; another business sees none`
  - `a worker can upload a selfie only into their own folder; the owner can read it; a co-worker cannot`
- [ ] **Step 2:** Run `pnpm db:test` → FAIL.
- [ ] **Step 3:** Extend the harness stub, write the migration, update types.
- [ ] **Step 4:** Run `pnpm db:test` → all pass.
- [ ] **Step 5: Commit** `feat(db): punches with server-side flags and private selfie storage`

---

### Task 4: Holidays and leave (database)

**Files:**
- Create: `supabase/migrations/20261223000008_leave.sql`
- Test: `supabase/tests/007_leave.test.ts`
- Modify: `packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Task 1 `staff`, `shifts`, `business_defaults()`.
- Produces:
  - `holidays(id, business_id, on_date date, name text 1–60, unique (business_id, on_date))` — select members; insert/delete owner or manager (direct, with policies).
  - `leave_types(id, business_id, name text 1–40, paid bool, annual_quota numeric(4,1) null, active bool default true)` — defaults per business, added to `business_defaults()` and backfilled: `Casual leave` paid 12, `Sick leave` paid 6, `Unpaid leave` unpaid null. Select members; update (name, paid, annual_quota, active) and insert owner only.
  - `leave_requests(id, business_id, staff_id, leave_type_id, from_date, to_date, reason text ≤ 200, status text check in ('pending','approved','rejected','cancelled') default 'pending', decided_by, decided_at, decision_note, timestamps)` — select own (staff) or owner/manager; no direct writes.
  - `request_leave(p_business_id uuid, p_leave_type_id uuid, p_from date, p_to date, p_reason text) returns uuid` — caller is active staff of the business (`NOT_A_STAFF_MEMBER`), `leave` module on (`MODULE_DISABLED`), `to ≥ from`, at most 60 days, `from` not more than 30 days in the past (`LEAVE_INVALID_RANGE`), no overlap with own pending/approved (`LEAVE_OVERLAP`), type active and in this business (`NOT_ALLOWED`).
  - `decide_leave(p_request_id uuid, p_approve boolean, p_note text) returns void` — owner/manager; a manager cannot decide their own (`NOT_ALLOWED`); only pending (`LEAVE_NOT_PENDING`); audit `leave.approved` / `leave.rejected`.
  - `cancel_leave(p_request_id uuid) returns void` — own request; pending, or approved with `from_date` after local today; else `LEAVE_NOT_PENDING`.
  - `leave_days(p_staff_id uuid, p_from date, p_to date) returns int` — days in range minus the staff's shift weekly offs and business holidays.
  - `leave_balances(p_staff_id uuid) returns table(leave_type_id uuid, name text, paid boolean, annual_quota numeric, used numeric)` — current calendar year (local), approved requests only; callable by owner/manager of the business or the staff member.

Full days only in v1 (no half-day leave).

- [ ] **Step 1: Write the failing tests** in `007_leave.test.ts`:
  - `every business has Casual (12), Sick (6) and Unpaid leave types`
  - `a worker requests leave and the owner approves it, audited`
  - `overlapping requests are refused` → `LEAVE_OVERLAP`; `to before from, over 60 days, or starting 31 days ago` → `LEAVE_INVALID_RANGE`
  - `a manager cannot approve their own leave`; `deciding twice fails` → `LEAVE_NOT_PENDING`
  - `a worker cancels a pending request, and an approved one only before it starts`
  - `leave days skip Sundays and holidays` → Mon–Sun week with a Wednesday holiday = 5
  - `balances count approved days of this year per type`
  - `managers add and remove holidays; staff cannot`
  - `a worker sees only their own requests`
- [ ] **Step 2:** Run `pnpm db:test` → FAIL.
- [ ] **Step 3:** Write the migration; update types.
- [ ] **Step 4:** Run `pnpm db:test` → all pass.
- [ ] **Step 5: Commit** `feat(db): holidays, leave types, requests and balances`

---

### Task 5: Daily roll-up, board and punch review (database)

**Files:**
- Create: `supabase/migrations/20261223000009_attendance_days.sql`
- Test: `supabase/tests/008_rollup.test.ts`, `supabase/tests/009_review.test.ts`
- Modify: `packages/shared/src/database.types.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4.
- Produces:
  - enum `day_status ('present','half_day','absent','leave','holiday','weekly_off')`
  - `attendance_days(staff_id, on_date, business_id, status day_status, first_in, last_out, worked_minutes int, late_minutes int, ot_minutes int, flags text[], computed_at, override_status day_status null, override_note, overridden_by, overridden_at, primary key (staff_id, on_date))` — select own or owner/manager; no direct writes.
  - `compute_attendance_day(p_staff_id uuid, p_date date, p_now timestamptz default now()) returns public.attendance_days` — internal (not granted).
  - `refresh_attendance_day(p_staff_id uuid, p_date date)` — internal: upsert computed columns, keep override columns.
  - `rollup_attendance(p_business_id uuid, p_date date) returns int` — owner/manager; refreshes every staff active on that date (`join_date ≤ date` and `left_on` null or ≥ date).
  - `rollup_all_yesterday() returns int` — internal; each business's local yesterday. Scheduled by pg_cron `vyapora-attendance-rollup` at `30 19 * * *` UTC (01:00 IST) inside `do $$ … if exists (select 1 from pg_available_extensions where name = 'pg_cron') …$$` (PGlite skips it).
  - `attendance_board(p_business_id uuid, p_date date, p_now timestamptz default now()) returns table(staff_id uuid, name text, designation text, status text, first_in timestamptz, last_out timestamptz, worked_minutes int, late_minutes int, flagged_count int, overridden boolean)` — owner/manager; `status` is the effective day status or `not_in_yet` (today, no punches, `p_now` before shift start + grace). Past dates use stored rows when present, else compute.
  - `my_attendance(p_business_id uuid, p_month date) returns table(on_date date, status text, first_in timestamptz, last_out timestamptz, worked_minutes int, late_minutes int, flags text[])` — the caller's own days of that month up to local today.
  - Review RPCs (owner/manager; a manager cannot act on their own punches/days → `NOT_ALLOWED`; empty note → `NOTE_REQUIRED` except approve; each audited and followed by `refresh_attendance_day` when the date is before local today):
    - `review_punch(p_event_id uuid, p_approve boolean, p_note text)` → status `approved` / `rejected`
    - `correct_punch(p_event_id uuid, p_punched_at timestamptz, p_note text) returns uuid` → rejects the old punch, inserts a `manager` punch of the same kind, status `approved`
    - `add_manual_punch(p_staff_id uuid, p_kind punch_kind, p_punched_at timestamptz, p_note text) returns uuid`
    - `override_attendance_day(p_staff_id uuid, p_date date, p_status day_status, p_note text)` and `clear_attendance_override(p_staff_id uuid, p_date date)`
  - Triggers: leave request status change and holiday insert/delete refresh the affected past days.

Day computation (local day `[p_date, p_date + 1)` in the business timezone; events with status ≠ `rejected`, ordered by `punched_at`):
- Pairing: an `in` opens a pair if none is open (a second `in` is ignored); an `out` closes the open pair (an `out` with none open is ignored and flags `unmatched_out`). A pair still open at the end closes at shift end on that date (0 if the `in` is after it) and flags `missing_out` when `p_date` is before local today; on today it stays open until `p_now`.
- `required = (end_time − start_time) in minutes − break_minutes`.
- No punches: approved leave → `leave`; holiday → `holiday`; weekly off → `weekly_off`; else `absent`.
- With punches: `worked ≥ min_full_day_minutes` → `present`; `≥ min_half_day_minutes` → `half_day`; else `absent` + flag `short_hours`; on approved leave also flag `worked_on_leave`.
- `late_minutes` = minutes from shift start to first `in`, only on working days when first `in` > start + grace; else 0.
- `ot_minutes` = all worked minutes on weekly off/holiday; otherwise `max(0, worked − required)`.
- Flag `has_flagged_punches` when any event has status `flagged`.

- [ ] **Step 1: Write the failing tests** in `008_rollup.test.ts` (General shift 09:00–18:00, grace 10, break 60 → required 480; punches inserted as superuser with explicit `punched_at` in `Asia/Kolkata`):
  - `09:05 in and 18:00 out is present, 535 worked, not late, 55 overtime`
  - `09:25 in is 25 minutes late`
  - `10:00–14:00 is a half day`; `10:00–11:00 is absent with short_hours`
  - `a Sunday without punches is weekly_off; Sunday 10:00–14:00 is a half day with 240 overtime`
  - `a holiday is holiday and approved leave is leave`
  - `an in without an out on a past day closes at 18:00 and is flagged missing_out`
  - `rejected punches are ignored and flagged punches count but mark the day`
  - `a punch at 23:50 IST counts on that date and one at 00:10 IST on the next date`
  - `an override wins over the computed status until it is cleared`
  - `the nightly roll-up creates a row for every active staff member, none before their join date`
  - `the board shows not_in_yet before 09:10 and absent after it, with summary fields`
- [ ] **Step 2: Write the failing tests** in `009_review.test.ts`:
  - `approving a flagged punch records who and when, audited`
  - `rejecting, correcting or adding a punch needs a note` → `NOTE_REQUIRED`
  - `correcting yesterday's punch rejects the old one, adds a manager punch and refreshes the stored day`
  - `a manager cannot review their own punches`; `staff cannot call review functions`
  - `approving leave for last week refreshes those days to leave`
- [ ] **Step 3:** Run `pnpm db:test` → FAIL.
- [ ] **Step 4:** Write the migration; update types.
- [ ] **Step 5:** Run `pnpm db:test` → all pass.
- [ ] **Step 6: Commit** `feat(db): daily attendance roll-up, live board and punch review`

---

### Task 6: Role-aware shell and joining a business (mobile)

**Files:**
- Modify: `packages/modules/src/registry.ts` (+ test), `apps/mobile/src/business/use-my-businesses.ts`, `apps/mobile/src/business/map-rpc-error.ts` (+ test), `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/business/business-switcher.tsx`, locales
- Create: `apps/mobile/src/app/(onboarding)/start.tsx` (start screen; not `index.tsx`, which would clash with `(app)/index.tsx` at `/`; the onboarding layout's `initialRouteName` becomes `start`), `apps/mobile/src/app/(onboarding)/join.tsx`, `apps/mobile/src/business/join-business-screen.tsx` (+ test), `apps/mobile/src/business/onboarding-start-screen.tsx` (+ test), `apps/mobile/src/app/(app)/m/{staff,attendance,leave}/_layout.tsx` and `index.tsx` (temporary "coming soon" bodies)

**Interfaces:**
- Consumes: Task 2 `accept_invite`.
- Produces:
  - `ModuleManifest.forStaff: boolean` (true for `attendance`, `leave`, `payroll`); `modulesForRole(modules: ModuleManifest[], role: Role): ModuleManifest[]` — owner/manager get all, staff only `forStaff`.
  - `MyBusiness.staffId: string | null` (from `memberships.staff_id`).
  - `mapRpcError` maps every new code in Global Constraints to `errors.<camelCase>`.
  - Routes: `/start` (onboarding start screen with "Create a business" and "Join with an invite code"); `/join`; module folders `m/staff`, `m/attendance`, `m/leave` with their own Stack layouts, registered in the app `Tabs` (the dynamic `m/[module]` stays for later modules).
  - `normalizeInviteCode(input: string): string` in `packages/shared/src/invite.ts` (upper-case, remove whitespace) and `isInviteCode(code: string): boolean`.

- [ ] **Step 1: Write the failing tests:**
  - `modulesForRole` — `staff see only attendance, leave and payroll`; `owners and managers see everything enabled`
  - `normalizeInviteCode(' k7p2 qx ') === 'K7P2QX'`; `isInviteCode` rejects `K7P2Q0` (0 not allowed) and 5-character codes
  - `mapRpcError` — one case per new code
  - `OnboardingStartScreen` — `offers both creating a business and joining with a code`
  - `JoinBusinessScreen`: `sends the normalised code`; `an unknown code shows the invalid-code message and stays`; `too many attempts shows the throttle message`; `joining sets the active business and goes home`
- [ ] **Step 2:** Run `pnpm --filter mobile test` and `pnpm --filter @vyapora/modules test` → FAIL.
- [ ] **Step 3:** Implement; the tab bar uses `modulesForRole(modules, active.role)`; the switcher gains "Join with a code" → `/join`.
- [ ] **Step 4:** Run `pnpm turbo run typecheck lint test` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): role-aware tabs and joining a business with an invite code`

---

### Task 7: Staff module (mobile)

**Files:**
- Create: `packages/shared/src/staff.ts` (+ test), `apps/mobile/src/staff/use-staff.ts`, `staff-list-screen.tsx`, `staff-form-screen.tsx`, `staff-detail-screen.tsx` (+ tests), routes `m/staff/index.tsx`, `m/staff/new.tsx`, `m/staff/[id]/index.tsx`, `m/staff/[id]/edit.tsx`
- Modify: locales

**Interfaces:**
- Consumes: Task 1 RPCs and tables, Task 2 `create_invite` / `set_member_role`, Task 6 routes.
- Produces:
  - `staffFormSchema` (zod): `name` trimmed 2–80; `phone` optional `^[0-9+ -]{6,20}$`; `designation` ≤ 40; `joinDate` `YYYY-MM-DD`; `shiftId` uuid optional; `payType` enum; `baseRate` 0–10 000 000; `otRate` optional ≥ 0; `commissionPct` optional 0–100. Type `StaffFormInput`.
  - Hooks: `useStaffList(businessId)`, `useStaff(staffId)`, `useShifts(businessId)`, `useCreateStaff()`, `useUpdateStaff()`, `useSetStaffActive()`, `useCreateInvite()`, `useSetMemberRole()`; query key root `['staff', businessId]`.
  - `inviteMessage(t, businessName, code): string` — i18n `staff.inviteMessage` ("Join {{business}} on Vyapora. Install the app, sign in, choose "Join with an invite code" and enter {{code}}. The code works once and expires in 7 days.").

Screens: list (name, designation, badge `Joined` / `Invite pending` / `Not invited` / `Inactive`; "Add staff" for owners only); form (pay section only for owners; shift picker defaults to the default shift); detail (contact, shift, pay for owners, invite card: create code → large code + Share via `Share.share({ message })`; role switch manager/staff for joined members; Deactivate/Reactivate behind an `Alert` confirmation).

- [ ] **Step 1: Write the failing tests:**
  - `staffFormSchema` — valid input passes; 1-character name, bad phone, negative rate and 101 % commission fail
  - `StaffListScreen` — `shows the right badge for joined, invited, not invited and inactive staff`; `managers do not see Add staff`
  - `StaffFormScreen` — `creates staff with the exact RPC arguments`; `shows the plan-limit message`; `hides pay fields from managers`
  - `StaffDetailScreen` — `creating an invite shows the code and shares the invite message`; `deactivating asks for confirmation first`
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm turbo run typecheck lint test` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): staff list, add/edit, invites and deactivation`

---

### Task 8: Offline punch queue and sync (mobile)

**Files:**
- Create: `apps/mobile/src/attendance/punch-queue.ts`, `sync-punches.ts`, `use-punch-sync.ts` (+ tests)
- Modify: `apps/mobile/jest.setup.js` (in-memory `localStorage` for persisted stores)
- Install: `expo-network`, `expo-file-system`

**Interfaces:**
- Consumes: Task 3 `record_punch`, bucket `selfies`.
- Produces:
  - `QueuedPunch { clientUuid; businessId; staffId; kind: 'in'|'out'; deviceTime: string; lat: number|null; lng: number|null; accuracyM: number|null; mocked: boolean; offline: boolean; selfieUri: string|null; selfieUploaded: boolean; status: 'pending'|'failed'; attempts: number; lastError: string|null }`
  - `usePunchQueue` — Zustand store persisted with `createJSONStorage(() => globalThis.localStorage)` under key `vyapora.punch-queue`; actions `add(p)`, `update(clientUuid, patch)`, `remove(clientUuid)`. The file imports `expo-sqlite/localStorage/install` first (fixes the Phase 0 import-order risk).
  - `syncPunches(deps: SyncDeps): Promise<{ synced: number; failed: number }>` with `SyncDeps { list(): QueuedPunch[]; update; remove; uploadSelfie(path: string, uri: string): Promise<{ error: { message: string; statusCode?: string } | null }>; recordPunch(p: QueuedPunch, selfiePath: string|null): Promise<{ error: { message: string } | null }>; deleteFile(uri: string): Promise<void> }`.
  - `selfiePathFor(p) = \`${businessId}/${staffId}/${clientUuid}.jpg\``.
  - `usePunchSync(): { pendingCount: number; failed: QueuedPunch[]; syncNow(): Promise<void> }` — syncs on mount, when the app becomes active, when the network comes back (`expo-network` listener) and after each enqueue.

Sync rules: pending punches in `deviceTime` order; upload the selfie unless `selfieUploaded` (a "resource already exists" upload error counts as uploaded); then `recordPunch`; success → delete the local file and remove the item; `NOT_A_STAFF_MEMBER`, `MODULE_DISABLED`, `NOT_ALLOWED` → `status 'failed'` with `lastError`, continue with the next; network or other errors → `attempts + 1`, keep pending, **stop** this run. Concurrent calls share one in-flight run.

- [ ] **Step 1: Write the failing tests:**
  - `queued punches survive re-creating the store from storage` (Review Focus 1)
  - `a successful sync uploads the selfie, records the punch, deletes the file and empties the queue`
  - `a network error keeps the punch pending with one attempt and stops the run`
  - `a punch refused with NOT_A_STAFF_MEMBER is marked failed and the next one still syncs` (Review Focus 3)
  - `if the selfie uploaded but recording failed, the retry does not upload again`
  - `an "already exists" upload error counts as uploaded`
  - `two sync calls at once run only once`
  - `punches sync oldest first`
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Install packages and implement.
- [ ] **Step 4:** Run `pnpm turbo run typecheck lint test` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): persisted offline punch queue with idempotent sync`

---

### Task 9: Clock-in, worker home and my attendance (mobile)

**Files:**
- Create: `packages/shared/src/geo.ts` (+ test), `apps/mobile/src/attendance/get-position.ts`, `next-punch-kind.ts` (+ test), `clock-screen.tsx` (+ test), `worker-home.tsx` (+ test), `my-attendance-screen.tsx` (+ test), `use-business-details.ts`, route `m/attendance/clock.tsx`
- Modify: `apps/mobile/src/app/(app)/index.tsx` (staff role → `WorkerHome`), `m/attendance/index.tsx` (staff → `MyAttendanceScreen`), locales, `app.json` (camera + location permission texts via the `expo-camera` and `expo-location` plugins)
- Install: `expo-camera`, `expo-image-manipulator`

**Interfaces:**
- Consumes: Task 8 queue + sync, Task 5 `my_attendance`, Task 3 flag names, Task 6 `MyBusiness.staffId` and role.
- Produces:
  - `distanceM(a: LatLng, b: LatLng): number`; `punchWarnings(shop: { lat: number; lng: number; radiusM: number } | null, pos: { lat: number; lng: number; accuracyM: number; mocked: boolean } | null): PunchWarning[]` with the same names and thresholds as the server (`no_shop_location`, `no_location`, `outside_geofence`, `low_accuracy`, `mock_location`).
  - `getPosition(): Promise<{ ok: true; lat; lng; accuracyM; mocked } | { ok: false; reason: 'denied' | 'timeout' | 'unavailable' }>` — high accuracy, 15 s timeout.
  - `nextPunchKind(lastToday: 'in' | 'out' | null): 'in' | 'out'`.
  - `useBusinessDetails(businessId)` → `{ name, lat, lng, geofenceRadiusM, timezone }`.

Clock screen flow: get position → show warnings (outside: "You are about {{distance}} m from the shop. You can still clock in; your owner will see this.") → front camera → resize to 320 px wide, JPEG 0.6 → copy to `documentDirectory/punches/<clientUuid>.jpg` → `add()` with `offline` = network not reachable → `syncNow()` → back home with a confirmation. Location denied/timeout → explain, "Open settings", "Continue without location". Camera denied → explain, "Open settings", "Clock in without photo". Never block the punch.

Worker home: business name, big Clock in / Clock out button (from today's last punch, queue first, then server), last punch time, "N punches waiting for internet", failed punches with their reason, links to My attendance and My leave. My attendance: month switcher, one row per day (status chip, in/out, worked `h:mm`, late minutes).

- [ ] **Step 1: Write the failing tests:**
  - `distanceM` Pune case ≈ 169 m; `punchWarnings` — one case per warning and `[]` inside the fence
  - `nextPunchKind` — null → in, in → out, out → in
  - `ClockScreen` — `outside the fence shows the distance warning but still allows clocking in`; `denied location offers to continue without it`; `taking the selfie queues a punch with position, offline flag and file path`
  - `WorkerHome` — `shows Clock out after an in today`; `shows how many punches are waiting`; `shows why a punch failed`
  - `MyAttendanceScreen` — `lists days with status, times and worked hours for the chosen month`
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Install packages and implement.
- [ ] **Step 4:** Run `pnpm turbo run typecheck lint test` → PASS; `npx expo export --platform android` bundles.
- [ ] **Step 5: Commit** `feat(mobile): clock-in with selfie and location, worker home and history`

---

### Task 10: Attendance board and review (mobile)

**Files:**
- Create: `apps/mobile/src/attendance/attendance-board-screen.tsx`, `staff-day-screen.tsx`, `shop-location-screen.tsx`, `shifts-screen.tsx`, `note-prompt.tsx`, `use-attendance.ts` (+ tests), routes `m/attendance/[staffId]/[date].tsx`, `m/attendance/shop-location.tsx`, `m/attendance/shifts.tsx`
- Modify: `m/attendance/index.tsx` (owner/manager → board), locales

**Interfaces:**
- Consumes: Task 5 board + review RPCs, Task 9 `useBusinessDetails`, `getPosition`.
- Produces: screens only.

Board: date with previous/next (today by default, no future), summary chips (In, Late, Absent, On leave, Flagged), rows with status chip, in/out, flagged badge; pull to refresh; banner when the business has no location → shop-location screen (use current location, radius 50–1000 in steps of 50, saves `lat`, `lng`, `geofence_radius_m` via the existing column grant); link to Shifts (owner edits times, grace, break, full/half-day minutes, weekly off days). Staff day screen: punches with time, kind, translated flags, selfie thumbnail (signed URL, 60 min), Approve / Reject / Correct time / Add punch / Override day; actions needing a note open `NotePrompt` whose Save stays disabled until the note is non-empty.

- [ ] **Step 1: Write the failing tests:**
  - `AttendanceBoardScreen` — `summarises in, late, absent and flagged`; `shows not_in_yet as "Not in yet"`; `without a shop location shows the set-location banner` (Review Focus 4); `cannot go past today`
  - `StaffDayScreen` — `requests signed URLs for selfies`; `approve calls review_punch`; `reject needs a note before it can be saved`
  - `ShopLocationScreen` — `saves the current position and radius`
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `pnpm turbo run typecheck lint test` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): attendance board, punch review, shop location and shifts`

---

### Task 11: Leave and holidays (mobile)

**Files:**
- Create: `packages/shared/src/leave.ts` (+ test), `apps/mobile/src/leave/use-leave.ts`, `my-leave-screen.tsx`, `leave-request-form.tsx`, `leave-inbox-screen.tsx`, `holidays-screen.tsx` (+ tests), routes `m/leave/new.tsx`, `m/leave/holidays.tsx`
- Modify: `m/leave/index.tsx` (staff → my leave, owner/manager → inbox), locales
- Install: `@react-native-community/datetimepicker`

**Interfaces:**
- Consumes: Task 4 RPCs and tables, Task 10 `NotePrompt`.
- Produces: `leaveRequestSchema` (zod): `leaveTypeId` uuid, `from`/`to` `YYYY-MM-DD` with `to ≥ from`, `reason` ≤ 200. Type `LeaveRequestInput`.

Worker: balances (from `leave_balances`), own requests with status, Cancel where allowed, "Apply for leave" form (type, from, to with date pickers, reason; shows the day count from `leave_days`). Owner/manager: Pending / Decided lists, Approve / Reject (reject asks for a note via `NotePrompt`), Holidays (this year's list, add date + name, remove with confirmation).

- [ ] **Step 1: Write the failing tests:**
  - `leaveRequestSchema` — `to` before `from` fails; 201-character reason fails
  - `LeaveRequestForm` — `submits the request`; `shows the overlap message`
  - `MyLeaveScreen` — `shows balances and lets a pending request be cancelled`
  - `LeaveInboxScreen` — `approves a request`; `rejecting asks for a note`
  - `HolidaysScreen` — `adds a holiday`; `removing asks for confirmation`
- [ ] **Step 2:** Run tests → FAIL.
- [ ] **Step 3:** Install and implement.
- [ ] **Step 4:** Run `pnpm turbo run typecheck lint test` → PASS.
- [ ] **Step 5: Commit** `feat(mobile): leave requests, approvals and holidays`

---

### Task 12: Cloud rollout, generated types and docs

**Files:**
- Modify: `packages/shared/src/database.types.ts` (generated), root `package.json` (`db:types:linked`), `README.md`

- [ ] **Step 1:** Ask the user before touching the cloud project. With their OK: `pnpm exec supabase db push --remote` → migrations 5–9 applied.
- [ ] **Step 2:** Add script `db:types:linked` = `supabase gen types typescript --linked > packages/shared/src/database.types.ts && prettier --write packages/shared/src/database.types.ts`; run it; fix any type errors it reveals.
- [ ] **Step 3:** Run `pnpm turbo run typecheck lint test --force` → all pass.
- [ ] **Step 4:** README: Phase 1 section (how workers join, the `selfies` bucket, the nightly roll-up job, the cloud rollout commands).
- [ ] **Step 5:** With the user's OK, start an EAS preview build.
- [ ] **Step 6: Commit** `chore: generated database types and Phase 1 docs`

---

## Phase 1 done when

On two phones (owner and worker accounts) against the cloud project:
1. Owner adds a staff member, shares the invite; the worker signs in, joins with the code and sees only Home / Attendance / Leave.
2. Worker clocks in with a selfie at the shop (no flags) and once away from it (flagged); clocks in in airplane mode, kills the app, reopens online → the punch syncs once.
3. Owner's board shows who is in, late, absent and flagged; owner approves one flag, corrects one time with a note, and sees both in the audit log.
4. Worker applies for leave; manager approves; the day shows as leave.
5. Next morning the stored days for yesterday match the board.
