# Examinery — Multiplatform CBT & Exam Prep

A computer-based testing (CBT) and exam preparation platform for students: timed exams, practice mode, automatic scoring, performance history, and **offline exams** on desktop. Built as a Turborepo monorepo covering web, Windows/macOS desktop, Android, admin, and a shared Rust API.

**Live:** [Students](https://examinery.vercel.app) · [Admin](https://admin-examinery.vercel.app) · [API](https://api-examinery.vercel.app)

## Platforms

| Platform | App | Notes |
|----------|-----|--------|
| **Web** | `apps/web` | Student portal (Next.js) — examinery.vercel.app |
| **Windows / macOS** | `apps/desktop` | Electron app with **offline packs** and result sync |
| **Android** | `apps/mobile` | Expo / React Native (iOS planned) |
| **Admin** | `apps/admin` | Content & student management — admin-examinery.vercel.app |
| **API** | `apps/api` | Rust (Actix-web) on Turso/libsql — api-examinery.vercel.app |

## Features

**Students**
- Register / login, profile, activation keys
- Browse exams and subjects, practice or full timed exam modes
- Randomized questions & options, question navigation and review
- Automatic scoring, results with per-subject breakdown, answer review
- Performance history and bookmarks
- **Offline exams (desktop):** download a question pack, take the exam without a network, results sync automatically when back online

**Admin**
- Manage questions (bulk import/export), subjects, topics, and exams
- Students, activation keys, payments, audit log

## Repository layout

```
apps/
  api/        Rust Actix API (auth, exams, sessions, offline sync) + Dockerfile.vercel
  web/        Student web app (Next.js)
  admin/      Admin dashboard
  desktop/    Electron desktop app (offline-capable)
  mobile/     Expo Android app
  backend/    Legacy Express API (unused by current clients)
packages/
  types/      Shared TypeScript types
  api-client/ Typed API client used by all frontends
  utils/      Shared utilities
```

## Tech stack

- **Monorepo:** Turborepo + npm workspaces
- **API:** Rust, Actix-web, libsql (Turso), JWT auth
- **Web / Admin:** Next.js, React, Tailwind CSS
- **Desktop:** Electron 30, Vite, React
- **Mobile:** Expo SDK 51, React Native
- **Deploy:** Vercel (web, admin, API container), EAS Build (Android), electron-builder (Windows NSIS, macOS DMG)

## Development

```bash
npm install
npm run dev          # turbo: all apps
npm run typecheck    # all packages
```

### API (Rust)

```bash
cd apps/api
# Local SQLite if TURSO_AUTH_TOKEN is empty; otherwise Turso
JWT_SECRET=dev cargo run
# or
JWT_SECRET=dev LOCAL_DB_PATH=./exam_scholars.db ./target/debug/exam-scholars-api
```

Migrations in `apps/api/migrations/` run automatically on boot.

### Desktop

```bash
cd apps/desktop
npm run dev          # Electron + Vite on :3001
npm run build        # tsc + vite + electron-builder → release/
```

### Mobile

```bash
cd apps/mobile
npx expo start
npx eas build --platform android --profile preview   # APK via EAS
```

## Offline exams (desktop)

1. **Prepare pack** (online): `POST /api/auth/offline-packs` — returns questions *with* answers; free-tier quota is burned at download.
2. **Take exam** (offline): answers graded locally against the pack; session stored on disk (`userData/offline/`).
3. **Sync** (on reconnect): `POST /api/auth/offline-sessions` — server re-grades idempotently and files the result in history/stats.

The sidebar shows pending syncs with a **Sync now** action; sync also runs on app start and when the network returns.

## Environment

Key variables for the API (see `apps/api/.env.example`):

| Variable | Purpose |
|----------|---------|
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | Turso DB (empty token → local SQLite) |
| `JWT_SECRET` | Auth signing |
| `RESEND_API_KEY` / `EMAIL_FROM` | Transactional email |
| `PAYSTACK_SECRET_KEY` | Paystack payments (`sk_…` from dashboard → Settings → API Keys) |
| `FRONTEND_URL` / `CORS_ORIGINS` | Web origins |

Frontends use `NEXT_PUBLIC_API_URL`, `VITE_API_URL`, or `EXPO_PUBLIC_API_URL` (must include the `/api` prefix). The mobile app defaults to the production API (`https://api-examinery.vercel.app/api`) when no env var is set.

The web app's canonical origin (metadata, sitemap, robots, OG URLs) comes from `NEXT_PUBLIC_SITE_URL` (see `apps/web/.env.example`); it defaults to `https://examinery.vercel.app` when unset.

### Email delivery (verification, password reset, activation keys)

All email is sent from the Rust API via [Resend](https://resend.com). If users report **verification emails not arriving**:

1. Set `RESEND_API_KEY` (start with `re_…` from Resend → API Keys) and `EMAIL_FROM` on the API deployment (Vercel → Project → Settings → Environment Variables), then redeploy.
2. **Verify your sender domain** in Resend (Domains → Add Domain, add the DNS records). Until the domain is verified, Resend only delivers to the email address of the Resend account owner — everyone else gets nothing.
3. Use a from-address on the verified domain, e.g. `Examinery <noreply@yourdomain.com>`. The default `onboarding@resend.dev` only works for testing to your own Resend login email.
4. Check API logs for `Failed to send verification email` — if `RESEND_API_KEY` is missing, the log line includes the verification link so you can still manually verify a user.
5. Users can resend from the check-email screen; admins can resend from the admin dashboard (users → resend verification), which now actually sends the email.

### Payments (Paystack)

Activation (₦3,000) is paid through [Paystack](https://paystack.com):

1. Create a Paystack account and complete business verification.
2. Copy your **Secret Key** from Dashboard → Settings → API Keys & Webhooks (`sk_test_…` for test mode, `sk_live_…` for live).
3. Set `PAYSTACK_SECRET_KEY` on the API deployment and redeploy.
4. Set the same `FRONTEND_URL` used by the API (e.g. `https://examinery.vercel.app`) so Paystack can redirect back to `/dashboard/payment/callback`.
5. Payments are verified server-side against Paystack before any account is activated.

Until `PAYSTACK_SECRET_KEY` is set, `/api/auth/payments/init` returns a clear "payment not configured" error instead of activating accounts without payment.

## License

All rights reserved © Fabiconcept.
