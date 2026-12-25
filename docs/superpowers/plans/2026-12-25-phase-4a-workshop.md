# Phase 4a Workshop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vehicles and job cards that solve a workshop's real problems: customer-approved estimates
(no delivery with unapproved lines), a fixed check-in record with photos, a job board with promised
times, mechanics' own job view, delivery into a Phase 3b invoice (stock out), job card PDF, WhatsApp
messages, service-due reminders, vehicle history and re-work marking.

**Architecture:** Three migrations in the 3a/3b style. 21: vehicles, job card counter, job cards,
mechanics, create/update/cancel/status. 22: job lines, approvals, delivery (calls `create_invoice`). 23:
mechanic view, photos bucket and rows, service due/reminded, photo expiry helpers; the existing
`cleanup-selfies` Edge Function also deletes expired job photos. RLS read for owner/manager; every
write through `security definer` RPCs using `assert_access(biz, roles, 'workshop')`. Estimate totals use
`invoiceTotals` from `packages/shared` (same math as the invoice delivery makes). Screens in
`apps/mobile/src/workshop/`, routes in `apps/mobile/src/app/(app)/m/workshop/` (replacing the
`m/[module]` placeholder for `workshop`).

**Tech Stack:** Postgres/Supabase (PGlite + Vitest), Expo Router, TanStack Query, react-hook-form + zod,
jest-expo + RNTL, expo-image-picker + expo-image-manipulator (as advance slips), the Phase 3b PDF
pipeline (`expo-print` on phones, `jspdf` + `html2canvas` on the web), `Linking` for `wa.me` links.

**Spec:** `docs/superpowers/specs/2026-12-25-phase-4a-workshop-design.md` (parent
`docs/superpowers/specs/2026-12-23-vyapora-saas-design.md` §8.7; conventions from
`docs/superpowers/plans/2026-12-25-phase-3b-billing.md`).

## Global Constraints

- Who: owner and manager do everything (module `'workshop'`); delivery also passes through `create_invoice`, which checks `'invoices'`. Role `staff` only via `my_jobs`, `set_job_status` (own assigned jobs) and `add_job_photo` / photo storage (own assigned jobs).
- Tables: `revoke all … from anon, authenticated`, `grant select … to authenticated`, RLS select `public.has_role(business_id, '{owner,manager}')`. RPCs: `security definer`, `set search_path = ''`, `revoke execute … from public, anon`, `grant execute … to authenticated`; internal helpers revoked from `authenticated` too. Errors `raise exception 'UPPER_SNAKE' using errcode = 'P0001'`.
- Registration number: remove spaces/dashes/dots, upper-case, `^[A-Z0-9]{4,12}$` → else `REG_NO_INVALID`; unique per business among active vehicles → `REG_NO_TAKEN`.
- Fuel levels exactly `0, 25, 50, 75, 100` → `INVALID_FUEL_LEVEL`. Km integer 0–9,999,999 → `INVALID_KM`. Complaint 1–500 → `COMPLAINT_REQUIRED` / `TEXT_TOO_LONG`. Mechanics 0–5 active staff of the business → `TOO_MANY_MECHANICS` / `NOT_ALLOWED`.
- Status values `open`, `in_progress`, `ready`, `delivered`, `cancelled`; moves only among the first three via `set_job_status` → else `INVALID_STATUS`; any change to a delivered/cancelled job → `JOB_CLOSED`.
- Lines follow Phase 3b invoice line rules exactly (`inv_qty`, `inv_money`, `bill_gst_rate`, `bill_hsn`, discount ≤ qty×rate, description 1–120, unit from `stock_unit`, `ITEM_ARCHIVED`), max 100 per job (`NO_LINES` reused for >100 → use `TOO_MANY_LINES`).
- Approval methods `in_person`, `phone`, `whatsapp` → `INVALID_APPROVAL_METHOD`. Approver name 1–80 (default customer name).
- Job number `JC-<n>`, n zero-padded to 4, never truncated.
- Check-in fields (odometer, fuel, complaint, condition, belongings, vehicle, customer) never change after creation.
- Photos: bucket `job-photos`, private, `file_size_limit 1048576`, `{image/jpeg}`; path `{business_id}/{job_id}/{uuid}.jpg`; ≤ 10 rows per job → `TOO_MANY_PHOTOS`; stages `check_in`, `work`.
- Audit actions: `vehicle.saved`, `vehicle.archived`, `vehicle.restored`, `job.created`, `job.updated`, `job.status`, `job.cancelled`, `job.delivered`, `job.line_saved`, `job.line_removed`, `job.approved`, `job.photo_added`, `vehicle.reminded`.
- Every user-visible string in en, hi and mr (parity test); new error codes in `apps/mobile/src/business/map-rpc-error.ts`.
- `packages/shared/src/database.types.ts` is hand-updated in each migration's task in the existing generated style (CI flags staleness and offers the generated file as an artifact).
- Every new screen route under `app/(app)` keeps `app-layout-routes.test.ts` green (register `m/workshop` in the Tabs layout).
- C: drive is full: before node/pnpm commands set `TEMP`/`TMP` to `A:\claude-tmp\claude\s\030469175400\scratchpad\tmp` and `npm_config_cache` to `A:\claude-tmp\claude\s\030469175400\scratchpad\npm-cache`.

## Review Focus

1. A line added after approval, then delivery attempted — must fail `UNAPPROVED_LINES`, no invoice number consumed, no stock moved (Task 3).
2. Delivery called twice (double tap / two phones) — second call `JOB_CLOSED`, exactly one invoice (Task 3; job row locked `for update` first).
3. A mechanic calling `my_jobs` / `set_job_status` / `add_job_photo` for a job not assigned to them, or reading `job_cards` / `job_card_lines` tables directly — nothing returned / `NOT_ALLOWED` (Tasks 2, 4).
4. Editing an approved line's rate or qty through `save_job_line` — `LINE_APPROVED`; removing it works and is audited (Task 3).
5. Ids from another business (vehicle, customer, staff, item, job, line, re-work job) passed to any RPC — `NOT_ALLOWED`, nothing written (Tasks 2–4).

---

### Task 1: Shared workshop rules

**Files:** Create `packages/shared/src/workshop.ts`, `packages/shared/src/workshop.test.ts`; modify `packages/shared/src/index.ts`.

**Interfaces — Produces:**
- `FUEL_LEVELS = [0, 25, 50, 75, 100] as const`, `JOB_STATUSES = ['open','in_progress','ready','delivered','cancelled'] as const`, `OPEN_STATUSES = ['open','in_progress','ready'] as const`, `VEHICLE_FUELS = ['petrol','diesel','cng','electric','other'] as const`, `APPROVAL_METHODS = ['in_person','phone','whatsapp'] as const`, `PHOTO_STAGES = ['check_in','work'] as const`, `MAX_JOB_PHOTOS = 10`, `MAX_MECHANICS = 5`.
- `normalizeRegNo(s: string): string | null` (strip spaces, `-`, `.`, upper-case; null unless `^[A-Z0-9]{4,12}$`).
- `formatJobNo(n: number): string` (`1` → `JC-0001`, `12345` → `JC-12345`).
- `whatsappLink(phone: string, text: string): string | null` (`normalizeIndianPhone`, then `https://wa.me/91<10 digits>?text=<encodeURIComponent>`; null for no/invalid phone).
- `isOverdue(promisedAt: string | null, status: JobStatus, now: Date): boolean` (true when promised < now and status is open/in_progress/ready).
- zod: `vehicleSchema` (customerId uuid, regNo via `normalizeRegNo`, make? ≤40, model? ≤40, fuel? in VEHICLE_FUELS, year? 1950..(current year + 1), note? ≤200), `jobCardSchema` (vehicleId, odometerKm int 0..9_999_999, fuelLevel in FUEL_LEVELS, complaint 1..500, conditionNote? ≤500, belongings? ≤200, promisedAt? ISO string, mechanicIds ≤5 unique, reworkOf? uuid), `approvalSchema` (method, approvedBy 1..80, note? ≤200), `deliverySchema` (payment `{ mode, amount?, method }` like `invoiceSchema` minus walk-in rule; partsReturned boolean; nextServiceOn? ISO date; nextServiceKm? int ≥ 0).
- Types `JobStatus`, `FuelLevel`, `VehicleForm`, `JobCardForm`, `ApprovalForm`, `DeliveryForm`.

- [ ] Step 1: failing tests: `normalizeRegNo('mh 12-ab 1234')` → `'MH12AB1234'`, `'AB1'` → null, `'MH12AB12345678'` → null; `formatJobNo(1)` / `(10000)`; `whatsappLink('+91 98765 43210','Hi & bye')` → `'https://wa.me/919876543210?text=Hi%20%26%20bye'`, `whatsappLink('', 'x')` → null; `isOverdue` for past/future/delivered/null; schema accept/reject cases for each schema (fuel 30 rejected, 6 mechanics rejected, complaint '' rejected, part payment 0 rejected).
- [ ] Step 2: run `pnpm --filter @vyapora/shared test` → FAIL (module missing).
- [ ] Step 3: implement; export from `index.ts`.
- [ ] Step 4: tests PASS; typecheck.
- [ ] Step 5: commit `feat(shared): workshop rules, job numbers and WhatsApp links`.

### Task 2: Vehicles and job cards (migration 21)

**Files:** Create `supabase/migrations/20261225000021_workshop_jobs.sql`, `supabase/tests/022_workshop_jobs.test.ts`; modify `supabase/tests/fixtures.ts` (helpers), `packages/shared/src/database.types.ts`.

**Interfaces — Produces (SQL):**
- Tables `vehicles` (id, business_id, customer_id not null, reg_no, make, model, fuel, year, last_km int, next_service_on date, next_service_km int, reminded_on date, note, active, created_at, updated_at; unique (business_id, reg_no) where active), `job_card_counters` (business_id pk, next_no), `job_cards` (id, business_id, number, seq, vehicle_id, customer_id, status, odometer_km, fuel_level, complaint, condition_note, belongings, promised_at timestamptz, note, prices_include_gst, rework_of → job_cards, parts_returned boolean default false, invoice_id → invoices, created_by, created_at, updated_at, started_at, ready_at, delivered_at, cancelled_at, cancel_reason), `job_card_staff` (job_card_id, staff_id, business_id; pk (job_card_id, staff_id)).
- `save_vehicle(p_business_id uuid, p_vehicle_id uuid, p_customer_id uuid, p_reg_no text, p_make text, p_model text, p_fuel text, p_year int, p_note text) returns uuid`; `set_vehicle_active(p_vehicle_id uuid, p_active boolean) returns void` (restore re-checks `REG_NO_TAKEN`).
- `create_job_card(p_business_id uuid, p_vehicle_id uuid, p_odometer_km int, p_fuel_level int, p_complaint text, p_condition_note text, p_belongings text, p_promised_at timestamptz, p_mechanic_ids uuid[], p_rework_of uuid, p_prices_include_gst boolean) returns uuid` — raises vehicle `VEHICLE_ARCHIVED`, rework `INVALID_REWORK` (must be delivered, same vehicle, delivered ≤ 365 days ago); sets vehicle `last_km = greatest(last_km, km)`.
- `update_job_card(p_job_id uuid, p_promised_at timestamptz, p_mechanic_ids uuid[], p_note text, p_prices_include_gst boolean) returns void`.
- `set_job_status(p_job_id uuid, p_status text) returns void` — owner/manager, or staff assigned (via `my_staff_id`); sets `started_at` once, `ready_at` each time ready.
- `cancel_job_card(p_job_id uuid, p_reason text) returns void`.
- Internal `job_for_change(p_job_id uuid) returns job_cards` (locks, `NOT_ALLOWED` / `JOB_CLOSED`, assert owner/manager + workshop).
- View `job_board` (security_invoker): job columns + reg_no, make, model, customer name/phone, mechanic names (text[]), `needs_ok` (count of unapproved lines — defined in migration 22 by `create or replace view`; in 21 it is 0), estimate total placeholder (migration 22).

- [ ] Step 1: tests in `022_workshop_jobs.test.ts`: vehicle save/normalise/duplicate/restore-duplicate, cross-business customer → NOT_ALLOWED, staff role → NOT_ALLOWED, workshop module disabled → MODULE_DISABLED; job create numbering `JC-0001`, `JC-0002`; check-in validation errors (km, fuel 30, empty complaint, 6 mechanics, staff of other business); last_km never decreases; rework rules; update keeps check-in fields; status moves and timestamps; assigned staff can move status, unassigned staff `NOT_ALLOWED`; cancel needs reason, closed job → `JOB_CLOSED`; staff can't select from `job_cards`/`vehicles`; audit rows written.
- [ ] Step 2: `pnpm --filter @vyapora/db test -- 022` (or the repo's db test command) → FAIL.
- [ ] Step 3: write the migration; update types.
- [ ] Step 4: tests PASS (whole db suite).
- [ ] Step 5: commit `feat(db): vehicles and job cards with fixed check-in, mechanics and status`.

### Task 3: Lines, approvals and delivery (migration 22)

**Files:** Create `supabase/migrations/20261225000022_workshop_lines.sql`, `supabase/tests/023_workshop_lines.test.ts`; modify types.

**Interfaces — Produces:**
- Tables `job_card_approvals` (id, business_id, job_card_id, method, approved_by, total numeric(14,2), note, recorded_by, approved_at), `job_card_lines` (id, business_id, job_card_id, position, kind `part`|`labour`, item_id, description, unit, hsn, qty, rate, discount, gst_rate, approval_id → approvals, created_by, created_at).
- `save_job_line(p_job_id uuid, p_line_id uuid, p_kind text, p_item_id uuid, p_description text, p_unit text, p_hsn text, p_qty numeric, p_rate numeric, p_discount numeric, p_gst_rate numeric) returns uuid` (item line takes description/unit/hsn defaults from the item like `create_invoice`; labour lines can't have an item → `INVALID_LINE`; `LINE_APPROVED`, `TOO_MANY_LINES`).
- `remove_job_line(p_line_id uuid) returns void`.
- `job_estimate(p_job_id uuid) returns jsonb` internal: `{subtotal,cgst,sgst,round_off,grand_total,unapproved_total}` using the same math as `create_invoice` (factor a shared SQL helper `bill_line_amounts(qty, rate, discount, gst_rate, charge_gst, include) returns table(taxable, cgst, total)` used by the estimate; `create_invoice` itself stays unchanged).
- `approve_job_estimate(p_job_id uuid, p_method text, p_approved_by text, p_note text) returns uuid`.
- `deliver_job_card(p_job_id uuid, p_payment_mode text, p_payment_amount numeric, p_payment_method text, p_parts_returned boolean, p_next_service_on date, p_next_service_km int) returns uuid` (invoice id) — locks the job, checks lines/approvals, builds the `create_invoice` lines JSON, calls `public.create_invoice(...)`, updates job and vehicle, audits.
- `create or replace view job_board` adding `needs_ok int` and `estimate_total numeric`.

- [ ] Step 1: tests: line validation mirrors invoice errors; item from other business → NOT_ALLOWED; approve sets approval on all pending lines and records total; second approve with nothing pending → NOTHING_TO_APPROVE; editing approved line → LINE_APPROVED; removing approved line OK + audit; deliver with pending line → UNAPPROVED_LINES and `invoice_counters` unchanged; deliver happy path: invoice lines equal job lines (part with item → item line with movement, stock down; free-text part/labour → text lines), totals equal `job_estimate`, payment mode full/part/none, job delivered + parts_returned + vehicle next service; deliver twice → JOB_CLOSED; deliver with no lines → NO_LINES; deliver on business without `invoices` module → MODULE_DISABLED and nothing written; prices-include toggle honoured; the shared `BILLING_VECTORS` produce the same `job_estimate` totals.
- [ ] Step 2: run → FAIL. Step 3: implement + types. Step 4: PASS. Step 5: commit `feat(db): job lines, customer approvals and delivery into an invoice`.

### Task 4: Mechanic view, photos, service due and photo expiry (migration 23)

**Files:** Create `supabase/migrations/20261225000023_workshop_photos_service.sql`, `supabase/tests/024_workshop_photos_service.test.ts`; modify `supabase/functions/cleanup-selfies/cleanup.ts` (+ `index.ts` if needed), `supabase/tests/cleanup-selfies.test.ts`, types.

**Interfaces — Produces:**
- `my_jobs(p_business_id uuid) returns jsonb` (array, assigned open jobs, fields per spec, no money; lines `[{description, qty, unit, kind}]`; photos `[{id, path, stage}]`).
- Bucket `job-photos`; `job_photo_folder(p_business text, p_job text) returns boolean` (owner/manager of business, or staff assigned to that job of that business); storage insert/select policies with it.
- Table `job_photos` (id, business_id, job_card_id, path unique, stage, created_by, created_at, deleted_at); RLS read: owner/manager, or assigned staff.
- `add_job_photo(p_job_id uuid, p_path text, p_stage text) returns uuid` (`INVALID_PHOTO_PATH` unless path starts with `{biz}/{job}/` and ends `.jpg`; `TOO_MANY_PHOTOS`; closed jobs allowed? — no: `JOB_CLOSED`).
- `service_due(p_business_id uuid) returns setof jsonb`-style table: vehicle id, reg_no, make, model, customer name/phone, next_service_on, next_service_km, last_km (due window per spec).
- `mark_vehicle_reminded(p_vehicle_id uuid) returns void`.
- `expired_job_photo_paths(p_limit int) returns setof text`, `mark_job_photos_deleted(p_paths text[]) returns int` (service_role only).
- Edge function: after the selfie pass, list `expired_job_photo_paths`, remove from bucket `job-photos` in batches, then `mark_job_photos_deleted`.

- [ ] Step 1: tests: my_jobs returns only assigned open jobs and no rate/total keys; unassigned/other business → empty / NOT_A_STAFF_MEMBER; staff can't read job_photos of others; add_job_photo path checks and 10-limit; service_due window (7 days ahead, 60 days back, reminded in last 7 days excluded, archived excluded); mark reminded; expired paths only for jobs closed > 90 days and orphans > 90 days; edge function unit test removes both buckets' paths.
- [ ] Step 2: FAIL. Step 3: implement + types. Step 4: PASS. Step 5: commit `feat(db): mechanics' job view, job photos with expiry, service-due reminders`.

### Task 5: App plumbing

**Files:** Create `apps/mobile/src/workshop/use-workshop.ts`, `apps/mobile/src/workshop/workshop-test-data.ts`; modify `packages/modules/src/registry.ts` (`STAFF_MODULES` += `'workshop'`, + test), `apps/mobile/src/business/map-rpc-error.ts` (+ test), `apps/mobile/src/i18n/locales/{en,hi,mr}.json` (`workshop.*`, `errors.*`), `apps/mobile/src/app/(app)/_layout.tsx` (`m/workshop`), create route folder `app/(app)/m/workshop/` (`_layout.tsx` Stack, `index.tsx`).

**Interfaces — Produces (hooks, all TanStack Query, keys under `['workshop', biz, …]`):** `useVehicles(biz, search, filter)`, `useVehicle(id)` (vehicle + jobs history), `useSaveVehicle()`, `useSetVehicleActive()`, `useJobBoard(biz, filter, search)`, `useJob(id)` (job + lines + approvals + photos + mechanics), `useCreateJob()`, `useUpdateJob()`, `useSetJobStatus()`, `useCancelJob()`, `useSaveJobLine()`, `useRemoveJobLine()`, `useApproveEstimate()`, `useDeliverJob()`, `useMyJobs(biz)`, `useAddJobPhoto()`, `useServiceDue(biz)`, `useMarkReminded()`, `useWorkshopToday(biz)` (counts for the home card). Mutations invalidate the workshop keys, and delivery also invalidates billing and inventory keys.

- [ ] Steps: tests first for map-rpc-error codes, registry staff visibility, hook query shapes with `fakeQuery`; implement; i18n parity green; commit `feat(mobile): workshop data hooks, error messages and route`.

### Task 6: Vehicles and service due screens

**Files:** `workshop/vehicles-screen.tsx`, `vehicle-form-screen.tsx`, `vehicle-screen.tsx` (details + job history with re-work badges + "New job"), `service-due-screen.tsx`, `whatsapp.ts` (`openWhatsApp(phone, text)` via `Linking.openURL(whatsappLink(...))`, returns false when no phone); routes `m/workshop/vehicles/{index,new,[id]/index,[id]/edit}.tsx`, `m/workshop/service-due.tsx`; tests for each screen.

- [ ] Steps: failing screen tests (search by reg no, normalised save, duplicate error shown, history order, due list WhatsApp + mark reminded) → implement → pass → commit `feat(mobile): vehicles, history and service-due reminders`.

### Task 7: Job board, new job, home card

**Files:** `workshop/job-board-screen.tsx` (route `m/workshop/index.tsx`), `new-job-screen.tsx` (route `m/workshop/new.tsx`: customer picker → vehicle picker/inline add → check-in fields with fuel chips → photos (check_in) → mechanics chips → promised date/time → re-work picker from the vehicle's recent delivered jobs), `workshop-today-card.tsx` (Home), `staff-picker` chips; tests.

- [ ] Steps: failing tests (board filters, overdue red label, needs-OK badge, new job validation + submit payload, home card counts and navigation) → implement → pass → commit `feat(mobile): job board, new job with check-in record, home card`.

### Task 8: Job page

**Files:** `workshop/job-screen.tsx` (route `m/workshop/jobs/[id].tsx`), `job-line-sheet.tsx` (reuses `InvoiceLineEditor` / `ItemPicker` from billing with a part/labour toggle), `approval-sheet.tsx`, `job-photos.tsx` (thumbnails via signed URLs, add photo via camera; shared with My jobs); tests.

- [ ] Steps: failing tests (check-in shown read-only, live totals equal `invoiceTotals`, approved lines locked with lock label, pending total banner, approve sheet payload, status buttons, edit promised/mechanics, cancel with reason, closed job read-only with invoice link) → implement → pass → commit `feat(mobile): job page with lines, customer approvals, status and photos`.

### Task 9: Delivery, job card PDF, WhatsApp

**Files:** `workshop/deliver-sheet.tsx`, `job-card-html.ts` (+ test), use `shareInvoice`/`downloadInvoice` from billing for the PDF (rename-free reuse: they take `(html, fileName)`), WhatsApp buttons on the job page ("Send estimate", "Car ready"); tests.

- [ ] Steps: failing tests (deliver disabled with pending lines and explains why, payload incl. next service default +6 months, navigates to invoice after; PDF HTML contains check-in record, approvals, parts-returned line, estimate wording; WhatsApp texts) → implement → pass → commit `feat(mobile): deliver into invoice, job card PDF and WhatsApp messages`.

### Task 10: Mechanic "My jobs"

**Files:** `workshop/my-jobs-screen.tsx`; `m/workshop/index.tsx` renders it for role `staff`; tests.

- [ ] Steps: failing tests (only own jobs, no prices rendered, Start/Ready buttons call `set_job_status`, add work photo) → implement → pass → commit `feat(mobile): mechanics see their jobs and mark them started or ready`.

### Task 11: Docs and full check

- [ ] README: Phase 4a section (what it does, cloud steps: `supabase db push --remote` for migrations 21–23, `supabase functions deploy cleanup-selfies`).
- [ ] `pnpm turbo run typecheck lint test --concurrency=1 --force` → 14/14 successful.
- [ ] Commit `docs: Phase 4a workshop in README`.
