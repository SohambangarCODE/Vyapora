# Vyapora — Multi-Business Management SaaS: System Design

*Date: 2026-12-23 · Status: draft for approval*

## 1. Intent

Vyapora is a mobile app, sold as a subscription, that lets small business owners run their staff, attendance, salary and stock from one phone. One product serves many business types (car workshops, tuition classes, salons/barbers, and more later). Every business gets the same **core**, and **modules** switch on according to the business type and the plan it pays for.

Why: small Indian businesses run on notebooks, WhatsApp and memory. Attendance gets disputed, salary maths is done by hand at month end, and stock goes missing. Existing tools are either built for one industry or are heavy HR/ERP suites. Vyapora is one simple app that fits many kinds of shop.

**Decided with the user:**
- Mobile-first SaaS, sold to many businesses, with features matched to each business's needs.
- Core features: attendance, salary, inventory, for any business type.
- **Workers clock in themselves from their own phones.**
- Start on free tiers, and be able to grow without a rewrite.
- Stack: Expo (React Native) + Supabase (proposed, not objected to).

## 2. Users and roles

| Role | Who | Can do |
|---|---|---|
| **Platform admin** | You (the Vyapora operator) | See all tenants, plans, usage; switch features on or off; support |
| **Owner** | Business owner, the one who pays | Everything in their businesses: staff, payroll, inventory, billing, settings |
| **Manager** | Trusted senior staff | Day-to-day: approve attendance and leave, inventory, job cards and appointments. **No payroll access by default** (owner can grant it) |
| **Staff** | Workers | Clock in/out, apply for leave, see own attendance, own payslips, own tasks/appointments |

One person can be Owner of several businesses (branches, or completely different businesses) and switch between them in the app.

## 3. Goals, non-goals, anti-goals

**Goals (v1)**
- An owner can sign up, set up their business and add staff in under 5 minutes.
- Workers clock in with a selfie and location proof. The owner trusts the record.
- Month-end salary is calculated automatically from attendance, with advances, overtime and commission, and payslips are shared on WhatsApp.
- **Every advance given to an employee is recorded** (date, amount, how it was paid), with the outstanding balance always visible and recovered automatically from salary.
- Stock in and out, with low-stock alerts.
- Business-type modules: workshop job cards, tuition batches and fees, salon appointments and commission.
- Plans and limits that are enforced, with subscription payments.
- Runs on free tiers until there are paying customers.

**Non-goals (v1)**
- Full offline-first sync. Only clock-in works offline in v1, plus a read cache.
- Face recognition matching. The selfie is stored as proof, not verified by AI.
- Statutory payroll (PF, ESI, TDS filing). Can be added later as a module.
- Full accounting or a GST return filing ledger. Invoices can show GST. Returns are out of scope.
- A customer-facing app (e.g. salon customers booking themselves).

**Anti-goals (failure even if it "works")**
- One business ever seeing another business's data.
- Attendance that's easy to fake (a friend clocking in for you, fake GPS).
- An owner needing training to use it. If a salon owner can't figure it out alone, it failed.
- Hosting costs that rise faster than revenue, or a free tier we can't get out of without a rewrite.
- A separate code path per business type that turns every new type into a fork.

## 4. Constraints

- **Market:** India first. INR, UPI, optional GST on invoices, English + Hindi + Marathi (more later). Mostly low-to-mid-range Android phones, patchy internet.
- **Cost:** free tiers to start. The approximate limits below must be checked again when signing up:
  | Service | Free tier (approx.) | Catch |
  |---|---|---|
  | Supabase | 500 MB database, 1 GB file storage, 50k monthly active users, 5 GB egress, 2 projects | **Pauses after 7 days with no activity.** No backups. Move to Pro (~$25/mo) when the first customers pay |
  | Expo EAS | Limited cloud builds per month, OTA updates for ~1k users | Can build locally for free if it runs out |
  | Vercel Hobby | Free hosting | **Hobby is non-commercial only.** For the admin web panel use Cloudflare Pages (free, commercial OK) or upgrade later |
  | Expo Push | Free | — |
  | Sentry | Free developer tier | — |
  | Razorpay | No monthly fee | ~2% per transaction |
  | Google Play | $25 one-time | Not free, but a one-off |
  | Apple App Store | $99/year | **Decision: Android first, iOS later.** Same codebase, so iOS is mainly the fee and a review |
- **SMS OTP costs money** (per SMS). v1 avoids it: see §8.1.
- **Storage maths:** a selfie compressed to ~30 KB × 2 punches/day × 26 days × 10 staff ≈ 15 MB per business per month. 1 GB fills up after ~65 business-months. **Selfies are kept for 90 days, then deleted** by a scheduled job (attendance records stay forever).

## 5. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A ✅ picked** | **Expo (React Native, TypeScript) + Supabase (Postgres, Auth, Storage, Edge Functions, Row Level Security)** | One TypeScript codebase for Android/iOS and later the web admin. Postgres fits relational data like payroll, inventory and reports. RLS gives tenant isolation inside the database itself. Most of the backend comes for free. Risk: tied to Supabase, but it's plain Postgres underneath, so it can be moved. |
| B | Flutter + Firebase | Fast, nice UI. But Firestore (NoSQL) is a poor fit for salary and stock reports and joins, and cost grows per read. Dart can't be shared with a web admin as easily. |
| C | Expo + custom API (NestJS/Hono) on Render/Fly + Neon Postgres | Full control, but auth, storage, permissions and APIs all have to be built by hand, which is far more work. Free API servers sleep (slow first request). |

**Why A:** it gives the most product for the least code on free tiers, and the scaling path is "pay Supabase more", not "rewrite".

## 6. Architecture

```mermaid
flowchart LR
  subgraph Clients
    M[Mobile app<br/>Expo / React Native<br/>Owner · Manager · Staff]
    K[Kiosk mode<br/>shared shop tablet<br/>Phase 2]
    W[Web admin<br/>Next.js on Cloudflare Pages<br/>Platform admin + owners<br/>Phase 4]
  end
  subgraph Supabase
    A[Auth<br/>Google + email OTP]
    DB[(Postgres<br/>RLS on every table)]
    S[Storage<br/>selfies, PDFs, logos<br/>private buckets]
    F[Edge Functions<br/>payroll run, invites,<br/>Razorpay webhooks, limits]
    C[pg_cron<br/>daily attendance roll-up,<br/>selfie cleanup, low-stock]
  end
  R[Razorpay<br/>subscriptions]
  P[Expo Push]
  M --> A & DB & S & F
  K --> F
  W --> A & DB & F
  F --> DB
  C --> DB
  R -- webhook --> F
  F --> P
```

- **The client talks straight to Postgres** (via the Supabase client) for normal reads and writes. RLS decides what each user may see.
- **Edge Functions** handle anything that must be trusted or that touches several tables: payroll runs, staff invites, plan-limit checks, Razorpay webhooks, push notifications.
- **pg_cron** runs scheduled jobs inside the database.
- **PDFs** (payslips, invoices) are made **on the phone** from HTML (`expo-print`), so there's no server cost. They're uploaded to Storage only when shared or archived.

### Repo layout (monorepo, pnpm + Turborepo)

```
vyapora/
  apps/
    mobile/          Expo Router app
    admin/           Next.js web admin (Phase 4)
  packages/
    shared/          zod schemas, types, constants
    payroll/         pure salary calculation functions (heavily unit-tested)
    modules/         module manifest definitions
  supabase/
    migrations/      SQL schema + RLS policies
    functions/       Edge Functions (Deno/TS)
    seed.sql         demo businesses for each type
    tests/           RLS + DB tests (pgTAP)
```

### Mobile libraries
Expo Router (navigation) · TanStack Query (server data + persisted cache) · Zustand (small local state) · React Hook Form + Zod (forms) · NativeWind (styling) · expo-camera, expo-location, expo-image-manipulator (clock-in) · expo-sqlite (offline punch queue) · expo-notifications · expo-print + expo-sharing (PDF + WhatsApp) · i18next (languages) · Sentry.

## 7. Multi-tenancy and the module system

### 7.1 Tenancy
- **Organization**: the paying account (owner). Holds the subscription.
- **Business**: one shop/branch/unit, with a `type` (workshop, tuition, salon, generic, …). An organization has 1..n businesses.
- **Every business-data table has `business_id`.** One shared database, one shared schema.
- **RLS on every table**, using helper functions that read a `memberships` table:
  - `has_role(business_id, roles[])` (security definer, indexed on `(user_id, business_id)`).
  - Staff-level policies also check `staff.user_id = auth.uid()` so workers only see their own rows.
- Storage paths are `/{business_id}/...` with matching storage policies. Files are only reachable through signed URLs.
- RLS is tested automatically (pgTAP): for every table, "user from business X cannot read/write business Y".

### 7.2 Modules
A module is a named feature bundle: tables, screens, nav entries, permissions.

- `modules` (catalog): `key`, `name`, `min_plan`, `depends_on[]`.
  Core: `staff`, `attendance`, `leave`, `payroll`, `inventory`, `customers`, `invoices`, `reports`.
  Vertical: `workshop` (vehicles, job cards), `tuition` (students, batches, fees), `salon` (services, appointments, commission).
- `business_type_templates`: for each type, the default modules and default settings (e.g. salon → commission pay on by default; tuition → student attendance on).
- `business_modules`: what is actually enabled for each business (owner can toggle within their plan).
- **App side:** each module ships a manifest in `packages/modules` (key, tabs, screens, dashboard cards, permission keys). The app builds its navigation from the enabled modules. **Adding a new business type = new template + optionally a new module, never a fork.**
- **Server side:** writes to a module's tables are only allowed if that module is enabled for the business (RLS check `module_enabled(business_id, 'workshop')`). Plan limits (staff count, number of businesses) are enforced by triggers or Edge Functions, not just hidden in the UI.

## 8. Key flows

### 8.1 Sign-up and joining
- **Owner:** Sign in with Google (free, nearly every Android user has a Google account), with email OTP as a fallback. Then: business name → pick type → location pinned on a map (for the geofence) → modules switch on from the template → add staff.
- **Add staff:** owner enters name, phone, role, pay type and rate. The app creates a **6-character invite code** and a WhatsApp share link ("Join *Sharma Auto Works* on Vyapora: code K7P2QX").
- **Worker:** installs the app → signs in with Google → enters the code → linked to their staff record. Invite codes expire after 7 days and work once.
- **Later (paid):** phone SMS OTP via MSG91, once revenue covers SMS costs.

### 8.2 Clock-in / clock-out (the heart of the app)
1. Worker taps **Clock in**.
2. App gets the location (high accuracy, timeout 15 s), and checks distance from the business location against `geofence_radius_m` (default 150 m) and an accuracy threshold.
3. Front camera opens for a selfie, compressed to ~320 px / ~30 KB.
4. A punch record is created **locally first** with a `client_uuid`, device time, location, accuracy and flags. It goes into the SQLite queue.
5. Sync: upload the selfie to Storage, then insert into `attendance_events`. The server adds `server_time`. `client_uuid` is unique, so retries never make duplicates.
6. **Flags** (shown to the owner for review, never silently rejected):
   - outside the geofence
   - mock/fake location detected (Android `mocked` flag)
   - device time differs from server time by more than 10 minutes
   - punched offline and synced late
7. The owner/manager sees today's board: who's in, late, absent, flagged. They can approve, edit or add a punch by hand. **Every manual change is written to `audit_log`** with who made it and why.

**Kiosk mode (Phase 2):** for workers without smartphones, a shared tablet at the shop. Worker picks their name → enters a 4-digit PIN → selfie. Same events table, `source = 'kiosk'`.

### 8.3 Daily attendance roll-up
A pg_cron job each night (and on demand) turns raw punches into one `attendance_days` row per staff per day: status (present / half day / absent / leave / holiday / weekly off), worked minutes, late minutes, overtime minutes, based on the staff member's shift (start, end, grace minutes, break, weekly off days). Manual overrides are kept and win over the computed value.

### 8.4 Payroll
1. Owner picks a month → **Run payroll** (Edge Function, using the pure functions from `packages/payroll`).
2. For each staff member:
   - **Monthly:** `base × paid_days / period_days`. `period_days` is a business setting: calendar days (default) or a fixed 26/30.
   - **Daily:** `rate × (full days + 0.5 × half days)`.
   - **Hourly:** `rate × worked hours`.
   - **Commission:** `% × service revenue attributed to them` (from invoices/appointments). Can be on top of a base.
   - Plus overtime (`ot_rate × ot hours`), bonuses. Minus advances due this month, fines, other deductions.
3. Result is a **draft**. The owner can adjust any line with a note.
4. **Finalize** locks attendance for that period (later edits need an explicit unlock, which is audited).
5. Payslip PDFs are made on the phone → shared on WhatsApp. Owner marks each as paid (cash / UPI / bank) with the date.
6. Workers see their own payslips in the app.

### 8.4a Salary advances (requested by the user)
Owners regularly hand workers cash before payday. Vyapora keeps a ledger of this per employee.

- **Record an advance:** from the employee's page or a quick "Give advance" button. Fields: amount, date, paid via (cash / UPI / bank), given by (defaults to the logged-in owner/manager), note/reason, optional photo of a signed slip.
- **Recovery plan**, chosen when recording:
  - *Full* from the next salary (default),
  - *Instalments*: a fixed amount per month (e.g. ₹1,000/month), or split over N months,
  - *Manual*: the owner decides each payroll how much to deduct.
- **Outstanding balance** per employee = total advances − total recovered. Shown on the employee card, on the staff list, and on the payroll draft.
- **In payroll:** the run adds a deduction line for each employee's due instalment(s). The owner can change or skip it for that month (with a note). The deduction is **capped at the net pay** so salary never goes negative; anything not recovered carries forward to next month.
- **Repayment in cash:** the owner can also record a direct repayment outside payroll, which reduces the balance.
- **On finalize** the recoveries are written to the ledger. Unlocking a payroll run reverses them.
- **Worker view:** each worker sees their own advances, repayments and remaining balance, so there are no disputes. Each new advance can trigger a push notification to the worker ("₹2,000 advance recorded on 12 Jan").
- **Leaving employees:** the final settlement shows the outstanding balance clearly before the employee is deactivated.
- **Report:** all outstanding advances across staff, with totals, exportable.
- Managers can record advances only if the owner allows it (same permission as payroll). Every edit or delete is audited; recorded advances are never hard-deleted, only voided with a reason.

### 8.5 Inventory
- `items` (name, SKU, unit, cost, sale price, reorder level, category).
- **Every stock change is a row in `stock_movements`** (purchase, sale, used in a job, adjustment, transfer between branches). Current stock = sum of movements, cached on the item and kept up to date by a trigger.
- Low-stock alert: a push notification when stock goes below the reorder level.
- Workshop job cards and invoices create the movements automatically.

### 8.6 Invoices and payments
- Invoice made from items and/or services, with optional GST (business setting with GSTIN). PDF on the phone, shared on WhatsApp.
- **UPI QR on the invoice** generated from a `upi://pay?...` link with the business's UPI ID. Free, no payment gateway needed.
- Record payments (full or part). Outstanding amounts show on the customer's page.

### 8.7 Business-type modules
- **Workshop:** customers → vehicles (reg. no., make, model, km). **Job card**: complaint, inspection notes/photos, estimate, assigned mechanics, parts and labour lines, status (open → in progress → ready → delivered). Delivery turns it into an invoice and takes the parts out of stock. Mechanic commission is optional.
- **Tuition:** students (guardian name/phone), batches (subject, days, time, teacher, monthly fee), enrollments, **student attendance** per batch session, monthly fee dues created automatically, reminders shared on WhatsApp, fee receipts. Teachers are staff (their own attendance and salary come from the core).
- **Salon:** service menu (price, duration, commission %), appointments calendar per staff member, walk-ins, check-out into an invoice. Each service line records which staff member did it, which feeds commission into payroll.

### 8.8 Subscriptions
- Plans and limits live in config tables, not in code, so prices can change without an app update.
- Razorpay Subscriptions: owner subscribes in the app (Razorpay checkout). The webhook → Edge Function updates `subscriptions` and the organization's plan.
- 14-day trial of Pro. When a plan expires: read-only mode, data is never deleted for at least 90 days.
- **Placeholder pricing (the user decides the final numbers):**
  | Plan | Price | Limits |
  |---|---|---|
  | Free | ₹0 | 1 business, 5 staff, core modules, 3 months of history |
  | Pro | ~₹299/mo | 1 business, 25 staff, all modules for its type, invoices, reports |
  | Business | ~₹799/mo | up to 5 businesses, 100 staff, manager roles, exports |

## 9. Data model (main tables)

All tables have `id uuid`, `created_at`, `updated_at`. Business-data tables have `business_id` with an index and RLS.

**Platform & tenancy:** `profiles`, `organizations`, `businesses` (type, address, lat/lng, geofence_radius_m, timezone, currency, gstin, upi_id, settings jsonb), `memberships` (business_id, user_id, role, status, staff_id), `invites`, `modules`, `business_type_templates`, `business_modules`, `plans`, `subscriptions`, `audit_log`.

**People & time:** `staff` (name, phone, designation, join_date, pay_type, base_rate, ot_rate, commission_pct, user_id, active), `shifts`, `staff_shifts`, `attendance_events` (staff_id, kind in/out, device_time, server_time, lat, lng, accuracy_m, selfie_path, source self/manager/kiosk, client_uuid unique, flags[], approved_by), `attendance_days`, `holidays`, `leave_types`, `leave_balances`, `leave_requests`.

**Money to staff:** `staff_advances` (staff_id, amount, given_on, paid_via, given_by, note, slip_path, recovery_mode full/instalment/manual, instalment_amount, start_month, status active/settled/void, void_reason), `advance_transactions` (advance_id, kind recovery/repayment/reversal, amount, payslip_id nullable, on_date, by_user), `staff_adjustments` (bonus / fine / other deduction for a given month), `payroll_runs` (period, status draft/finalized), `payslips` (run_id, staff_id, gross, deductions, net, breakdown jsonb, pdf_path, paid_at, paid_via).

**Stock & sales:** `item_categories`, `items`, `stock_movements` (item_id, qty ±, kind, ref_type, ref_id), `suppliers`, `purchases`, `purchase_lines`, `customers`, `services`, `invoices`, `invoice_lines` (item_id or service_id, qty, rate, tax, staff_id), `payments`.

**Workshop:** `vehicles`, `job_cards`, `job_card_lines`, `job_card_staff`.
**Tuition:** `students`, `batches`, `enrollments`, `class_sessions`, `student_attendance`, `fee_dues`.
**Salon:** `appointments`, `appointment_services`.

Large, fast-growing table: `attendance_events`. Indexed on `(business_id, staff_id, server_time)`. Can be partitioned by month later.

## 10. Security & reliability

- RLS on every table, tested in CI. No table is ever created without policies (a CI check fails if any public table has RLS off).
- The service-role key only lives in Edge Functions, never in the app.
- Private storage buckets, short-lived signed URLs.
- Audit log for attendance edits, payroll changes, role changes, plan changes.
- Owners can export their data (CSV), which also guards against the lack of backups on the free tier. **We upgrade to Supabase Pro (daily backups) before the first paying customer's data matters.**
- Free-tier pause: until upgraded, a small scheduled ping (e.g. a free GitHub Action) keeps the project active.
- Errors and crashes go to Sentry. Product analytics (PostHog free tier) is optional, Phase 4.

## 11. Testing approach
- `packages/payroll`: pure functions, unit tested with Vitest, covering every pay type, half days, joining/leaving mid-month, advances spread across months, advance deduction capped at net pay with carry-forward, multiple open advances, overtime, commission.
- Database: pgTAP tests for RLS isolation, triggers (stock totals), plan limits.
- Edge Functions: tested against a local Supabase (`supabase start`).
- Mobile: component tests for key screens. Maestro end-to-end flows (sign up → add staff → clock in → run payroll) in Phase 3+.

## 12. Build phases

| Phase | Scope | Done when |
|---|---|---|
| **0. Foundation** | Monorepo, Supabase project + local dev, CI, auth (Google + email OTP), organizations/businesses/memberships, RLS helpers + tests, module registry, app shell with business switcher, i18n, theming | An owner can sign up, create a business of any type, and see a module-driven home screen |
| **1. Staff & attendance** | Staff, invites, roles, shifts, clock-in with selfie + geofence + offline queue, flags review, daily roll-up, leave & holidays, worker's own history | Workers clock in from their phones; owner sees an accurate daily board |
| **2. Payroll** | Advances ledger (record, instalments, balances, worker view), adjustments, payroll run, drafts, finalize/lock, payslip PDF + WhatsApp, worker payslip view, kiosk mode | A month's salary for all pay types is right and shared in minutes |
| **3. Inventory, customers, invoices** | Items, movements, purchases, low-stock alerts, customers, invoices with GST option + UPI QR, payments, basic reports | A shop can track stock and bill customers |
| **4. Vertical modules** | Workshop job cards, tuition batches/fees/student attendance, salon appointments/commission | Each of the 3 business types has its own day-to-day flow |
| **5. SaaS layer** | Plans, limits, Razorpay subscriptions, trial/expiry, platform admin web panel, Play Store release | A stranger can download, subscribe and pay without talking to you |

Phases 1–2 are the MVP worth showing to the first real businesses.

## 13. Scaling path (no rewrite)
1. Free tiers → **Supabase Pro** when there are paying customers (backups, no pausing, 8 GB DB).
2. Add indexes and partition `attendance_events` by month as it grows.
3. Heavy reports → materialized views refreshed by pg_cron.
4. Many thousands of businesses → read replicas / larger compute on Supabase, all without changing app code.
5. If ever needed, Supabase is plain Postgres and can be moved to any host.

## 14. Calls made by the designer (please check)
- Android first, iOS later (avoids $99/yr until there's revenue).
- Sign-in: Google + email OTP for v1, phone OTP later (SMS costs money).
- Geofence default 150 m, flagged punches are reviewed, never auto-rejected.
- Selfies deleted after 90 days to stay inside free storage.
- Monthly salary prorated on calendar days by default (26/30-day option in settings).
- Managers can't see payroll unless the owner allows it.
- Languages at launch: English, Hindi, Marathi.
- Prices in §8.8 are placeholders.
- Web admin hosted on Cloudflare Pages rather than Vercel Hobby (Hobby forbids commercial use).

## 15. Left to the builder
Exact screen layouts and visual design, component library details, the precise SQL for each policy, notification copy, and report designs. All of these must follow the rules above.
