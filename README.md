# SaviMane — Healthy Food Subscription & Delivery Platform

SaviMane is a healthy tiffin / meal subscription and delivery platform built step by step across **8 stages**. This repository is a **monorepo**: one project folder that holds several apps and shared code packages together.

> **Current stage: Stage 2 — Real Firebase Authentication (Phone OTP + Google sign-in) — complete and verified**
> Stage 1's customer UI (menus, plans, dietary-safety filtering, local sample data) is complete and still works as a guest. **Both login methods are real Firebase SDK calls — never faked.** Phone OTP can be tested for free right now with the local Firebase Auth Emulator; real SMS and real Google accounts need your own Firebase project config. Backend database sync (Stage 3), verified Razorpay payments (Stage 4), and live delivery tracking (Stage 7) are **not faked** here.
> Built with React Native + Expo SDK 58, React Navigation, Zustand, TanStack Query, NativeWind v4, Firebase JS SDK (web) + `@react-native-firebase` (native) — **JavaScript only** (`.js` / `.jsx`, no TypeScript).

---

## 1. Repository layout (what each folder is for)

```text
SaviMane/
├── apps/
│   ├── customer-app/        # Customer mobile app (Expo SDK 58 + React Navigation)
│   ├── delivery-app/        # Planned: Delivery partner app (later stage)
│   ├── admin-dashboard/     # Planned: Admin web dashboard (later stage)
│   └── backend/             # Planned: Node.js + Express API (Stage 3)
├── packages/
│   ├── constants/           # Shared enum-like constants (VEG, NON_VEG, cuisines, meals, roles)
│   ├── shared-utils/        # Currency/date/meal-window formatters
│   └── validation/          # Shared validators (diet, cuisine, name, email, E.164 phone, OTP)
├── scripts/
│   ├── firebase-setup.js     # Beginner wizard: writes apps/customer-app/.env
│   └── verify-firebase-auth.js # REST-level proof against the local Firebase Auth Emulator
├── firebase.json            # Firebase Auth Emulator config (127.0.0.1:9099)
├── package.json             # Root npm workspace config + convenience scripts
├── .gitignore               # Ignores .env, .env.backup, google-services.json, GoogleService-Info.plist, .firebase/
├── preview/                 # UI test screenshots + JSON results
└── README.md
```

### Why a monorepo + shared packages?
All three apps (customer, delivery, admin) and the backend need the exact same meanings for `VEG`, `NON_VEG`, `NORTH_INDIAN`, `SOUTH_INDIAN`, currency formatting, and input validation. Keeping them in `packages/*` prevents each app from inventing slightly different rules.

`package.json` at the root declares:

```json
"workspaces": ["apps/*", "packages/*"]
```

So running `npm install` once at the root installs dependencies for every workspace and links `@savimane/constants`, `@savimane/shared-utils`, and `@savimane/validation` automatically.

---

## 2. Node version recommendation (important)

- **Recommended:** **Node 22 LTS** (`22.13.0` or newer in the 22.x line).
- On this machine Node **25.9.0** was used and everything passes, but Expo SDK 58 / React Native 0.88 target LTS Node ranges and print harmless `EBADENGINE` warnings on odd-numbered Node 25.
- To switch cleanly with `nvm`:
  ```bash
  nvm install 22
  nvm use 22
  node -v
  ```
  Or with Homebrew on macOS: `brew install node@22`.

---

## 3. Quick start (from the repository root)

```bash
# 1. Install all workspace dependencies
npm install

# 2. Start the customer app on web (http://localhost:8081)
npm run customer:web

# Or start the Expo dev server and choose a target interactively:
npm run customer:start
#   press w -> web browser
#   press a -> Android dev build / emulator (needs Android Studio)
#   press i -> iOS dev build / simulator (needs macOS + full Xcode)

# 3. Run fast unit tests (no server required)
npm run customer:test

# 4. Run Expo's health check
npm run customer:doctor

# 5. Optional: run browser UI smoke tests + screenshots
#    (Keep the Expo web server running in another terminal first;
#     requires Google Chrome at /Applications/Google Chrome.app/... on macOS)
npm run customer:test:ui
```

Full beginner documentation for the customer app (screen list, auth setup, folder tree, file-by-file guide, testing, debugging) lives in **[`apps/customer-app/README.md`](apps/customer-app/README.md)**.

---

## 4. Stage 2: test REAL Phone OTP + Google login locally for FREE (2 terminals)

You do **not** need a Firebase cloud project or a paid SMS account to see real login working. Google's **Firebase Auth Emulator** runs the real Firebase Authentication verification logic on your computer, generates real 6-digit OTP codes, issues real Firebase ID tokens (JWTs), and provides a real Google OAuth test popup widget.

### Terminal 1 — start the Firebase Auth Emulator
```bash
cd /Users/aditya.66/SaviMane
npm run firebase:emulator
```
This runs `firebase emulators:start --only auth --project demo-savimane` on `http://127.0.0.1:9099` (configured in `firebase.json`). Leave it running.

### Terminal 2 — point the app at the emulator, then start Expo web
```bash
cd /Users/aditya.66/SaviMane
npm run firebase:setup -- --emulator --yes
# (or run `npm run firebase:setup` interactively and choose option 1)

cd apps/customer-app
npx expo start --web --clear
```
`npm run firebase:setup` writes `apps/customer-app/.env` with `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099` (backing up any previous `.env` to `.env.backup`). **Restart Expo with `--clear` whenever you change `.env`**, because `EXPO_PUBLIC_*` values are baked into the bundle.

### What you can now try in the browser at `http://localhost:8081`
1. Splash → auto-routes to **Login** (no fake session). The blue **EMULATOR** banner tells you exactly where auth is running.
2. **Phone OTP:** enter `9876543210` (default `+91`) → **Send OTP** → tap **Fetch code from Firebase Emulator** (that code really came from Firebase's local API) → enter a wrong code first to see `auth/invalid-verification-code`, then **Auto-fill** the real code → **Verify & Sign In** → you land on Home (or the tab you came from, e.g. Plans if you tapped "Log in" from Plan Detail).
3. **Profile:** shows `SIGNED IN`, `Signed in with Phone OTP`, the verified phone, and your real Firebase UID. The name field updates your **real Firebase Auth display name**; the OTP-verified phone field is read-only.
4. **Reload the page:** Firebase keeps you signed in (real JWT in `localStorage`) until you **Log out**. Logout restores `Guest User` so the previous person's details never leak.
5. **Google sign-in:** tap **Continue with Google** → the Firebase Emulator's Google OAuth widget opens in a browser popup → enter any email + display name → sign in. You get a real Firebase Google session with `sign_in_provider: "google.com"`. Closing the popup instead shows the honest `auth/popup-closed-by-user` error.

> **Why the emulator helper is safe:** it only exists when `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` is set; in live mode the button does not render at all. It reads the code from Firebase's own emulator API — it does **not** bypass verification (`confirmationResult.confirm(code)` still runs on Firebase).

Optional REST-level proof (8 checks against the emulator, no browser needed):
```bash
npm run firebase:verify-auth
```

---

## 5. Stage 2: connect your OWN Firebase project (real SMS + real Google accounts)

Follow these click-by-click steps when you are ready for real logins:

1. Create a **free** project at [console.firebase.google.com](https://console.firebase.google.com/) (Spark plan).
2. **Add a Web app** (`</>` icon) in Project Settings → **Your apps**. Copy these 5 values into `apps/customer-app/.env`:
   ```dotenv
   EXPO_PUBLIC_FIREBASE_API_KEY=AIza...
   EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
   EXPO_PUBLIC_FIREBASE_APP_ID=1:123456789:web:abcdef
   EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456789
   ```
   Remove/comment `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` so the app switches from `emulator` mode to `live` mode.
3. **Authentication → Sign-in method:** enable **Phone** and **Google** (Google asks for a support email).
4. **Authentication → Settings → Authorized domains:** add `localhost` (and any domain you deploy to). Otherwise Google login fails with `auth/unauthorized-domain`.
5. **Google Web OAuth Client ID (needed for Android native):** in [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials), create/copy the **OAuth 2.0 Client ID of type "Web application"** (`client_type: 3` in `google-services.json`) and add it as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in `.env`. Android requires a Firebase-compatible Google ID token; iOS reads `GIDClientID` from `GoogleService-Info.plist` instead. `npm run firebase:setup` auto-fills `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` from `google-services.json` when that file is present.
6. **Android native:** Firebase Console → Project Settings → **Add Android app** (package `com.savimane.customer`, see `apps/customer-app/app.json`) → download `google-services.json` and place it directly inside `apps/customer-app/`.
   Add your **SHA-1 and SHA-256** fingerprints in the Android app settings (Phone Auth and Google Sign-In require them). For the debug keystore:
   ```bash
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
   ```
7. **iOS native (macOS):** Firebase Console → **Add iOS app** (bundle ID from `apps/customer-app/app.json`) → download `GoogleService-Info.plist` and place it directly inside `apps/customer-app/`. Requires **full Xcode**, **CocoaPods**, and `ios.useFrameworks: "dynamic"` (already set in `app.json` because Firebase Apple SDK 13+ is distributed via Swift Package Manager only).
8. **Restart Expo** (`npx expo start --web --clear`, or your native dev build) after editing `.env` or adding native config files.

`apps/customer-app/.env.example` lists every variable with comments; `.env`, `.env.backup`, `google-services.json`, and `GoogleService-Info.plist` are **git-ignored** so your keys never get committed.

---

## 6. Native builds: why standard Expo Go does NOT work for Stage 2

`@react-native-firebase/auth` and `@react-native-google-signin/google-signin` are **native modules** that are not bundled inside the stock Expo Go app. Our native auth service checks for those native modules at runtime and fails with a clear message (`auth/native-module-missing` / `auth/native-google-module-missing`) instead of crashing at startup.

To run real Phone OTP / Google Sign-In on Android or iOS, build a development client (`expo-dev-client` is already installed):

```bash
cd /Users/aditya.66/SaviMane/apps/customer-app

npx expo run:android   # prebuilds Android ONLY (needs google-services.json, ANDROID_HOME set)
npx expo run:ios       # prebuilds iOS ONLY (needs GoogleService-Info.plist, full Xcode + CocoaPods)
```

`app.config.js` only enables `@react-native-firebase/app`, `@react-native-firebase/auth`, `@react-native-google-signin/google-signin` and the `googleServicesFile` paths **after** the corresponding real native file exists in `apps/customer-app/`.

> **Important prebuild rule:** Do **not** run bare `npx expo prebuild`. Bare prebuild processes **BOTH** platforms and RNFB's config plugins throw if either `google-services.json` or `GoogleService-Info.plist` is missing. `npx expo run:android` / `npx expo run:ios` prebuild only their own platform; if you need prebuild alone, always pass `--platform android` or `--platform ios`.

**Emulator mode on native devices:**
- **Android emulator:** `127.0.0.1` inside the emulator means the emulator itself, not your computer. `resolveEmulatorUrlForPlatform` automatically rewrites `http://127.0.0.1:9099` / `http://localhost:9099` → `http://10.0.2.2:9099` on Android.
- **Physical Android phone:** set `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://<your-computer-LAN-IP>:9099` (same Wi-Fi, firewall allows 9099).
- **iOS Simulator:** shares your Mac's loopback, so `http://127.0.0.1:9099` works directly.

---

## 7. Verification & test commands cheat sheet

| Command | What it verifies | Result on this machine |
| --- | --- | --- |
| `npm run customer:test` | 25 unit tests (7 Stage 1 + 18 Stage 2 auth helpers, pure Node, offline) | 25/25 pass |
| `npm run customer:doctor` | Expo SDK/package health (`expo-doctor`) + `npx expo install --check` | 20/20 pass |
| `npm run customer:test:ui` | Stage 1 guest UI regression (57 browser assertions, all 4 diet/cuisine combos, dietary safety, honest checkout/support) | 57/57 pass |
| `npm run customer:test:ui:auth:unconfigured` | 13 browser assertions: `NOT SET UP`, disabled auth buttons, no fake login, honest guest browsing (requires `.env` removed) | 13/13 pass |
| `npm run customer:test:ui:auth:emulator` | 33 browser assertions: real emulator OTP, wrong-code rejection, `returnTo`, real JWTs, `accounts:lookup` display name, reload persistence, logout privacy, Google popup cancel + success | 33/33 pass |
| `npm run firebase:verify-auth` | 8 real Firebase Auth Emulator REST checks (OTP generation, `INVALID_CODE`, real UID/JWT, cleanup) | 8/8 pass |

The two auth UI test commands need the Expo web server running on port 8081 **matching the `.env` mode** (restart with `--clear` after changing `.env`). Screenshots and JSON results are saved in `preview/`.

---

## 8. Root `package.json` scripts cheat sheet

| Command | What it does |
| --- | --- |
| `npm run customer:start` | Starts Expo dev server (`expo start` inside `apps/customer-app`) |
| `npm run customer:web` | Starts Expo dev server and opens the web build |
| `npm run customer:android` | Starts Expo and targets Android |
| `npm run customer:ios` | Starts Expo and targets iOS simulator |
| `npm run customer:test` | Runs `node --test src/__tests__/*.test.js` unit tests (fast, offline) |
| `npm run customer:test:ui` | Runs Stage 1 guest browser UI smoke test + screenshots |
| `npm run customer:test:ui:auth` | Runs Stage 2 auth browser UI test (default `--mode=emulator`) |
| `npm run customer:test:ui:auth:unconfigured` | Runs Stage 2 unconfigured/no-fake-login browser test |
| `npm run customer:test:ui:auth:emulator` | Runs Stage 2 full real emulator Phone OTP + Google browser test |
| `npm run customer:doctor` | Runs `expo-doctor` to verify package/SDK compatibility |
| `npm run firebase:setup` | Beginner wizard that writes `apps/customer-app/.env` (interactive, `--emulator`, `--unconfigured`) |
| `npm run firebase:emulator` | Starts the local Firebase Auth Emulator on `127.0.0.1:9099` |
| `npm run firebase:verify-auth` | Verifies real OTP + JWT flow directly against the emulator REST API |

---

## 9. Honesty map: local sample data vs future stages

| Feature | Current behaviour (Stage 1 + Stage 2) | Where it becomes real |
| --- | --- | --- |
| Veg / Non-Veg & North / South Indian preferences | Real local state, persisted on device via AsyncStorage; never shows incompatible dishes anywhere (including favorites and deep links) | Stays local + syncs to profile in Stage 3 |
| Menus & plans | 84 sample dishes + 12 sample plans filtered by diet & cuisine | Fetched from Express + database in Stage 3 |
| Subscription status / delivery status / addresses | Clearly labelled **sample** status cards + switchable sample addresses | Real subscription & order records in Stages 3–4 |
| Checkout / subscribing to a plan | Explains no payment is collected; offers real login to guests, still never fakes a payment | Verified Razorpay order + signature verification in Stage 4 |
| **Phone OTP login** | **Real Firebase Authentication** (live SMS in live mode; real Firebase-generated codes in local emulator mode) | Complete in Stage 2 (native dev build required for native SMS/Google) |
| **Google sign-in** | **Real Firebase Google OAuth** (live Google accounts in live mode; emulator Google widget in emulator mode) | Complete in Stage 2 |
| **Session persistence / logout** | **Real Firebase ID token** persisted by Firebase; logout wipes identity, keeps local favorites/preferences | Complete in Stage 2 |
| **Profile name** | **Real Firebase Auth `displayName` update** when signed in | Addresses, favorites & preferences sync to backend in Stage 3 |
| Support tickets | Saved **only on this device** (`SAVED_ON_DEVICE`, clearly labelled "not sent") | Persisted to backend in Stage 3 |
| Live delivery tracking | Visual stage tracker with sample status states | Socket.IO real-time tracking in Stage 7 |
