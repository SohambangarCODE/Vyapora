# Phase 2b: selfie and invite-attempt cleanup — design

Approved by the owner on 2026-12-24. Short design (small change).

## Intent

Keep Vyapora inside Supabase's free storage (1 GB) for good. Spec §4 budgets ~15 MB of selfies per
business per month, so photos must not be kept forever: **selfies are deleted after 90 days, attendance
records stay** (spec §4, §12). The invite-code attempt log (used only to rate-limit wrong codes) is also
trimmed so it doesn't grow without end.

## Decisions

- **Kiosk mode is dropped.** Every employee has their own phone, so the shared-tablet kiosk from spec §8.2
  is not built; the spec is updated. The `punch_source` value `'kiosk'` stays in the enum (removing an enum
  value is costly and harmless to keep) but nothing creates it.
- **Selfies are deleted through the Storage API, not SQL.** The cloud project has the `protect_delete`
  trigger on `storage.objects` (direct deletes are refused), and deleting the metadata row would leave the
  file itself in storage, still using quota. So the cleanup is an Edge Function using the service-role
  client's `storage.from('selfies').remove(paths)`.
- **Schedule:** pg_cron runs nightly at 21:00 UTC (02:30 IST), after the attendance roll-up (19:30 UTC),
  and calls the function through `pg_net` (`net.http_post`). The project URL comes from a Vault secret the
  owner creates once (the function needs no key, since JWT verification is off); no secret key passes through Claude.
- **What gets deleted:** selfies of punches whose `punched_at` is more than 90 days ago. The punch row
  stays; its `selfie_path` is set to null and a new `selfie_deleted_at timestamptz` records when. Updating
  these columns is allowed in finalized months (the payroll lock only fires on punched_at, kind, status,
  staff_id). Selfie files with no punch row (a failed sync) older than 90 days are deleted too.
- **Batches:** at most 1,000 files per run (one `remove` call), so a large backlog clears over several
  nights within the free plan's function limits.
- **Safe to call by anyone:** the function deploys with `verify_jwt = false` (publishable keys are not
  JWTs) and only ever does the fixed cleanup. It records each run and does nothing if the last run was
  under an hour ago, so a stranger calling the URL can't make it run constantly.
- **App:** review screens show "Photo deleted after 90 days" for a punch with `selfie_deleted_at`,
  instead of the "no selfie" look.
- **Invite attempts:** a plain pg_cron SQL job deletes `invite_attempts` older than 30 days, nightly.
- **Cost:** none on the free plan (≈30 function calls a month; pg_cron and pg_net are free extensions).

## Owner's one-time steps (manual, after the push)

1. Deploy the function: `pnpm exec supabase functions deploy cleanup-selfies`.
2. Enable the `pg_net` extension in the dashboard (if the migration can't).
3. Run one SQL statement in the dashboard SQL editor creating the Vault secret with the project URL.

## Approaches considered

- **Edge Function + pg_cron (chosen):** frees real storage, runs inside Supabase, free.
- **SQL delete with the protection switched off:** rejected — leaves files in storage, so nothing is freed.
- **Scheduled GitHub Action with the secret key:** rejected — GitHub pauses scheduled workflows after
  60 days without commits, so cleanup could silently stop; and it needs the secret key stored outside
  Supabase.

## Left to the builder

Table and column names for the run record, the exact function structure, how the cron job reads Vault,
and how local tests exercise the selection logic (a SQL function returning the batch of expired paths is
testable in PGlite; the Storage call itself is not).
