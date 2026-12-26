# Vyapora

One mobile app for small businesses — car workshops, tuition classes, salons and more — to run staff, attendance, salary and stock. Sold as a subscription (SaaS); each business gets a shared core plus modules for its type.

- Design: [docs/superpowers/specs/2026-12-23-vyapora-saas-design.md](docs/superpowers/specs/2026-12-23-vyapora-saas-design.md)
- Current plan: [docs/superpowers/plans/2026-12-23-phase-0-foundation.md](docs/superpowers/plans/2026-12-23-phase-0-foundation.md)

## Repository layout

```
apps/mobile/        Expo (React Native) app — routes in src/app/
packages/shared/    zod schemas, domain constants, Supabase database types
packages/modules/   module registry (manifests, dependencies, tab layout)
supabase/           config, SQL migrations, database tests (@vyapora/db)
```

## Prerequisites

- Node.js 22+ and pnpm 9 (`npm install -g pnpm@9`)
- **Docker Desktop** — only for running Supabase locally (`pnpm db:start`). Database tests do not need it.
- Android Studio emulator or an Android phone with Expo Go

## Setup

```sh
pnpm install
pnpm test          # all unit + database tests (no Docker needed)
pnpm typecheck
pnpm lint
```

### Run the backend locally

```sh
pnpm db:start              # starts Supabase in Docker and applies migrations
pnpm exec supabase status  # shows API URL, publishable/anon key, Studio and Mailpit URLs
```

- Studio (database UI): http://127.0.0.1:54323
- Mailpit (sign-in emails with the 6-digit code): http://127.0.0.1:54324
- `pnpm db:reset` re-applies all migrations; `pnpm db:types` regenerates `packages/shared/src/database.types.ts` (CI fails if it is stale).

### Run the app

```sh
cp apps/mobile/.env.example apps/mobile/.env   # fill in URL + key from `supabase status`
pnpm --filter mobile start
```

On the Android emulator the host machine is `10.0.2.2`, so the local URL is `http://10.0.2.2:54321`. On a phone, use your computer's LAN IP.

Sign in with any email; read the code in Mailpit.

### Cloud backend and installable Android app (no Docker)

```sh
pnpm exec supabase login
pnpm exec supabase link --project-ref <20-letter project ref>
pnpm exec supabase db push --remote   # without --remote this CLI targets the local stack
```

In the Supabase dashboard, connect a custom SMTP sender (needed to edit email templates), then set the **Confirm signup** and **Magic Link** templates to `supabase/templates/magic_link.html` and the email OTP length to 6.

The app's Supabase URL and publishable key are stored as EAS environment variables (`preview` and `production`). Build an installable APK with:

```sh
cd apps/mobile
npx eas-cli@latest build --profile preview --platform android
```

### Google sign-in (optional)

Needs a development build (not Expo Go) and OAuth client IDs from Google Cloud:

1. Create a Web client ID (and an Android client ID with your app's SHA-1) in Google Cloud console.
2. Set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `apps/mobile/.env`.
3. Set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` for Supabase.
4. Build: `npx expo run:android` or `npx eas-cli@latest build --profile development --platform android`.

The Google button only appears when `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set.

## Phase 1: staff, attendance and leave

**How a worker joins.** The owner adds the person under **Staff**, taps **Create invite code** and shares it (WhatsApp/SMS). The worker installs the app, signs in with their own email, chooses **Join with an invite code** and enters the 6-character code. Codes work once, expire after 7 days and are case- and space-insensitive; ten wrong codes in an hour lock that account out of joining for the rest of the hour. Workers only see Home, Attendance and Leave.

**Clocking in.** The worker taps **Clock in**: the app takes a high-accuracy location (15 s limit), shows any warning (away from the shop, poor accuracy, fake-location app), then takes a front-camera selfie shrunk to 320 px. Nothing blocks the punch: without location, camera or internet it is still saved on the phone and flagged for the owner. Punches wait in an on-device queue and sync when the app opens, returns to the foreground or the internet comes back; the server ignores a punch it already has, so a retry never doubles it.

**Selfies** go to the private Storage bucket `selfies`, in `<business id>/<staff id>/<punch id>.jpg`. Workers can only upload into their own folder; owners and managers of that business can view them, through links that expire after 60 minutes.

**Board and corrections.** Owners and managers see today's board (in, late, absent, on leave, flagged), can approve or reject flagged punches, correct a time, add a missed punch or change a day's status. Every correction needs a note and is written to `audit_log`. Nobody can act on their own punches, days or leave. Set the shop location and allowed distance from the board before staff start clocking in.

**Nightly roll-up.** If the database has the `pg_cron` extension (Supabase does), the job `vyapora-attendance-rollup` runs at 19:30 UTC (01:00 IST) and stores yesterday's attendance for every business. Days are also refreshed whenever a past punch, leave approval or holiday changes. To check the job: `select * from cron.job;` in the SQL editor.

**Rolling Phase 1 out to the cloud project:**

```sh
pnpm exec supabase db push --remote   # applies migrations 5–9
pnpm db:types:linked                   # regenerate database types from the cloud schema
pnpm turbo run typecheck lint test --concurrency=1
cd apps/mobile && npx eas-cli@latest build --profile preview --platform android
```

The new app needs camera and location permissions; the texts are in `apps/mobile/app.json`, so a new build is required (an over-the-air update is not enough).

## Phase 2a: salary and advances

**Who can see pay.** The owner always can. A manager can only after the owner turns on **Can see and run payroll** on that manager's staff page. Everyone else sees nothing about pay except their own payslips and advances. All of it needs the Payroll module switched on.

**Giving an advance.** On a staff member's page tap **Give advance**: amount, date, how it was paid (cash, UPI, bank), an optional note and an optional photo of the signed slip. Choose how it is paid back: **all from the next salary**, **a fixed amount every month** (or split over 2, 3, 4 or 6 months), or **manually**. If the slip photo fails to upload, the advance is still saved. The staff list shows a badge for everyone who owes money. Under **Advances**, **Record repayment** takes back cash (it pays off the oldest advance first), and **Void** cancels an advance that nothing has been recovered from yet (a reason is required). **Outstanding advances** on the payroll screen lists everyone who owes, largest first, with the total and **Export CSV**.

**Working out a month.** Salary can only be worked out after the month has ended. Open **Payroll**, pick the month, tap **Work out salary**. The phone computes every payslip from the month's attendance, leave, holidays, pay settings, bonuses/fines and advances, and saves it as a draft. You can open a person and change any line, but every change needs a reason and is marked "Changed by hand". **Add bonus or fine** adds a bonus, commission, fine or other deduction and recalculates straight away. If attendance changed after the draft was made, the app refuses to save edits or finalize until you tap **Recalculate**, so nobody is paid from old numbers. The owner chooses how monthly salaries are counted: calendar days, or a fixed 26 or 30 days (a full month always pays the whole salary; each day lost costs salary ÷ 26 or ÷ 30). Every pay change is kept with the month it applies from, and each month is paid at the pay in force that month. When you change someone's pay, the staff form asks whether it applies from this month or last month; earlier months keep the old pay. A change can't be dated into a month whose salary is already finalized (unlock it first), and editing only a phone number or name doesn't touch pay.

**Finalizing.** **Finalize** locks the month: advance recoveries are taken off the balances (each advance by its own plan; a manual advance is only recovered when you set an amount by hand), and that month's attendance, leave and holidays can no longer change. A worker who clocks in on a locked day is still recorded, but flagged "After salary was finalized". After finalizing, each person has **Share payslip** (a PDF in the app's language, via WhatsApp or anything else) and **Mark paid** (date plus cash/UPI/bank; tap again to clear it). Only the owner can **Unlock** a month (a reason is required). Unlocking puts the recovered advance money back and opens the month for changes. Everything is written to `audit_log`.

**Workers.** A worker's home has **My salary**: their finalized payslips, newest first, each with net pay and whether it has been paid, plus **Download / share** as PDF. **My advances** shows what they still owe and every recovery and repayment. Drafts are never visible to workers.

**Rolling Phase 2a out to the cloud project:**

```sh
pnpm exec supabase db push --remote   # applies migrations 10–14
pnpm db:types:linked                   # regenerate database types from the cloud schema
pnpm turbo run typecheck lint test --concurrency=1
```

The app now uses the camera for slip photos, plus `expo-print` and `expo-sharing`, so it needs a new build (an over-the-air update is not enough).

## Phase 2b: cleanup

Selfies use most of the free 1 GB of storage, so **photos are deleted 90 days after the punch**. The punch itself is kept forever; on the punch review screen it shows "Photo deleted after 90 days". Selfie files more than 90 days old that no punch points to (an upload whose punch never arrived) are deleted too. Invite-code attempts (only used to limit wrong codes per hour) are deleted after 30 days.

Both run nightly at 02:30 IST (21:00 UTC), after the attendance roll-up. Invite attempts are deleted by a database job. Selfies are deleted by the `cleanup-selfies` Edge Function (`supabase/functions/cleanup-selfies`), because Supabase only frees storage when files are deleted through the Storage API. It deletes at most 1,000 photos a night, oldest first, so a backlog clears over a few nights. It runs with JWT verification off; anyone calling its address only triggers this same cleanup, and it does nothing if it already ran within the hour. Cost on the free plan: none.

**Rolling Phase 2b out to the cloud project** (one time):

1. Apply the migration and deploy the function. `--use-api` bundles on Supabase's side, so Docker isn't needed:

   ```sh
   pnpm exec supabase db push --remote   # applies migration 15
   pnpm exec supabase functions deploy cleanup-selfies --no-verify-jwt --use-api
   ```

2. In the dashboard, **Database → Extensions**: check that `pg_net` and `pg_cron` are enabled (the migration enables them when it can).
3. In the dashboard **SQL Editor**, store the project's address for the nightly job (replace the ref with yours):

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   ```

4. Optional check: run the nightly job by hand in the SQL Editor, then look at **Edge Functions → cleanup-selfies → Logs** for a line like `cleanup-selfies {"skipped":false,"removed":0,"marked":0}`. If it ran within the last hour it reports `"skipped":true`; wait an hour and try again.

   ```sql
   select public.trigger_selfie_cleanup();
   ```

   It fails with `MISSING_PROJECT_URL` if step 3 was skipped.

**Is the cleanup working?** Any time, in the SQL Editor:

```sql
select job, last_run_at, last_ok_at from public.maintenance_runs;
```

`last_ok_at` for `cleanup-selfies` should be within the last day. If it's older (or empty) while `last_run_at` is recent, the function is failing: see its logs. If both are old, the nightly job isn't reaching the function: check `select * from cron.job_run_details order by start_time desc limit 5;`.

## Phase 3a: inventory

Owners and managers keep a stock list: items with a unit (pcs, kg, litre and so on), category, SKU, prices and a reorder level; stock in, stock out (used, sold, damaged, lost, returned) and counts, each kept forever in the item's history, with Undo for a mistaken entry. Suppliers and multi-item purchases (cancel with a reason) stock several items in at once; the home screen shows how many items are low, and the list exports to CSV.

Stock changes need an internet connection (they are checked on the server so two phones can't double-count). Cost on the free plan: none.

**Rolling Phase 3a out to the cloud project** (one time):

```sh
pnpm exec supabase db push --remote   # applies migrations 16 and 17
```

Inventory is already switched on for general, workshop and salon businesses (tuition businesses don't get it). It shows on the home screen for owners and managers; workers don't see it.

## Phase 3b: billing

Owners and managers bill customers or walk-ins with simple GST (CGST + SGST): numbered invoices (`INV/2026-27/0001`, a new series each financial year, no gaps), share a PDF with a UPI QR for the balance, and record payments later with Undo. A saved invoice never changes; cancel it with a reason (stock goes back). Customers show what they owe, and Reports total sales, collections, GST, purchases and dues for any period up to a year, with a CSV of the period's invoices for the accountant.

Saving an invoice or a payment needs an internet connection (numbers are handed out on the server). Cost on the free plan: none.

**Rolling Phase 3b out to the cloud project** (one time):

```sh
pnpm exec supabase db push --remote   # applies migrations 18, 19 and 20
```

Before the first invoice, the owner opens **More → Billing settings** and fills in the GSTIN (to charge GST), the UPI ID (for the QR), the phone and footer printed on invoices, and optionally the first invoice number. Managers can bill but can't change these settings. Customers, invoices and reports are already switched on for every business type; workers don't see them.

## Phase 4a: workshop

Built for car and bike workshops, around the problems they actually have:

- **"There was no scratch when I gave it to you."** Each job card starts with a check-in record written with the customer at the counter (odometer, fuel level, complaint, existing damage, things left in the car) plus photos. It can't be edited later, and it prints on the job card PDF with a signature line.
- **"I never agreed to that."** Parts and labour added while the car is being worked on show *Needs customer's OK* until the owner records who agreed and how (in person, by phone or on WhatsApp). The car can't be delivered while anything waits for an OK. The estimate goes out on WhatsApp in one tap.
- **"Is my car ready?"** The job board shows every car in the workshop, with overdue promises in red. Mechanics see only their own jobs (no prices, no customer phone numbers) and tap *Start work* / *Mark ready*. The owner then sends *Your car is ready* on WhatsApp.
- **Billing from the job card.** *Deliver car and make bill* turns the approved lines into a normal invoice. Parts from stock are taken out of inventory and payment is recorded. It also notes whether the old parts went back to the customer.
- **Customers who don't come back.** Delivery saves the next service date (6 months suggested) and km. *Due for service* lists cars due in the next week or up to two months overdue, with a WhatsApp reminder.
- **Re-work.** A job can be marked as re-work of a recent one, so repeat repairs are visible.

Vehicles keep their full service history. Job photos are shrunk on the phone (about 100–200 KB) and deleted by the daily cleanup 90 days after the job closes, which keeps storage inside the free plan. Saving needs an internet connection. Cost on the free plan: none.

**Rolling Phase 4a out to the cloud project** (one time):

```sh
pnpm exec supabase db push --remote                 # applies migrations 21, 22 and 23
pnpm exec supabase functions deploy cleanup-selfies # the daily cleanup now also removes old job photos
```

The Workshop tab is switched on for workshop businesses. Owners and managers get the job board. Workers get **My jobs**, showing the jobs they are assigned to.

## Phase 4b: business dashboards and tuition

**Home is made for each kind of business.** After sign-in, Home shows the business's type and the member's role under its name, then a dashboard for that trade:

- **Workshop owner or manager:** cars in the workshop today, then *New job card*, *Job board* and *Due for service*, today's billing, low stock and staff today.
- **Tuition owner or manager:** batches today and how many aren't marked yet, fees due and collected this month, then *Mark attendance*, *Collect fees* and *Add student*, and staff today.
- **Salon and other businesses:** money, stock and staff cards. The salon dashboard comes with the salon module.
- **Workers:** the clock, then their own day: a mechanic's open jobs, or a teacher's batches today with a *Mark attendance* button.

Every tool the business has switched on is still listed under *All tools*.

**Tuition**, built around the problems coaching classes actually have:

- **Fees slip through.** Each student is added to a batch with a monthly fee, a course fee split into parts, or free. Monthly fees fall due on the business's chosen day (the 10th to start). *Fee dues* lists who owes what since when, and sends a polite WhatsApp reminder to the parent naming the months. The reminder date is recorded so nobody gets chased twice in a day.
- **"We already paid."** Every payment makes a numbered receipt (`REC/2026-27/0001`) that says which months it paid. It can be shared as a PDF or sent on WhatsApp. A receipt is never deleted: cancelling one keeps it, marked cancelled with the reason, and the months it paid become due again.
- **Parents find out late that a child skipped class.** The teacher opens the batch, everyone starts present, they tap who's absent and save. Then one tap per absent student sends the parent a WhatsApp message. Teachers can mark only today or yesterday; owners can correct any past day.
- **Joining mid-month, discounts, leaving.** A student's first fee falls on their joining date. A single month's fee can be changed or waived, but only with a reason, and never below what's already paid. Leaving a batch stops future fees and drops unpaid parts for later months.
- **Batches and teachers.** A batch has days, time, seats, a usual fee and a teacher. Teachers see only their own batches and the students in them, never fees.

Saving needs an internet connection. Cost on the free plan: none.

**Rolling Phase 4b out to the cloud project** (one time):

```sh
pnpm exec supabase db push --remote   # applies migrations 24, 25 and 26
```

The Tuition tab is switched on for tuition businesses. Owners and managers get the full tuition tools. Teachers get **My batches today**.

## Going to production — checklist

- **Email:** Supabase's built-in email sender is heavily rate-limited. Configure a free custom SMTP (e.g. Resend or Brevo) in the Supabase dashboard before real users sign in.
- **Free tier pause:** a free Supabase project pauses after 7 days without activity. Upgrade to Pro (≈$25/mo, daily backups) before the first paying customer's data matters.
- **Security model:** every table has Row Level Security; clients may only update whitelisted columns. New tables must enable RLS **and** revoke Supabase's default write grants (see `supabase/migrations/20261223000002_rls.sql`).

## Database tests

`supabase/tests/*.test.ts` run every migration in an in-memory Postgres (PGlite) with a small stub of Supabase's `auth` schema and roles, then check behaviour and tenant isolation as signed-in and signed-out users. Set `DB_TEST_URL` to run the same suite against a real, migrated database instead; CI does this on a local Supabase stack. If CI warns that database types are stale, download its `database-types` artifact and commit it.
