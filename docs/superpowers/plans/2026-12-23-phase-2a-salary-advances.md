# Phase 2a — Salary & Advances Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An owner works out a month's salary for every pay type from attendance in minutes, with advances recovered automatically, bonuses and fines, a draft they can adjust, a finalize that locks the month, and payslip PDFs shared on WhatsApp; every worker sees their own payslips and advances.

**Architecture:**
- **Salary maths:** pure TypeScript in a new `packages/payroll` package, unit tested with Vitest.
- **Inputs to the draft:** the server gathers each staff member's days, pay, adjustments and advances in one RPC, `payroll_inputs`. The owner's phone runs the engine to make the draft, and `save_payroll_draft` stores it.
- **Finalize:** the server checks the draft still matches the inputs (a fingerprint), writes the advance recoveries and locks the month.
- **Lock enforcement:** triggers on the attendance, leave and holiday tables enforce the lock, so the Phase 1 RPCs already on the cloud need no rewrite.
- **App:** advances on the staff pages, a Payroll module (month list → draft → finalized payslips), and "My salary" for workers.

**Tech Stack:**
- Supabase Postgres: RLS, security-definer RPCs, triggers, Storage.
- Vitest, plus PGlite for the database tests.
- Expo SDK 58: `expo-print`, `expo-sharing`, `expo-image-picker`.
- App libraries: TanStack Query, React Hook Form + Zod, i18next.

**Spec:** `docs/superpowers/specs/2026-12-23-vyapora-saas-design.md`. The parts it implements:
- §8.4 Payroll
- §8.4a Salary advances
- §9 "Money to staff"
- §11 payroll tests
- §12 Phase 2, salary half

It builds on Phase 1 (`docs/superpowers/plans/2026-12-23-phase-1-staff-attendance.md`, decisions in `docs/superpowers/decisions/2026-12-23-phase-1-decisions.md`).

**Branch:** `phase-2-payroll`, created from `main` after Phase 1.

## Decisions taken with the user

- **Split.** Salary and advances come first (this plan). Kiosk mode and the 90-day selfie cleanup get the next plan.
- **When salary can be worked out.** A month's salary can be worked out **only after the month has ended**: local today > the month's last day. Otherwise the server raises `PAYROLL_MONTH_NOT_OVER`.

## Calls made in this plan (the user reviews these with the plan)

- **Where the maths runs.** Salary is computed **on the phone** with `packages/payroll`, not in an Edge Function. Edge Functions can't be tested on this machine (no Docker), and the owner may change any draft line anyway, so the draft is the owner's word. The server checks what it must: staff belong to the business, net ≥ 0, advance recovery ≤ outstanding, and the inputs haven't changed since the draft.
- **Commission.** There are no invoices or appointments until Phases 3–4, so in 2a commission is entered by hand each month as an adjustment of kind `commission`.
- **Paid days.** Paid days for **monthly pay on calendar days** (the default):
  - present = 1, half day = ½;
  - paid leave, holiday and weekly off = 1 each;
  - absent and unpaid leave = 0.
  - Days before joining or after leaving don't count.
  - Pay = `base × paid days ÷ days in month`.
- **Paid days with a fixed 26 or 30.** Monthly pay with a fixed 26 or 30 (business setting) **does not count weekly offs**: paid days = present + ½ half days + paid leave + holidays. Pay = `base × min(paid days, N) ÷ N`, so a full month pays exactly `base`, and each missed working day costs `base ÷ N`.
- **Daily and hourly pay.**
  - Daily: `rate × (present + ½ × half days)`.
  - Hourly: `rate × worked hours`.
  - Overtime: `ot_rate × overtime hours`, only when an OT rate is set. Hourly staff with an OT rate get their base on (worked − overtime) minutes, so overtime isn't paid twice.
- **Money precision.** Money is computed in **paise (integers)** and stored as `numeric(12,2)`. Each line is rounded to the paisa, and nothing is rounded to whole rupees.
- **Advance start month.** An advance is first recovered from the salary **of the month it was given in**. An advance given on 12 Jan comes off January's salary, which is worked out from 1 Feb. The owner can choose a later start month.
- **Several open advances.** Recoveries, repayments and reversals apply to a person's active advances **oldest first** (`given_on`, then `created_at`).
- **Changing data after finalize.** Once a month is finalized, manual changes to its attendance, leave, holidays and adjustments raise `PAYROLL_LOCKED`. A worker's own punch that syncs late into a finalized month is **still recorded** (punches are never rejected), with the new flag `after_payroll`.
- **Unlocking.** Unlock is owner-only and needs a reason. It reverses that run's advance recoveries and keeps "paid" marks.
- **Not in 2a:**
  - **Push notifications for a new advance.** Expo Go can't receive remote push on Android, so this needs a development build. The worker sees new advances in the app instead.
  - **`leave_balances` and statutory deductions.**

## Global Constraints

- Everything in the Phase 0 and Phase 1 Global Constraints still holds:
  - explicit grants (`revoke all … from anon, authenticated` **before** the grants on every new table);
  - security-definer RPCs with `set search_path = ''` and UPPER_SNAKE `P0001` errors;
  - an audit log for every manual change;
  - en/hi/mr parity;
  - packages that run in Expo Go;
  - India time.
- **Who can do payroll (§2, §8.4a).** Only the owner, or a manager whose membership has `payroll_access = true` (off by default; only the owner can switch it on). Helper `can_payroll(business_id)` decides every payroll and advance read and write. **Unlock is owner-only.**
- **What workers see.** Workers read only their own advances, advance transactions and **finalized** payslips. They never see drafts, other people's pay, or anything when payroll access is missing.
- **Advance recovery modes (§8.4a).**
  - `full` (default): the whole outstanding amount from the next salary.
  - `instalment`: a fixed amount per month. "Split over N months" is entered as `ceil(amount ÷ N)` per month.
  - `manual`: 0 unless the owner enters an amount on the draft.
- **Advance recovery limits (§8.4a).** Recovery is **capped at the net pay before advances**, and the rest carries forward. Advances are never hard-deleted, only voided with a reason, and only while nothing has been recovered or repaid.
- **Outstanding balance** = amount − recoveries − repayments + reversals. Status is `settled` at 0, `active` above it, or `void`.
- **Payslip lines.** Each line has a `code` from `base`, `overtime`, `bonus`, `commission` (earnings) and `fine`, `deduction`, `advance` (deductions). Amounts are stored positive, and the code gives the sign. The server derives gross, deductions and net from the lines.
- **New error codes**, each mapped in the app as `errors.<camelCase>`:
  - `PAYROLL_MONTH_NOT_OVER`
  - `PAYROLL_FINALIZED`
  - `PAYROLL_NOT_FINALIZED`
  - `PAYROLL_STALE`
  - `PAYROLL_LOCKED`
  - `PAYSLIP_NEGATIVE`
  - `ADVANCE_RECOVERY_TOO_HIGH`
  - `ADVANCE_HAS_RECOVERIES`
  - `REPAYMENT_TOO_HIGH`
  - `INSTALMENT_REQUIRED`
  - `PERIOD_DAYS_INVALID`
- **Audit actions:**
  - `advance.recorded`, `advance.voided`, `advance.repaid`
  - `adjustment.added`, `adjustment.deleted`
  - `payroll.draft_saved`, `payroll.finalized`, `payroll.unlocked`
  - `payslip.paid`
  - `member.payroll_access`
  - `payroll.settings`
- **Advance slips.** Photos go in the private bucket `advance-slips`, path `{business_id}/{staff_id}/{advance_id}.jpg`, limit 1 MB, `image/jpeg`. They're read through signed URLs (60 min).
- **Payslip PDFs.** Made on the phone with `expo-print` from HTML and shared with `expo-sharing`; the share sheet offers WhatsApp. They are not stored on the server.
- **Money display.** Indian format: `formatMoney(1234567.5)` → `₹12,34,567.50`.
- **Test commands:**
  - database: `pnpm db:test -- tests/<file>`
  - engine: `pnpm --filter @vyapora/payroll test`
  - app: `pnpm --filter mobile test -- <path>`
  - full check: `pnpm turbo run typecheck lint test --concurrency=1`, with the Expo dev server stopped.

## Review Focus

1. **Someone joins or leaves mid-month.** They're paid only for the days they were employed, under every pay type and both period settings. Tests: Task 1 (engine) + Task 3 (`payroll_inputs` returns only employed days).
2. **An advance bigger than the month's pay.** The deduction stops at the net pay, and next month's draft deducts what's left. Tests: Task 1 + Task 3 (finalize month 1, draft month 2).
3. **Finalize → unlock → finalize again.** Recoveries are counted once, and the balance ends where a single finalize would leave it. Test: Task 3.
4. **Attendance, an adjustment or an advance changes between draft and finalize.** Finalize refuses with `PAYROLL_STALE`, and saving a recalculated draft fixes it. Test: Task 3.
5. **An offline punch from a finalized month syncs late.** The punch is stored with `after_payroll`, and manual edits to that day raise `PAYROLL_LOCKED`. Test: Task 4.

---

### Task 1: Salary engine (`packages/payroll`)

**Files:**
- Create: `packages/payroll/package.json` (`@vyapora/payroll`, same scripts and devDependencies as `@vyapora/shared`), `packages/payroll/tsconfig.json` (extends `../../tsconfig.base.json`), `packages/payroll/src/index.ts`, `packages/payroll/src/engine.ts`, `packages/payroll/src/money.ts`
- Test: `packages/payroll/src/engine.test.ts`, `packages/payroll/src/money.test.ts`
- Modify: `apps/mobile/package.json` (add `"@vyapora/payroll": "workspace:*"`), then `pnpm install`

**Interfaces:**
- Produces (exported from `@vyapora/payroll`):
  - `type DayStatus = 'present' | 'half_day' | 'absent' | 'leave' | 'holiday' | 'weekly_off'`
  - `interface PayDay { date: string; status: DayStatus; paidLeave: boolean; workedMinutes: number; otMinutes: number }`
  - `type PeriodDays = 'calendar' | 26 | 30`
  - `type AdjustmentKind = 'bonus' | 'commission' | 'fine' | 'deduction'`
  - `interface OpenAdvance { id: string; givenOn: string; outstanding: number; recoveryMode: 'full' | 'instalment' | 'manual'; instalmentAmount: number | null; startMonth: string }`
  - `interface StaffPayInput { staffId: string; name: string; payType: 'monthly' | 'daily' | 'hourly'; baseRate: number; otRate: number | null; days: PayDay[]; adjustments: { kind: AdjustmentKind; amount: number; note: string | null }[]; advances: OpenAdvance[] }`
  - `interface PayrollInputs { month: string /* YYYY-MM-01 */; daysInMonth: number; periodDays: PeriodDays; staff: StaffPayInput[] }` (exactly what Task 3's `payroll_inputs` returns, camelCased by the app)
  - `type LineCode = 'base' | 'overtime' | 'bonus' | 'commission' | 'fine' | 'deduction' | 'advance'`
  - `interface PayLine { code: LineCode; amount: number; note: string | null; edited?: boolean }`
  - `interface DaySummary { paidDays: number; present: number; halfDay: number; absent: number; paidLeave: number; unpaidLeave: number; holiday: number; weeklyOff: number; workedMinutes: number; otMinutes: number }`
  - `interface PayslipDraft { staffId: string; name: string; lines: PayLine[]; days: DaySummary; gross: number; deductions: number; net: number; advanceOutstanding: number }`
  - `computePayslip(input: StaffPayInput, month: string, daysInMonth: number, periodDays: PeriodDays): PayslipDraft`
  - `computePayroll(inputs: PayrollInputs): PayslipDraft[]`
  - `totals(lines: PayLine[]): { gross: number; deductions: number; net: number }`
  - `EARNING_CODES`, `DEDUCTION_CODES` (readonly arrays)
  - `toPaise(rupees: number): number`, `fromPaise(paise: number): number`
  - `formatMoney(rupees: number): string` (en-IN, INR, always 2 decimals)

Rules are in "Calls made" above. Lines with amount 0 are left out, except `base`, which is always present. The advance line is `min(due, max(0, gross − fines − other deductions))`, where due is the sum over advances with `startMonth ≤ month`:
- full → outstanding
- instalment → `min(instalmentAmount, outstanding)`
- manual → 0

- [ ] **Step 1: Write the failing tests.** All amounts in rupees; month `2026-01-01` has 31 days:
  - `monthly, calendar: a full month with 4 weekly offs pays the whole base` (base 31000 → base line 31000)
  - `monthly, calendar: 2 absences and 1 half day on 31000 pay 31000 × 28.5 / 31` → `28500`
  - `monthly, calendar: unpaid leave is not paid, paid leave is` (2 paid + 1 unpaid leave on 31000 → 30000)
  - `monthly, calendar: joining on the 16th pays only the 16 employed days` (days list holds 16 days, all present or weekly off → 16000)
  - `monthly, calendar: leaving on the 10th pays only the 10 employed days` (days list holds 10 days → 10000)
  - `monthly, 26 days: a full month pays exactly base; each absence costs base ÷ 26` (26000 base, 27 working days present → 26000; with 2 absent of 27 → 25000)
  - `monthly, 26 days: weekly offs are not paid days` (joiner on the 16th with 14 working days present → 26000 × 14 / 26 = 14000)
  - `daily: rate × (present + half ÷ 2), leave and holidays unpaid` (rate 800, 20 present, 2 half, 1 paid leave → 16800)
  - `hourly: rate × worked hours; with an OT rate, overtime minutes move to the overtime line` (rate 100, 9000 worked minutes of which 600 overtime, OT rate 150 → base 14000, overtime 1500)
  - `overtime line only when an OT rate is set` (monthly, 120 OT minutes, otRate null → no overtime line; otRate 200 → 400)
  - `bonus and commission add; fine and deduction subtract` → gross / deductions / net match
  - `advance in full is deducted when it fits` (net before advance 20000, outstanding 5000 → advance 5000, net 15000)
  - `advance deduction is capped at net pay; the rest stays outstanding` (net before advance 3000, outstanding 5000 → advance 3000, net 0, `advanceOutstanding` 5000)
  - `instalment recovers min(instalment, outstanding); manual recovers nothing` (1000/month with 600 outstanding → 600; manual → no advance line)
  - `an advance starting next month is not recovered yet`
  - `several open advances add their dues together`
  - `amounts are exact to the paisa` (base 10000 on 31 days with 1 absence → `9677.42`; `0.1 + 0.2` style sums don't drift)
  - `formatMoney(1234567.5) === '₹12,34,567.50'` and `formatMoney(0) === '₹0.00'`
- [ ] **Step 2:** `pnpm --filter @vyapora/payroll test` → FAIL (module not found).
- [ ] **Step 3:** Implement `engine.ts` and `money.ts` as specified, with internal maths in integer paise.
- [ ] **Step 4:** `pnpm --filter @vyapora/payroll test` → PASS. Then `pnpm --filter @vyapora/payroll typecheck` and `lint` → clean.
- [ ] **Step 5:** Commit `feat(payroll): salary engine for monthly, daily and hourly pay with advances`.

### Task 2: Payroll access, advances and adjustments (database)

**Files:**
- Create: `supabase/migrations/20261223000010_advances.sql`
- Test: `supabase/tests/011_advances.test.ts` (fixtures from `tests/fixtures.ts`; add `managerWithPayroll(db, owner, biz)` there)

**Interfaces:**
- Consumes: `has_role`, `module_enabled`, `my_staff_id`, `local_today`, `require_note`, `audit_log`, `set_updated_at`, `staff`, `memberships`.
- Produces:
  - **Payroll access.**
    - `memberships.payroll_access boolean not null default false`, with no client grant.
    - `can_payroll(p_business_id uuid) returns boolean`: owner, or an active manager with `payroll_access`. Granted to `authenticated`, because the app calls it to decide what to show.
    - `set_payroll_access(p_membership_id uuid, p_allow boolean) returns void`: owner only; the target must be a manager.
  - **Who reads pay rates.** Policy `staff_pay_read` is recreated so `can_payroll(business_id)` can read pay rates; the own-row rule stays.
  - **Enums.**
    - `advance_paid_via ('cash','upi','bank')`
    - `recovery_mode ('full','instalment','manual')`
    - `advance_status ('active','settled','void')`
    - `advance_tx_kind ('recovery','repayment','reversal')`
    - `adjustment_kind ('bonus','commission','fine','deduction')`
  - **Table `staff_advances`.**
    - Columns:
      - `id`, `business_id`, `staff_id → staff`
      - `amount numeric(12,2) > 0`, `given_on date`
      - `paid_via advance_paid_via`, `given_by → profiles`
      - `note text ≤ 200`, `slip_path text null`
      - `recovery_mode default 'full'`, `instalment_amount numeric(12,2) null > 0`
      - `start_month date` (check: first of a month)
      - `status default 'active'`, `void_reason text null`
      - timestamps
    - Check: `instalment_amount` is not null exactly when the mode is `instalment`.
    - Index on `(business_id, staff_id, status)`.
  - **Table `advance_transactions`.**
    - Columns: `id`, `business_id`, `advance_id → staff_advances`, `kind advance_tx_kind`, `amount numeric(12,2) > 0`, `payslip_id uuid null` (FK added in Task 3), `on_date date`, `by_user → profiles`, `note text ≤ 200`, `created_at`.
    - Index on `advance_id`.
  - **Table `staff_adjustments`.**
    - Columns: `id`, `business_id`, `staff_id`, `month date` (first of a month), `kind adjustment_kind`, `amount numeric(12,2) > 0`, `note text ≤ 200`, `created_by`, `created_at`.
    - Index on `(business_id, month)`.
  - **Balance helpers.**
    - `advance_outstanding(p_advance_id uuid) returns numeric`
    - `staff_advance_balances(p_business_id uuid) returns table (staff_id uuid, outstanding numeric, open_count int)`. Callers with `can_payroll` get every staff member; a worker gets only their own row.
  - **Advance RPCs.**
    - `record_advance(p_staff_id uuid, p_amount numeric, p_given_on date, p_paid_via advance_paid_via, p_note text, p_recovery_mode recovery_mode, p_instalment_amount numeric, p_start_month date) returns uuid`
      - The start month defaults to the month of `given_on`.
      - Raises `INSTALMENT_REQUIRED` when the mode is instalment and the amount is null.
      - The staff member must be in the caller's business.
    - `set_advance_slip(p_advance_id uuid, p_slip_path text) returns void`: the path must equal `{business}/{staff}/{advance_id}.jpg`.
    - `void_advance(p_advance_id uuid, p_reason text) returns void`: requires a note (`NOTE_REQUIRED`); raises `ADVANCE_HAS_RECOVERIES` if any recovery or repayment exists.
    - `record_repayment(p_staff_id uuid, p_amount numeric, p_on_date date, p_note text) returns void`: applies oldest first across active advances; raises `REPAYMENT_TOO_HIGH` when the amount is more than the total outstanding; sets `settled` when an advance reaches 0.
  - **Adjustment RPCs.**
    - `add_adjustment(p_staff_id uuid, p_month date, p_kind adjustment_kind, p_amount numeric, p_note text) returns uuid`
    - `delete_adjustment(p_adjustment_id uuid) returns void`
    - Task 4 adds the lock check to both.
  - **Payroll settings.** `set_payroll_settings(p_business_id uuid, p_period_days int) returns void`: stores `businesses.settings->'payroll_period_days'` as `null` (calendar), `26` or `30`; any other value raises `PERIOD_DAYS_INVALID`; owner only.
  - **Storage.** Private bucket `advance-slips` with a 1 MB limit, `image/jpeg` only.
    - Insert and select: `can_payroll` on the business folder.
    - Select only: the worker on their own staff folder.
  - **Policies.** Select on the three tables for `can_payroll(business_id)`, or for one's own staff rows on `staff_advances` and `advance_transactions`. Adjustments are not readable by workers in 2a; their payslips carry the lines. No client writes.
  - **Rules for every write RPC.** `can_payroll(business)` → else `NOT_ALLOWED`; `module_enabled(business,'payroll')` → else `MODULE_DISABLED`; every write is audited.

- [ ] **Step 1: Write the failing tests:**
  - `a manager has no payroll access until the owner grants it; only the owner can grant it; it is audited`
  - `a manager without payroll access reads no pay rates, advances or adjustments`
  - `owner records an advance; it defaults to full recovery starting the month it was given`
  - `an instalment advance needs an instalment amount`
  - `a worker sees their own advances and balance, never a co-worker's; another business sees nothing`
  - `a repayment is applied to the oldest advance first, settles it, and the rest goes to the next`
  - `repaying more than is owed is refused`
  - `an advance can be voided with a reason until something is recovered or repaid; voided advances leave the balance`
  - `a slip path must be the advance's own path`
  - `adjustments: add and delete by payroll users, audited; amount must be positive`
  - `payroll settings accept calendar, 26 or 30 only`
  - `with the payroll module off, recording an advance fails with MODULE_DISABLED`
  - `anon and plain authenticated users have no table-level insert, update or delete on the new tables` (has_table_privilege checks, as in `010_review_fixes`)
- [ ] **Step 2:** `pnpm db:test -- tests/011_advances.test.ts` → FAIL (relation `staff_advances` does not exist).
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** `pnpm db:test` → all pass (earlier suites included).
- [ ] **Step 5:** Commit `feat(db): payroll access, salary advances ledger and monthly adjustments`.

### Task 3: Payroll runs, drafts, finalize and unlock (database)

**Files:**
- Create: `supabase/migrations/20261223000011_payroll.sql`
- Test: `supabase/tests/012_payroll.test.ts`

**Interfaces:**
- Consumes: Task 2's tables and helpers; Phase 1's `effective_day(staff_id, date)`, `staff_pay`, `leave_requests`, `leave_types`, `local_today`.
- Produces:
  - **Table `payroll_runs`.**
    - Columns: `id`, `business_id`, `month date` (first of a month), `status text check in ('draft','finalized') default 'draft'`, `fingerprint text not null`, `computed_at`, `computed_by`, `finalized_at`, `finalized_by`, timestamps.
    - Unique on `(business_id, month)`.
  - **Table `payslips`.**
    - Columns: `id`, `run_id → payroll_runs on delete cascade`, `business_id`, `staff_id`, `month date`, `gross`, `deductions`, `net numeric(12,2)`, `breakdown jsonb` (`{lines: PayLine[], days: DaySummary}`), `paid_at date null`, `paid_via advance_paid_via null`, timestamps.
    - Unique on `(run_id, staff_id)`.
    - FK `advance_transactions.payslip_id → payslips on delete set null`.
  - **`payroll_inputs(p_business_id uuid, p_month date) returns jsonb`**
    - Shape: `{month, daysInMonth, periodDays, staff:[{staffId, name, payType, baseRate, otRate, days:[{date, status, paidLeave, workedMinutes, otMinutes}], adjustments:[…], advances:[{id, givenOn, outstanding, recoveryMode, instalmentAmount, startMonth}]}]}`
    - Covers staff with a pay row who were employed for at least one day of the month (`join_date ≤ month end` and `left_on` null or ≥ month start). Days run from `max(month start, join_date)` to `min(month end, left_on)`.
    - Day values come from `effective_day`. `paidLeave` is true when the day is `leave` under an approved request whose type has `paid = true`.
    - Advances listed are the active ones. Order: staff by name, days by date.
    - Contains nothing time-dependent.
  - **`payroll_fingerprint(p_business_id uuid, p_month date) returns text`** = `md5(payroll_inputs(...)::text)`. Internal, not granted.
  - **`save_payroll_draft(p_business_id uuid, p_month date, p_payslips jsonb) returns uuid`** (the run id)
    - The payload is `[{staffId, lines:[{code, amount, note, edited}], days}]`.
    - Refuses: `PAYROLL_MONTH_NOT_OVER`; `PAYROLL_FINALIZED`; staff not in the inputs → `NOT_ALLOWED`; an unknown code or a negative amount → `NOT_ALLOWED`; an advance line greater than that person's outstanding → `ADVANCE_RECOVERY_TOO_HIGH`; net < 0 → `PAYSLIP_NEGATIVE`.
    - Replaces the run's payslips.
    - Sets `fingerprint` and `computed_at`.
    - Totals are derived from the lines.
  - **`finalize_payroll(p_run_id uuid) returns void`**
    - Refuses with `PAYROLL_STALE` when the fingerprint differs from now.
    - For each payslip's advance line, writes `recovery` transactions oldest first, linked to the payslip and dated the month's last day, and settles advances that reach 0.
    - Sets the run to `finalized`.
    - Audited.
  - **`unlock_payroll(p_run_id uuid, p_reason text) returns void`**
    - Owner only; requires a reason (`NOTE_REQUIRED`).
    - Writes a `reversal` for each recovery of the run's payslips and reactivates those advances.
    - Status goes back to `draft`.
    - Audited.
  - **`mark_payslip_paid(p_payslip_id uuid, p_paid_on date, p_paid_via advance_paid_via) returns void`**
    - Allowed only when the run is finalized (else `PAYROLL_NOT_FINALIZED`).
    - Passing nulls clears the mark.
  - **`payroll_months(p_business_id uuid) returns table (month date, status text, staff_count int, net_total numeric, paid_count int)`** for the payroll home.
  - **Policies.**
    - `payroll_runs` select: `can_payroll`.
    - `payslips` select: `can_payroll(business_id)`, or (`staff_id = my_staff_id(business_id)` and the run is finalized).
    - No client writes.
  - **Checks on every RPC.** Each one checks `can_payroll` and the module.

- [ ] **Step 1: Write the failing tests.** Use the January 2026 month with `now()`-free inputs; drafts come from calling `computePayroll` from `@vyapora/payroll` on `payroll_inputs`, so the DB tests and the engine agree. Add `@vyapora/payroll` to `supabase/package.json` devDependencies.
  - `inputs are refused for a month that has not ended`
  - `inputs list only staff with pay employed in the month, only their employed days, paid leave marked`
  - `a draft saved from the engine's output is stored with totals derived from the lines`
  - `a draft with a negative net or an advance above the outstanding is refused`
  - `finalize recovers advances oldest first, links them to the payslip and settles paid-off advances`
  - `an advance larger than the pay is recovered partly; next month's inputs carry the rest` (Review Focus 2)
  - `changing an attendance day, adding an adjustment or recording an advance after the draft makes finalize fail with PAYROLL_STALE; saving a fresh draft fixes it` (Review Focus 4)
  - `unlock needs the owner and a reason, reverses the recoveries; finalizing again leaves the same balance as one finalize` (Review Focus 3)
  - `mark paid only on a finalized run; clearing it works`
  - `a worker reads their own finalized payslip, never a draft or a co-worker's; a manager without payroll access reads nothing`
  - `payroll_months lists each run with totals and paid count`
- [ ] **Step 2:** `pnpm db:test -- tests/012_payroll.test.ts` → FAIL (function `payroll_inputs` does not exist).
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** `pnpm db:test` → all pass.
- [ ] **Step 5:** Commit `feat(db): payroll runs, drafts, finalize with advance recovery, unlock, paid marks`.

### Task 4: Lock finalized months (database)

**Files:**
- Create: `supabase/migrations/20261223000012_payroll_lock.sql`
- Test: `supabase/tests/013_payroll_lock.test.ts`

**Interfaces:**
- Consumes: Task 3's `payroll_runs`; the Phase 1 tables `attendance_events`, `attendance_days`, `leave_requests`, `holidays`; Task 2's `add_adjustment` / `delete_adjustment`.
- Produces:
  - **`payroll_locked(p_business_id uuid, p_date date) returns boolean`**: a finalized run exists for that date's month.
  - **`assert_payroll_open(p_business_id uuid, p_from date, p_to date) returns void`**: raises `PAYROLL_LOCKED` when any month in the range is locked.
  - **Before-triggers, all using local dates via `businesses.timezone`:**
    - `attendance_events`:
      - insert with `source = 'self'` into a locked date → append flag `after_payroll`, status `flagged`;
      - any other insert, or any update, touching a locked date (old or new `punched_at`) → `PAYROLL_LOCKED`.
    - `attendance_days` update that changes `override_status` or `override_note` on a locked date → `PAYROLL_LOCKED`. Recomputing a day after a late self punch is allowed.
    - `leave_requests` insert, or update of `status`, whose range touches a locked month → `PAYROLL_LOCKED`.
    - `holidays` insert or delete on a locked date → `PAYROLL_LOCKED`.
  - **Adjustments.** `add_adjustment` and `delete_adjustment` are recreated to call `assert_payroll_open`.
  - **App labels.** Add `after_payroll` to `punchFlags.*` in Task 5.

- [ ] **Step 1: Write the failing tests:**
  - `after finalize, correcting, adding, approving or rejecting a punch in that month is refused with PAYROLL_LOCKED`
  - `overriding or clearing a day in a finalized month is refused`
  - `deciding, requesting or cancelling leave touching a finalized month is refused`
  - `adding or deleting a holiday in a finalized month is refused`
  - `adding or deleting an adjustment for a finalized month is refused`
  - `a worker's own late punch into a finalized month is kept and flagged after_payroll` (Review Focus 5)
  - `after unlock, the same edits work again`
  - `months that are not finalized are not affected`
- [ ] **Step 2:** `pnpm db:test -- tests/013_payroll_lock.test.ts` → FAIL (edits succeed).
- [ ] **Step 3:** Write the migration.
- [ ] **Step 4:** `pnpm db:test` → all pass.
- [ ] **Step 5:** `pnpm db:types:local`. Commit `feat(db): finalized payroll locks its month` (types included).

### Task 5: Shared schemas, error codes and strings

**Files:**
- Create: `packages/shared/src/payroll.ts`
- Test: `packages/shared/src/payroll.test.ts`
- Modify: `packages/shared/src/index.ts`; `apps/mobile/src/business/map-rpc-error.ts` (+ its test); `apps/mobile/src/i18n/locales/{en,hi,mr}.json`

**Interfaces:**
- Produces:
  - `advanceSchema`: `{ amount: positive ≤ 10,00,000, givenOn: YYYY-MM-DD, paidVia: 'cash'|'upi'|'bank', note?: ≤200 (blank → undefined), recoveryMode, instalmentAmount?: positive (required when instalment), startMonth: YYYY-MM-01 }`
  - `repaymentSchema`: `{ amount, onDate, note? }`
  - `adjustmentSchema`: `{ kind, amount, note? }`
  - Input and output types for each, in the RHF pattern used in Phase 1.
  - `instalmentFor(amount: number, months: number): number` = `ceil(amount ÷ months)`, to the rupee.
  - `monthStart(date: string): string`
  - `lastMonths(today: string, count: number): string[]` (finished months only, newest first)
  - `isMonthOver(month: string, today: string): boolean`
  - **Error mapping.** `map-rpc-error` maps every new error code from Global Constraints.
  - **Strings.** i18n namespaces `payroll.*`, `advances.*`, `payslip.*`, `adjustments.*`, `errors.<newCodes>`, `punchFlags.after_payroll`, in all three locales.

- [ ] **Step 1: Write the failing tests:**
  - `advance schema needs an instalment amount only for instalment recovery`
  - `instalmentFor(5000, 3) === 1667`
  - `lastMonths('2026-03-05', 3)` → `['2026-02-01','2026-01-01','2025-12-01']`
  - `isMonthOver('2026-01-01','2026-01-31') === false`, `('2026-01-01','2026-02-01') === true`
  - a `map-rpc-error` case per new code
- [ ] **Step 2:** Run the shared and mobile map-rpc-error tests → FAIL.
- [ ] **Step 3:** Implement; add the strings (the locale parity test must pass).
- [ ] **Step 4:** `pnpm --filter @vyapora/shared test` and `pnpm --filter mobile test -- src/business/map-rpc-error src/i18n` → PASS.
- [ ] **Step 5:** Commit `feat(shared): payroll schemas, month helpers, error codes and strings`.

### Task 6: Advances in the app

**Files:**
- Create: `apps/mobile/src/payroll/use-advances.ts`, `apps/mobile/src/payroll/advance-form-screen.tsx`, `apps/mobile/src/payroll/advances-list.tsx`, `apps/mobile/src/payroll/repayment-form.tsx`
- Routes: `apps/mobile/src/app/(app)/m/staff/[id]/advance.tsx` (new advance), `apps/mobile/src/app/(app)/m/staff/[id]/advances.tsx` (list, repay, void)
- Modify: `apps/mobile/src/staff/staff-detail-screen.tsx`, `apps/mobile/src/staff/staff-list-screen.tsx`
- Tests: `advance-form-screen.test.tsx`, `advances-list.test.tsx`, and additions to `staff-detail-screen.test.tsx` and `staff-list-screen.test.tsx`
- Install: `npx @expo/agent-cli install expo-image-picker` (stop the dev server first)

**Interfaces:**
- Consumes:
  - RPCs `record_advance`, `set_advance_slip`, `void_advance`, `record_repayment`, `staff_advance_balances`, `can_payroll`
  - tables `staff_advances`, `advance_transactions`
  - from Task 5: `advanceSchema`, `repaymentSchema`, `instalmentFor`
  - `formatMoney`
- Produces:
  - `useAdvanceBalances(businessId)` → `Map<staffId, {outstanding, openCount}>` (key `['advances','balances',businessId]`)
  - `useAdvances(staffId)` with key `['advances','list',staffId]`; each row carries its transactions and outstanding.
  - `useCanPayroll(businessId)`, key `['can-payroll', businessId]`.
  - Mutations that invalidate `['advances']`.

Behaviour:
- **Staff detail** shows "Advance balance ₹X", plus "Give advance" and "Advances" buttons, only when `useCanPayroll` is true.
- **Advance form.**
  - Fields: amount, date (defaults to today), paid via (ChipGroup), note.
  - Recovery: ChipGroup Full / Instalments / Manual. Instalments shows "amount per month" with a "split over N months" helper that fills `instalmentFor`.
  - Start month: this month or next.
  - Optional slip photo: `ImagePicker.launchCameraAsync`, resize to 1000 px with JPEG 0.6 via `expo-image-manipulator`, upload to `advance-slips` at the advance's path, then `set_advance_slip`. If the upload fails, the advance is still recorded and a "slip not saved" note shows.
- **Advances list.** Each advance shows date, amount, mode, outstanding and status. It also lists its transactions. Actions:
  - "Record repayment" (amount and date) on the person;
  - "Void" (asks for a reason) on advances with no recoveries.
- **Staff list.** Shows a "₹X advance" badge on rows with a balance, for payroll users.
- **Deactivating** someone with an outstanding balance shows "₹X advance still outstanding" in the confirm dialog (§8.4a "Leaving employees").

- [ ] **Step 1: Write the failing tests:**
  - `owner records a full-recovery advance; the RPC gets this month as start month`
  - `instalments: 'split over 3 months' fills 1667 for 5000`
  - `a slip photo is uploaded to the advance's own path and linked; an upload failure still records the advance`
  - `staff detail shows the balance and advance buttons only with payroll access`
  - `repayment above the balance shows the friendly error`
  - `void asks for a reason and is offered only without recoveries`
  - `the staff list shows the advance badge`
  - `deactivating someone with a balance warns about it`
- [ ] **Step 2:** Run those test files → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them → PASS; then mobile `typecheck` and `lint` → clean.
- [ ] **Step 5:** Commit `feat(mobile): give advances, repayments, balances and slip photos`.

### Task 7: Payroll home, drafts and adjustments

**Files:**
- Create: `apps/mobile/src/payroll/use-payroll.ts`, `payroll-home-screen.tsx`, `payroll-draft-screen.tsx`, `payslip-edit-screen.tsx`, `adjustments-sheet.tsx`
- Routes: `apps/mobile/src/app/(app)/m/payroll/_layout.tsx`, `index.tsx`, `[month]/index.tsx` (draft or finalized run), `[month]/[staffId].tsx` (one payslip)
- Tests: one per screen

**Interfaces:**
- Consumes:
  - RPCs `payroll_months`, `payroll_inputs`, `save_payroll_draft`, `add_adjustment`, `delete_adjustment`, `set_payroll_settings`
  - tables `payroll_runs`, `payslips`, `staff_adjustments`, `businesses.settings`
  - `computePayroll`, `totals`, `formatMoney` from Task 1
  - `lastMonths`, `isMonthOver` from Task 5
- Produces:
  - `usePayrollMonths(businessId)`
  - `usePayrollRun(businessId, month)`: the run plus payslips
  - `useWorkOutPayroll()`: fetch inputs → `computePayroll` → `save_payroll_draft`
  - `useSaveEditedPayslip()`: re-saves the whole draft with one payslip's lines replaced
  - Query keys `['payroll', …]`

Behaviour:
- **Home.** Lists the last 6 **finished** months, each with status (not started / draft / finalized), staff count, net total and paid count. Tapping a month opens its run. A settings row "Monthly pay counts: calendar days / 26 days / 30 days" is owner-only.
- **Month screen** when there's no run yet: a "Work out salary" button.
- **Draft screen.**
  - One row per person: name, paid days and net.
  - The total at the top.
  - "Recalculate" saves a fresh draft from current inputs and asks first if any line was edited.
  - "Add bonus or fine": the adjustments sheet, for this month; adding one triggers a recalculate.
- **Payslip edit.** The person's outstanding advance balance (§8.4a: shown on the payroll draft), then the lines with amounts. Changing an amount needs a note, marks the line `edited` and re-totals with `totals`. The advance line can't go above the outstanding.
- **Staff role.** The module index routes staff to "My salary" (Task 9). Owners, and managers with payroll access, get the home. Managers without access see "Ask the owner for payroll access".

- [ ] **Step 1: Write the failing tests:**
  - `home lists only finished months, with status and totals`
  - `work out salary fetches inputs, runs the engine and saves the draft`
  - `the draft shows each person's paid days and net, and the total`
  - `editing a line needs a note, marks it edited and updates the totals`
  - `an advance line above the outstanding is refused on the form`
  - `adding a bonus recalculates the draft`
  - `recalculate warns when edited lines would be replaced`
  - `a manager without payroll access sees the ask-the-owner message`
  - `period setting saves 26`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; typecheck and lint clean.
- [ ] **Step 5:** Commit `feat(mobile): payroll home, drafts, line edits and bonuses/fines`.

### Task 8: Finalize, unlock, paid marks and payslip PDFs

**Files:**
- Create: `apps/mobile/src/payroll/payslip-html.ts`, `apps/mobile/src/payroll/share-payslip.ts`, `apps/mobile/src/payroll/payslip-view.tsx` (read-only payslip, used by owners and workers)
- Modify: `payroll-draft-screen.tsx`, `use-payroll.ts`
- Tests: `payslip-html.test.ts`, `share-payslip.test.ts`, additions to `payroll-draft-screen.test.tsx`
- Install: `npx @expo/agent-cli install expo-print expo-sharing` (dev server stopped)

**Interfaces:**
- Consumes: RPCs `finalize_payroll`, `unlock_payroll`, `mark_payslip_paid`; Task 7's hooks.
- Produces:
  - `payslipHtml(p: { business: { name: string; address?: string | null }; staffName: string; designation?: string | null; month: string; lines: PayLine[]; days: DaySummary; gross: number; deductions: number; net: number; paidAt?: string | null; paidVia?: string | null }, t: TFunction): string`
    - Self-contained HTML with inline CSS.
    - Every user value is HTML-escaped.
    - Amounts use `formatMoney`.
    - Text is in the app's language.
  - `sharePayslip(html: string, fileName: string): Promise<void>`: `Print.printToFileAsync({ html })`, then `Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle })`.
  - `<PayslipView payslip=… />`

Behaviour:
- **Draft.** "Finalize" confirms ("Attendance for <month> will be locked") and calls `finalize_payroll`. On `PAYROLL_STALE` it shows the message and offers Recalculate.
- **Finalized run.**
  - Each row has "Share payslip" (PDF) and "Mark paid" (date + cash/UPI/bank; tap again to clear).
  - A "Paid n of m" summary.
  - The owner sees "Unlock" (asks for a reason).
  - Managers with payroll access see everything except Unlock.

- [ ] **Step 1: Write the failing tests:**
  - `payslip HTML shows the business, person, month, every line, days and net, and escapes '<script>' in a name`
  - `payslip HTML uses the current language` (render once in `hi`, check one translated label)
  - `sharePayslip prints the HTML and opens the share sheet with a PDF`
  - `finalize confirms first; a stale draft offers recalculate`
  - `a finalized run offers share and mark paid; paid count updates`
  - `unlock is shown to the owner only and asks for a reason`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; typecheck and lint clean.
- [ ] **Step 5:** Commit `feat(mobile): finalize and unlock payroll, mark paid, share payslip PDFs`.

### Task 9: Worker's own salary and advances

**Files:**
- Create: `apps/mobile/src/payroll/my-salary-screen.tsx`, `apps/mobile/src/payroll/my-advances-screen.tsx`
- Routes: `apps/mobile/src/app/(app)/m/payroll/mine/index.tsx`, `mine/[payslipId].tsx`, `mine/advances.tsx`
- Modify: `apps/mobile/src/attendance/worker-home.tsx` (add "My salary"), `apps/mobile/src/app/(app)/m/payroll/index.tsx` (staff → My salary)
- Tests: `my-salary-screen.test.tsx`, `my-advances-screen.test.tsx`, an addition to `worker-home.test.tsx`

**Interfaces:**
- Consumes: `payslips` (RLS returns the worker's own finalized ones), `staff_advances` and `advance_transactions` (their own), `staff_advance_balances`, `PayslipView`, `sharePayslip`, `payslipHtml`.

Behaviour:
- **My salary** lists finalized payslips, newest month first, each with net and paid/unpaid. Tapping one opens `PayslipView` with "Download / share".
- **My advances** shows the balance at the top, then each advance with its recoveries and repayments (§8.4a "Worker view").
- **Worker home** gets a "My salary" button when the payroll module is on.

- [ ] **Step 1: Write the failing tests:**
  - `a worker sees their finalized payslips with net and paid status`
  - `opening one shows the lines and can share it as PDF`
  - `my advances shows the balance and each advance's history`
  - `worker home shows My salary only when payroll is on`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; typecheck and lint clean.
- [ ] **Step 5:** Commit `feat(mobile): workers see their own payslips and advances`.

### Task 10: Outstanding advances report and manager payroll access

**Files:**
- Create: `apps/mobile/src/payroll/advances-report-screen.tsx`, `apps/mobile/src/payroll/advances-csv.ts`; route `apps/mobile/src/app/(app)/m/payroll/advances.tsx`
- Modify: `payroll-home-screen.tsx` (link "Outstanding advances"), `apps/mobile/src/staff/staff-detail-screen.tsx` (payroll access switch for a linked manager, owner only)
- Tests: `advances-report-screen.test.tsx`, `advances-csv.test.ts`, an addition to `staff-detail-screen.test.tsx`

**Interfaces:**
- Consumes: `staff_advance_balances`, `staff`, `set_payroll_access`, `memberships.payroll_access` (read through the existing member query; add the column to that select), `expo-file-system` (`Paths.cache`), `expo-sharing`.
- Produces: `advancesCsv(rows: { name: string; outstanding: number; openCount: number }[]): string`
  - Header `Name,Outstanding,Open advances`.
  - Values are quoted when they contain a comma or a quote.
  - Amounts are plain numbers with 2 decimals, not formatted.

Behaviour:
- **Report.** Everyone with a balance, sorted by amount, then the total. "Export CSV" writes `advances-<YYYY-MM-DD>.csv` to the cache and opens the share sheet.
- **Staff detail of a manager.** A "Can see and run payroll" switch calls `set_payroll_access`.

- [ ] **Step 1: Write the failing tests:**
  - `the report lists balances largest first with the total`
  - `CSV quotes names with commas and keeps plain amounts`
  - `export writes the file and opens the share sheet`
  - `the owner can switch payroll access for a manager; nobody else sees the switch`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; typecheck and lint clean.
- [ ] **Step 5:** Commit `feat(mobile): outstanding advances report with CSV and manager payroll access`.

### Task 11: Rollout

**Files:**
- Modify: `README.md` (section "Phase 2a: salary and advances": how to work out a month, finalize and unlock, advances, worker view, the decisions above in plain words); `packages/shared/src/database.types.ts`; `packages/modules/src/registry.ts` (nothing to change unless the payroll phase label is shown; keep `phase: 2`)

- [ ] **Step 1:** Ask the user before running `pnpm exec supabase db push --remote` (migrations 10–12). Run it only after a clear yes.
- [ ] **Step 2:** `pnpm db:types:linked`, then check on the cloud with `supabase db query --remote --read-only`:
  - the `advance-slips` bucket exists with the 1 MB limit;
  - `has_table_privilege('authenticated','public.payslips','INSERT')` is false.
- [ ] **Step 3:** The full check (dev server stopped) → exit 0.
- [ ] **Step 4:** Ask the user before any EAS or local Android build.
- [ ] **Step 5:** Commit `chore: Phase 2a types and docs`.

## After the plan

- Phase 2b plan: kiosk mode (§8.2) and deleting selfies after 90 days (§4). The attempts-table cleanup from the Phase 1 decisions goes into the same job.
- Push notifications (advance recorded, payslip ready) need a development build. They come with the next build-setup work.
