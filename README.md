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
| `FRONTEND_URL` / `CORS_ORIGINS` | Web origins |

Frontends use `NEXT_PUBLIC_API_URL`, `VITE_API_URL`, or `EXPO_PUBLIC_API_URL` (must include the `/api` prefix).

## License

All rights reserved © Fabiconcept.
