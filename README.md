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

## Going to production — checklist

- **Email:** Supabase's built-in email sender is heavily rate-limited. Configure a free custom SMTP (e.g. Resend or Brevo) in the Supabase dashboard before real users sign in.
- **Free tier pause:** a free Supabase project pauses after 7 days without activity. Upgrade to Pro (≈$25/mo, daily backups) before the first paying customer's data matters.
- **Security model:** every table has Row Level Security; clients may only update whitelisted columns. New tables must enable RLS **and** revoke Supabase's default write grants (see `supabase/migrations/20261223000002_rls.sql`).

## Database tests

`supabase/tests/*.test.ts` run every migration in an in-memory Postgres (PGlite) with a small stub of Supabase's `auth` schema and roles, then check behaviour and tenant isolation as signed-in and signed-out users. Set `DB_TEST_URL` to run the same suite against a real, migrated database instead; CI does this on a local Supabase stack. If CI warns that database types are stale, download its `database-types` artifact and commit it.
