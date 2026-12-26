# Phase 4b: dashboards and Tuition — implementation plan

**Goal:** a Home per business type, and the Tuition module (students, batches, fees with receipts, batch
attendance with parent alerts).

**Spec:** `docs/superpowers/specs/2026-12-26-phase-4b-dashboards-tuition-design.md`

**Architecture:** same as Phase 4a: Postgres tables + security-definer RPCs with `assert_access` and audit
rows (DB tests on PGlite in `supabase/tests`), zod schemas in `packages/shared`, TanStack Query hooks and
plain screens in `apps/mobile/src/tuition`, routes in `src/app/(app)/m/tuition`, i18n en/hi/mr.

## Global constraints

- Money: numeric(14,2), ₹, rounding to paise; amounts 0–1,000,000 per due.
- Errors raised as `P0001` codes in CAPS, mapped by `mapRpcError` to `errors.*` i18n keys.
- No direct table access for staff; teachers use `my_batches` / `batch_roster` / `mark_batch_attendance`.
- Screens use existing components only (no visual redesign).
- Never commit on main; no Claude attribution in commits.

## Tasks

1. **Migration 24 `tuition_core`**: settings, students, batches, enrollments, fee_dues; `save_student`,
   `set_student_active`, `save_batch`, `set_batch_active`, `enroll_student`, `end_enrollment`,
   `tu_sync_dues`, `adjust_fee_due`, `save_tuition_settings`; RLS. Tests `025_tuition_core.test.ts`: create/
   validate, capacity, duplicate enrolment, monthly sync idempotent across months, course instalment split
   (1000/3 → 333.33, 333.33, 333.34), leaving drops unpaid future dues, adjust below paid refused, other
   business refused, staff refused, module off refused.
2. **Migration 25 `tuition_fees`**: receipts + lines + counter, `collect_fee`, `cancel_fee_receipt`,
   `fee_dues_list`, `mark_fee_reminded`. Tests `026_tuition_fees.test.ts`: oldest-first allocation, chosen
   dues only, over-payment refused, future date refused, numbering per FY, cancel reverses, cancel twice
   refused.
3. **Migration 26 `tuition_attendance`**: sessions, attendance, `mark_batch_attendance`, `my_batches`,
   `batch_roster`, `tuition_today`, `student_attendance_summary`. Tests `027_tuition_attendance.test.ts`:
   mark/re-mark, only enrolled students, teacher own batch today/yesterday only, other teacher refused,
   future date refused, today counts (unmarked, due, collected), roster shows no money.
4. **Shared `tuition.ts`**: zod schemas (student, batch, enrol, collect, adjust), `splitInstalments`,
   `batchRunsOn(days, date)`, message builders; registry: tuition visible to staff. Unit tests.
5. **Mobile students & batches**: hooks, list/form/detail screens, enrol sheet, routes. RNTL tests.
6. **Mobile fees**: dues screen, collect sheet, receipt screen + PDF html, receipts list, adjust sheet. Tests.
7. **Mobile attendance**: mark-attendance screen with absent alerts, teacher home. Tests.
8. **Dashboards**: Home per type/role, tuition today card, staff today card, quick actions, teacher and
   mechanic cards. Tests.
9. **Finish**: regenerate DB types, i18n parity, README section, typecheck/lint/all tests.
