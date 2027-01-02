# Liftoff — Flight Operations

Liftoff is a mobile-first rocket launch tracker with a mission-control interface. Florida is the default region, with support for California, Virginia, and Texas.

## Product surfaces

- **Website:** Vite + React app deployed through Vercel.
- **Android app:** Expo + React Native app in `apps/mobile/`.
- **Shared launch model:** `packages/core/`.
- **Backend:** Supabase Postgres tables, Row Level Security, Edge Functions, migrations, and scheduled jobs.

## Features

- Upcoming launch feed with Florida selected by default.
- State filters for FL, CA, VA, and TX.
- Mission dossiers with rocket, provider, pad, mission, payload, and available webcast/source details.
- Five launches shown initially, with incremental expansion.
- Mobile calendar and locally saved missions.
- Optional anonymous device registration for push notifications.
- 24-hour, 12-hour, and 1-hour reminders, plus schedule/status-change alerts.
- Mission history for recorded schedule and status changes.
- Cached mobile launch data and a compact, time-bounded Supabase feed to reduce egress.

Launch information is supplied by The Space Devs Launch Library 2 and may change. Liftoff does not guarantee instant launch-status updates. Confirm critical details with the launch provider.

## Local development

Install the monorepo dependencies from the repository root:

```bash
npm install
npm run dev
```

Build the website:

```bash
npm run build
npm run preview
```

Type-check the mobile app:

```bash
npm run typecheck --workspace @liftoff/mobile
```

Run Expo locally:

```bash
cd apps/mobile
npx expo start
```

## Android builds

The internal preview profile produces an installable APK:

```bash
cd apps/mobile
npx eas-cli build --platform android --profile preview
```

The GitHub Actions Android preview workflow uses the following repository secrets:

- `EXPO_TOKEN`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`

The generated `apps/mobile/supabase.config.ts` contains only the public Supabase URL and anon key. Never put a Supabase service-role key or other server secret in the mobile app.

## Supabase deployment

The Supabase project reference is configured in `.github/workflows/supabase-deploy.yml`. The deployment workflow requires the GitHub Actions secret:

- `SUPABASE_ACCESS_TOKEN`

Edge Function secrets are configured in the Supabase project, not committed to this repository. In particular, `SYNC_SECRET` must match the value stored in Supabase Vault for scheduled requests.

Database changes live in `supabase/migrations/`. Apply pending migrations to the Supabase project before relying on features that use new columns, constraints, or views. The notification scheduler is documented in `supabase/scheduling/`.

## Repository layout

- `src/` — website
- `apps/mobile/` — Expo / React Native app
- `packages/core/` — shared launch types, normalization, and state coverage
- `supabase/functions/` — launch sync, notification dispatch, test notifications, and public mission history
- `supabase/migrations/` — database schema changes
- `supabase/scheduling/` — Supabase Cron setup and maintenance SQL
- `.github/workflows/` — CI, Android preview, Supabase deployment, and scheduled-task workflows

## Data source

The Space Devs Launch Library 2: https://thespacedevs.com/llapi

Liftoff is an unofficial community project. Verify launch dates, status, and viewing information with the launch provider.
