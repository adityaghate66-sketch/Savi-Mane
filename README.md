# SaviMane — Healthy Food Subscription & Delivery Platform

SaviMane is a complete healthy tiffin / meal subscription and delivery platform built step by step across **8 stages**. It is a **JavaScript-only** monorepo (`.js` / `.jsx`, no TypeScript source) containing four apps and four shared packages:

| App / package | What it is | Stack |
| --- | --- | --- |
| `apps/customer-app` | Customer mobile/web app | Expo SDK 58, React Native 0.88, React Navigation 7, Zustand, TanStack Query, NativeWind 4, Firebase Auth, Socket.IO client |
| `apps/backend` | REST API + realtime server + job scheduler | Node.js 22, Express 5, PostgreSQL (`pg`), Firebase Admin, Socket.IO, BullMQ + Redis (optional), Razorpay REST API, Cloudinary signing, FCM Admin |
| `apps/admin-dashboard` | Admin web console | Next.js 15 (App Router), React 19, Tailwind CSS, TanStack Query, Firebase Email/Password Auth |
| `apps/delivery-app` | Delivery partner app | Expo SDK 58, React Native, React Navigation, Zustand, Firebase Auth, Expo Location, Socket.IO client |
| `packages/constants`, `shared-utils`, `validation`, `catalog-data` | Shared diet/cuisine constants, formatters, validators, starter catalog (84 dishes + 12 plans) | Plain CommonJS |

> **Status: all 8 stages are implemented and locally verified.**
> The full customer → payment → order → delivery → rating/notification loop works against the local PostgreSQL + Firebase Auth Emulator + Express backend. Real Razorpay checkout, live SMS/Google login, FCM push, Cloudinary uploads, and live Firebase staff provisioning require your own credentials — see [Credential-dependent behavior](#7-credential-dependent-behavior-no-faking). Missing credentials always produce honest errors; nothing is faked.

---

## 1. Stage-by-stage feature map

| Stage | Area | What is implemented |
| --- | --- | --- |
| **1** | Customer app UI + catalog | 17 customer screens, 84 dishes / 12 plans, 4 strict diet × cuisine combinations (`VEG`/`NON_VEG` × `NORTH_INDIAN`/`SOUTH_INDIAN`), daily menu rotation (Today/Tomorrow/Upcoming), dish/plan detail with mismatch gates, favorites, addresses, support FAQ, dietary-safety filtering everywhere, local sample/guest mode when no backend is configured |
| **2** | Real Firebase Authentication | Real Phone OTP (`RecaptchaVerifier` + `signInWithPhoneNumber`) and Google sign-in on web (native implementations via `@react-native-firebase/auth` + Google Sign-In v17), real ID-token session persistence, logout privacy, real Firebase `displayName` update, emulator-only OTP helper, honest `EMULATOR` / `LIVE` / `NOT SET UP` banner |
| **3** | Backend API + PostgreSQL + account sync | Express API with SQL migrations 001–005, catalog endpoints with identical dietary filtering, Firebase ID-token verification, profile/preferences bootstrap + sync, address CRUD with one-default constraint and IDOR protection, favorites, Postgres-backed support-ticket rate limiting, FCM token registration, health check |
| **4** | Subscriptions + real Razorpay payments | Server-created subscriptions stay `PENDING` until a Razorpay payment signature verifies and the payment is captured; `POST /api/payments/webhook` verifies the raw-body HMAC, records idempotent `payment_events`, activates once and dedupes retries; refunds, cancellation, renewal; honest 503 `PAYMENT_NOT_CONFIGURED` when keys are absent |
| **5** | Admin dashboard | Firebase Email/Password login gated by the `admins` table; 11 navigation sections (dashboard analytics + manual job triggers, customers + detail/deactivate, plans, food items + Cloudinary signed uploads or manual URL, daily menus, orders, delivery staff + dispatch/assignments, payments + refunds, ratings/reviews + admin replies, support tickets, notifications/broadcasts) |
| **6** | Daily menus, orders, subscriptions & scheduled jobs | Curated daily menus per diet/cuisine (admin-managed or deterministic rotation), idempotent daily order generation (`generateDailyOrders`) with immutable order-item/address/food snapshots, subscription expiry + renewal reminders, BullMQ repeatable schedulers (or manual admin triggers without Redis), notification dedupe via reference keys |
| **7** | Delivery partner app + live tracking + notifications | Delivery app login gated by `delivery_staff`, active assignment list + detail, strict status state machine (`ASSIGNED → ACCEPTED → PICKED_UP → OUT_FOR_DELIVERY → DELIVERED/FAILED`), live location sharing, Google Maps directions URL, Socket.IO rooms (`order:<id>`, `user:<uid>`, `assignment:new`) for realtime order/tracking updates, in-app notifications with read state |
| **8** | Feedback, reviews, notifications & end-to-end verification | Delivered-order ratings (taste, food quality, packaging, delivery experience + comment), food reviews, admin feedback pages, customer notifications center, payments/orders/subscriptions screens, real browser E2E tests for guest, auth emulator, and live backend flows, backend integration suite, CI workflow |

---

## 2. Repository layout

```text
SaviMane/
├── apps/
│   ├── customer-app/            # Expo customer app (stages 1–4, 7–8 UI)
│   │   ├── src/screens/         # Splash, Login, OTP, Home, Menu, Plans, FoodDetail, PlanDetail,
│   │   │                        # Profile, EditProfile, Subscriptions, Orders, OrderDetail,
│   │   │                        # Payments, Notifications, Addresses, Support
│   │   ├── src/services/        # API client, menu/plan/account/subscription/order/payment/
│   │   │                        # notification/review/socket/razorpay services + Firebase auth
│   │   ├── src/hooks/           # TanStack Query hooks + account sync + socket + FCM status
│   │   ├── scripts/             # ui-smoke-test.js, stage2-auth-ui-test.js, stage3-backend-ui-test.js
│   │   └── src/__tests__/       # 25 pure Node unit tests
│   ├── backend/
│   │   ├── src/db/migrations/   # 001_init … 005_daily_menus_updated_at (plain SQL)
│   │   ├── src/routes/          # health, catalog, me, subscriptions/orders/payments/
│   │   │                        # notifications/reviews, admin, delivery
│   │   ├── src/services/        # business logic (subscriptions, payments, orders, delivery, admin…)
│   │   ├── src/workers/         # BullMQ schedulers + idempotent job functions
│   │   └── src/__tests__/       # 9 unit + 16 integration tests (real Postgres + Auth Emulator)
│   ├── admin-dashboard/         # Next.js admin console (port 3001)
│   └── delivery-app/            # Expo delivery partner app
├── packages/
│   ├── constants/               # VEG/NON_VEG, cuisines, meals, roles, auth providers, ticket categories
│   ├── shared-utils/            # currency/date/meal-window formatters (JS + CJS core for Node tests)
│   ├── validation/              # shared diet/cuisine/name/email/E.164 phone/OTP validators
│   └── catalog-data/            # 84 dishes + 12 plans seeded to PostgreSQL and used in sample mode
├── scripts/
│   ├── postgres-local.js        # Project-local PostgreSQL cluster on 127.0.0.1:5433
│   ├── firebase-setup.js        # Beginner wizard writing apps/customer-app/.env
│   ├── verify-firebase-auth.js  # REST-level emulator verification (8 checks)
│   └── seed-local-identities.js # Local demo admin + delivery emulator/DB identities
├── .github/workflows/ci.yml     # Unit tests, admin build, customer export, real integration tests
├── docker-compose.yml           # Optional Postgres 5433 + Redis 6379 containers
├── firebase.json                # Firebase Auth Emulator config (127.0.0.1:9099)
├── package.json                 # npm workspaces + root convenience scripts
└── README.md
```

Full customer-app documentation: [`apps/customer-app/README.md`](apps/customer-app/README.md).

---

## 3. Requirements

- **Node.js 22 LTS** recommended (`>=22.13.0`; Node 25 works but prints harmless Expo `EBADENGINE` warnings).
- **PostgreSQL 17** (or 16/14+) either:
  - installed locally (e.g. `brew install postgresql@17`), started with `npm run db:start` on port **5433**, or
  - via Docker: `docker compose up -d postgres redis` (optional Redis enables BullMQ scheduling).
- **Java 17+** for the Firebase Auth Emulator (`npm run firebase:emulator`).
- **Google Chrome** for the optional browser UI tests (macOS default path `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; override with `SAVIMANE_CHROME_PATH=/path/to/chrome`).

---

## 4. Quick start — full local stack (4 terminals)

### One-time setup

```bash
cd /Users/aditya.66/SaviMane
npm install

# Backend env (local Postgres 5433 + Auth Emulator 9099)
cp apps/backend/.env.example apps/backend/.env

# Start the project-local PostgreSQL cluster on 127.0.0.1:5433
# (creates databases `savimane` and `savimane_test`)
npm run db:start
# ...or with Docker: docker compose up -d postgres
```

#### Optional — use Neon PostgreSQL instead of local Postgres

This repo is linked to Neon project `super-bar-62346050` (branch `production`, org `org-proud-term-56789377`). The Neon CLI (`npm i -g neon@latest`, `neon login`, `neon link --org-id org-proud-term-56789377 --project-id super-bar-62346050`) writes `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) into the git-ignored root `.env.local`.

```bash
npm run backend:neon:migrate   # runs SQL migrations over DATABASE_URL_UNPOOLED
npm run backend:neon:seed      # seeds 84 dishes + 12 plans
npm run backend:neon:start     # Express API using pooled DATABASE_URL
```

These scripts load root `.env.local` only for that process, so the local stack in `apps/backend/.env` keeps working unchanged. SSL is enabled automatically when the connection URL contains `sslmode=require` (or set `DATABASE_SSL=true`).

### Terminal 1 — Firebase Auth Emulator (real OTP / Google / Email-Password logic, free, no SMS)

```bash
npm run firebase:emulator
# Auth Emulator: http://127.0.0.1:9099  (project demo-savimane)
```

### Terminal 2 — backend API (real Express + PostgreSQL)

```bash
npm run backend:setup       # runs SQL migrations + seeds 84 dishes / 12 plans
npm run backend:start       # http://127.0.0.1:4000/api  (health: /api/health)
```

Optional demo staff accounts (requires emulator + backend running):

```bash
npm run seed:identities
```

This creates/refreshes two local emulator accounts and links them to PostgreSQL `admins` / `delivery_staff` rows, then verifies `/api/admin/me` and `/api/delivery/me` with real ID tokens:

| Role | Email | Password | Extra |
| --- | --- | --- | --- |
| Admin | `admin@savimane.local` | `SaviMane@12345` | role `super_admin` |
| Delivery partner | `delivery@savimane.local` | `SaviMane@12345` | phone `+919800000001`, bike |

> These are **local emulator-only demo accounts**. In live Firebase you must create real Firebase users and matching `admins`/`delivery_staff` rows; backend role checks always verify the Firebase token UID against PostgreSQL.

### Terminal 3 — customer app (web)

Copy `.env.example` to `.env` or start with inline env. For the full live backend experience:

```bash
cd apps/customer-app
npx expo start --web --clear
# with these variables in apps/customer-app/.env (or inline):
# EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
# EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:4000/api
# EXPO_PUBLIC_SOCKET_URL=http://127.0.0.1:4000   (optional; defaults to API origin)
```

Open `http://localhost:8081`. Phone OTP test number: `9876543210` (default `+91`) → **Send OTP** → **Fetch code from Firebase Emulator** → verify. Without `EXPO_PUBLIC_API_BASE_URL`, the app runs in honest guest/sample mode (menus/plans local, no fake backend/payment/orders).

### Terminal 4 — admin dashboard & delivery app

Admin dashboard (`http://localhost:3001`):

```bash
cp apps/admin-dashboard/.env.local.example apps/admin-dashboard/.env.local
# Uncomment NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099 in .env.local
npm run admin:dev
```

Delivery app (use a different Expo web port while the customer app runs on 8081):

```bash
cp apps/delivery-app/.env.example apps/delivery-app/.env
# Uncomment EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099 in .env
cd apps/delivery-app
npx expo start --web --port 8082 --clear
```

Sign in with the demo delivery login. `npm run delivery:start` / `npm run delivery:web` also exist for interactive/native start.

---

## 5. Environment files

All `.env` files are git-ignored. Templates are committed.

| File | Purpose | Key variables |
| --- | --- | --- |
| `apps/customer-app/.env` (from `.env.example`) | Firebase Web config + live/sample mode | `EXPO_PUBLIC_FIREBASE_*`, `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL`, `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_SOCKET_URL` |
| `apps/backend/.env` (from `.env.example`) | API, PostgreSQL, auth verification, integrations (local stack) | `PORT`, `DATABASE_URL`, `DATABASE_SSL`, `FIREBASE_AUTH_MODE`, `FIREBASE_AUTH_EMULATOR_HOST`, `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_PATH`, `RAZORPAY_*`, `CLOUDINARY_*`, `REDIS_HOST`, `REDIS_PORT`, `CORS_ORIGINS`, `SUPPORT_TICKET_HOURLY_LIMIT` |
| `.env.local` (repo root, written by `neon init`) | Neon cloud PostgreSQL mode (`backend:neon:*` scripts) | `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX` |
| `apps/admin-dashboard/.env.local` (from `.env.local.example`) | Admin API + Firebase Web config | `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` |
| `apps/delivery-app/.env` (from `.env.example`) | Delivery API + Firebase Web config | `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_SOCKET_URL`, `EXPO_PUBLIC_FIREBASE_*`, `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` |

Expo bakes `EXPO_PUBLIC_*` into the bundle — restart Expo with `--clear` after changing `.env`. Helpers: `npm run firebase:setup` writes the customer `.env` for emulator/unconfigured/live mode.

---

## 6. Core guarantees

### Dietary / cuisine isolation (all 4 combinations)
`VEG`/`NON_VEG` × `NORTH_INDIAN`/`SOUTH_INDIAN` are enforced in:
- bundled sample catalog and PostgreSQL catalog queries (`diet = $1 AND cuisine = $2 AND is_active = TRUE`),
- customer menu/plans/food-detail/deep-link mismatch gates, favorites, daily menus, order generation,
- backend validators (invalid combinations rejected, never silently mixed), and integration tests across all combinations.

### Payment safety
- `POST /api/subscriptions` creates a subscription in `PENDING`. It never activates without a verified payment.
- `POST /api/payments/create-order` calls Razorpay Orders API with an idempotency key; `POST /api/payments/verify` verifies the HMAC signature **and** confirms the payment is captured with the expected amount/order.
- `POST /api/payments/webhook` verifies `X-Razorpay-Signature` over the exact raw body, stores `payment_events` with a unique provider event ID (dedupes retries), activates only on `payment.captured`/`order.paid`, and processes refunds.
- Razorpay Checkout in the customer app is loaded from Razorpay's real web SDK and is **web-only** in this build. Native builds show an honest error; the subscription stays `PENDING` and nothing is charged.
- Admin refunds require real Razorpay credentials; absent keys return `503 PAYMENT_NOT_CONFIGURED`.

### Immutable snapshots & idempotent jobs
- Orders store immutable `delivery_address` snapshots and `order_items` snapshots (name, price, diet, cuisine, meal type, image key) even if the user later edits/deletes an address or admin edits a dish.
- Daily order generation uses a PostgreSQL advisory lock + unique index on `(subscription_id, order_date, meal_type)` and skips existing orders — safe to re-run.
- Subscription expiry and renewal reminders use deterministic `reference_key` uniqueness, so retries never duplicate notifications.
- BullMQ schedulers use `upsertJobScheduler` (stable IDs, no duplicate repeatable jobs). Without Redis the API still runs and admins can trigger the same idempotent functions manually from the dashboard.

### Realtime
- Socket.IO requires a valid Firebase ID token during handshake; clients can only join `order:<id>` rooms they own / are assigned to / administer.
- Customer `OrderDetail` joins the order room and refetches on `order:status` / `tracking:update`; reconnects re-join every tracked room.
- Delivery app receives `assignment:new` and emits location/status updates through the authenticated REST API, which broadcasts to customer rooms.

---

## 7. Credential-dependent behavior (no faking)

| Feature | Local/emulator (works now) | Live credentials required | Behavior when missing |
| --- | --- | --- | --- |
| Customer Phone OTP + Google login | Firebase Auth Emulator (real Firebase verification logic) | Firebase Web config keys; Phone + Google providers enabled; authorized domains; native dev build + `google-services.json` / `GoogleService-Info.plist` + SHA fingerprints | `NOT SET UP` banner, sign-in buttons disabled; guest browsing still works |
| Backend token verification | `FIREBASE_AUTH_MODE=emulator` + emulator on 9099 | `FIREBASE_AUTH_MODE=live`, real `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_PATH` for revocation checks | Server refuses unsafe config (production + emulator is rejected) |
| Admin / Delivery login | Local emulator accounts via `npm run seed:identities` | Real Firebase Email/Password project + `admins`/`delivery_staff` rows; admin-created delivery logins in live mode need `FIREBASE_SERVICE_ACCOUNT_PATH` | Unconfigured banner / sign-in error; non-admin tokens get 403 |
| Razorpay checkout, webhooks, refunds | Integration tests use a local mock gateway with real HMAC verification; UI returns honest 503 when backend keys absent | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; configure webhook URL `https://<api>/api/payments/webhook` | `503 PAYMENT_NOT_CONFIGURED` / `WEBHOOK_NOT_CONFIGURED`; subscription stays `PENDING`, UI says nothing was charged |
| FCM push | In-app notifications persisted in PostgreSQL and shown in the app | Live Firebase project + `FIREBASE_SERVICE_ACCOUNT_PATH` + native Firebase Messaging build/token | Customer hook reports push `unavailable`; backend sends `{sent:false, reason:'FCM_NOT_CONFIGURED'}` while in-app notification is still stored |
| Cloudinary image upload | Admin can paste a secure `https://` image URL | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | `503 UPLOADS_NOT_CONFIGURED` with clear message |
| Delivery navigation | Google Maps directions URL scheme (no key needed) | Embedded map SDK/key if desired later | URL navigation works without a Maps API key |
| Redis / BullMQ schedules | API runs without Redis; manual admin job buttons work | Redis on `REDIS_HOST:REDIS_PORT` (Docker Compose includes Redis) | Logs warning, schedulers disabled, manual triggers still idempotent |
| Support tickets | Real Postgres rows + hourly rate limit | — | — |

---

## 8. Test, verification & build commands

### Fast unit/build checks (no servers needed except `expo-doctor` cache/network)

| Command | What it verifies | Latest result |
| --- | --- | --- |
| `npm run customer:test` | 25 customer unit tests (Stage 1 catalog/dietary safety + Stage 2 auth helpers) | **25/25 pass** |
| `npm run backend:test` | 9 backend unit tests (config guards, auth middleware, mappers, validators, error handler) | **9/9 pass** |
| `npm run delivery:test` | 7 delivery utility tests (state machine, addresses, Maps URL, location validation) | **7/7 pass** |
| `npm run admin:build` | Next.js production build (13 routes) | **success** |
| `npm run customer:export` | Expo web static export (also proves JS-only bundle compiles) | **success** |
| `npm run customer:doctor` | `expo-doctor` SDK/package health (NativeWind TS generation disabled) | **20/20 pass** |

### Backend integration tests (real Postgres + real Firebase Auth Emulator)

Prerequisites: `npm run db:start` (creates `savimane_test`) and `npm run firebase:emulator` running.

```bash
npm run backend:test:integration
```

Runs 9 Stage 3 integration tests (`api.integration.test.js`) + 7 Stage 4–7 tests (`stage4_7.integration.test.js`) = **16/16 pass**. They run migrations/seed on `savimane_test`, use real emulator-issued JWTs, direct SQL verification, a local HTTP mock of Razorpay's REST API (real HMAC signatures/amount checks still run in backend code), and clean up created emulator users. The test guard refuses to run against any database whose name is not `savimane_test`.

### Browser UI tests (require running services + Chrome)

Start the services described in [Quick start](#4-quick-start--full-local-stack-4-terminals) first. Each script launches headless Chrome via CDP and writes JSON results/screenshots to `preview/`.

| Command | Prerequisites | What it covers | Latest result |
| --- | --- | --- | --- |
| `npm run customer:test:ui` | Expo web on `:8081` (works in emulator+backend mode and unconfigured mode) | 57 guest assertions: all 4 diet/cuisine combos, Today/Tomorrow/Upcoming, deep-link mismatch gates, favorites safety, local persistence, honest checkout/support | **57/57 pass** |
| `npm run customer:test:ui:auth:emulator` | Emulator running + Expo web with emulator auth (backend optional) | 33 assertions: real Phone OTP, wrong-code rejection, returnTo, real JWT/UID, `accounts:lookup` displayName, reload persistence, logout privacy, Google popup cancel + success | **33/33 pass** |
| `npm run customer:test:ui:stage3` | Postgres + emulator + backend on `:4000` **without Razorpay keys** + Expo web on `:8081` with `EXPO_PUBLIC_API_BASE_URL` | 18 assertions: real OTP login, `/api/me` bootstrap/sync, address CRUD, PENDING subscription + honest 503 checkout, support ticket, favorites/review, DB-seeded order/tracking/payment/notification views, delivered rating persisted, payments, notification read | **18/18 pass** |
| `npm run customer:test:ui:auth:unconfigured` | Expo web restarted with `.env` unconfigured | 13 assertions: `NOT SET UP`, disabled auth buttons, no fake login, guest browsing | **13/13 pass** (requires switching `.env` + Metro restart) |
| `npm run firebase:verify-auth` | Emulator running | 8 REST checks: real OTP, wrong-code `INVALID_CODE`, real UID/JWT, cleanup | **8/8 pass** |

UI test scripts need Chrome at the macOS default path unless you set `SAVIMANE_CHROME_PATH` to your Chrome executable.

### Delivery & Admin manual verification

- Admin: `npm run admin:dev` → `http://localhost:3001` → sign in with `admin@savimane.local` / `SaviMane@12345` (after `seed:identities` and `.env.local` emulator setup). `npm run seed:identities` also verifies `/api/admin/me` and `/api/delivery/me` directly with real tokens.
- Delivery: start with `.env` emulator setup on port 8082, sign in with `delivery@savimane.local` / `SaviMane@12345`, view assignments, advance status, share location, open Maps directions URL.

### CI

`.github/workflows/ci.yml` runs on push/PR/manual dispatch:

1. `unit-tests-and-builds`: install → customer/backend/delivery unit tests → admin production build → customer web export.
2. `backend-integration`: PostgreSQL 17 service on port 5433 (`savimane_test`) + Java 17 + Firebase Auth Emulator (`firebase emulators:exec`) → `npm run backend:test:integration`.

Browser UI tests are documented for local runs (they need Chrome, a live Metro dev server, backend, and emulator together).

---

## 9. Stack notes & honest deviations from the original wish list

The project brief listed some libraries that were not used; the delivered code is complete and tested with the following substitutions:

| Requested | Actual in repo | Why / consequence |
| --- | --- | --- |
| Prisma ORM | Raw `pg` + versioned SQL migrations (`apps/backend/src/db/migrations/001–005`) | Full control over PostgreSQL constraints, partial unique indexes, advisory locks, snapshots and transactional payment/webhook logic; no generated client |
| Zod | Hand-written validators in `@savimane/validation` + `apps/backend/src/services/validators.js` | Shared between customer UI and backend; deterministic error shapes |
| JWT library for custom sessions | Firebase Authentication ID tokens (JWTs) verified by `firebase-admin` | Real issuer, phone/Google providers, revocation support; backend never mints its own tokens |
| Jest + Supertest | Node built-in `node:test` + `assert` + real `fetch` HTTP calls + CDP browser scripts | Zero extra test framework deps; integration tests hit the real Express server/Postgres/emulator |
| ESLint + Prettier | Not configured | No lint/format scripts exist; code follows consistent existing style |
| TypeScript | **Not used** — `.js` / `.jsx` only; `typescript` devDependency removed and NativeWind TS file generation disabled | Enforces the JavaScript-only requirement |
| Embedded Google Maps SDK | Google Maps directions URL (`https://www.google.com/maps/dir/?api=1&destination=…`) | Works without an API key; delivery app shows addresses + opens turn-by-turn directions |
| Razorpay native SDK | Razorpay Web Checkout (`checkout.js`) on web | Native customer build reports web-only checkout honestly; subscription remains PENDING and nothing is charged |

Everything else from the requested stack is present: React Native/Expo, React Navigation, Zustand, TanStack Query, NativeWind, Next.js/Tailwind, Node/Express, PostgreSQL, JWT (Firebase ID tokens), Razorpay, FCM Admin, Google Maps links, Cloudinary signed uploads, Redis/BullMQ, Socket.IO.

---

## 10. Troubleshooting (beginner guide)

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `npm run db:start` can't find PostgreSQL binaries | Postgres not installed or not in expected Homebrew paths | `brew install postgresql@17` (or set `SAVIMANE_PG_BIN_DIR`), or use `docker compose up -d postgres` |
| Backend fails to start: `ECONNREFUSED 127.0.0.1:5433` | Postgres not running | `npm run db:start` (or `docker compose up -d postgres`) |
| Integration tests fail “Refusing to run … non-savimane_test” | `TEST_DATABASE_URL` points at dev DB | Leave it unset (default `savimane_test`) or point to a `savimane_test` database |
| HTTP 401 from API | Missing/expired Firebase token, or backend emulator/live mode mismatch | Make sure backend and app use the same Firebase project/emulator; sign in again |
| `503 PAYMENT_NOT_CONFIGURED` on checkout | Backend has no Razorpay keys | Expected locally — subscription stays PENDING, nothing is charged. Add `RAZORPAY_*` keys in `apps/backend/.env` for real payments |
| Admin login says Firebase not configured | `apps/admin-dashboard/.env.local` missing | Copy `.env.local.example`, set emulator URL (local) or real web keys |
| Delivery app login fails with “not an active delivery partner” | Emulator account not linked in `delivery_staff` | Run `npm run seed:identities` with emulator + Postgres + backend running |
| Customer app has no login buttons / says `NOT SET UP` | `apps/customer-app/.env` missing/blank | Run `npm run firebase:setup -- --emulator --yes`, add `EXPO_PUBLIC_API_BASE_URL` for live backend, restart Expo with `--clear` |
| Customer app ignores backend env | `EXPO_PUBLIC_*` baked into Metro bundle | Restart Expo with `--clear` / `-c` |
| `npm run firebase:emulator` fails | Java missing or port 9099 busy | Install Java 17+, free port 9099 |
| Native auth error `auth/native-module-missing` | Running stock Expo Go | Use a dev build: `npx expo run:android` / `npx expo run:ios` with real Firebase config files |
| UI browser test cannot connect to Chrome | Wrong Chrome path | macOS default path expected; set `SAVIMANE_CHROME_PATH` for Stage 2/3 scripts |
| Redis warning at backend start | Redis not running | Optional: `docker compose up -d redis`, or ignore and use manual job triggers in admin dashboard |

---

## 11. Where to make changes next

- **Catalog data:** `packages/catalog-data/foodItems.js` / `plans.js` (then re-run `npm run backend:seed`).
- **Backend schema:** add a new SQL migration in `apps/backend/src/db/migrations/` (migrations run in filename order).
- **Payment/webhook rules:** `apps/backend/src/services/paymentService.js` + integration tests in `stage4_7.integration.test.js`.
- **Order generation / jobs:** `apps/backend/src/services/subscriptionService.js`, `apps/backend/src/workers/orderWorker.js`.
- **Delivery state machine:** `apps/backend/src/services/deliveryService.js` and `apps/delivery-app/src/utils/delivery.js`.
- **Customer app screens/services:** `apps/customer-app/src/screens/`, `apps/customer-app/src/services/`, units in `src/__tests__/`.
- **Admin pages:** `apps/admin-dashboard/app/*/page.jsx`, API helpers in `apps/admin-dashboard/lib/`.
