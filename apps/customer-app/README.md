# SaviMane Customer App (Stages 1–8)

The customer-facing mobile/web app for **SaviMane**, a healthy food subscription and delivery platform.

Built with:
- **Expo SDK 58** + **React Native 0.88** + **React 19.3** (web, Android, iOS)
- **JavaScript only** — `.js` and `.jsx` files. No `.ts` / `.tsx`, no `tsc` (NativeWind TypeScript generation is disabled in `metro.config.js`).
- **React Navigation 7** — native stack + bottom tabs + deep-link URL mapping (not Expo Router)
- **Zustand 5** (with `persist` + **AsyncStorage**) — saved client state on the device
- **TanStack Query 5** — async data fetching, caching, loading and error states
- **NativeWind 4** (Tailwind CSS for React Native) + shared colours in `src/theme/colors.js`
- **Firebase Authentication** — `firebase` JS SDK on web; `@react-native-firebase/app` + `@react-native-firebase/auth` + `@react-native-google-signin/google-signin` on native
- **Socket.IO client** — realtime order/tracking updates when the backend is enabled

---

## 0. Live backend mode vs honest guest/sample mode (Stages 3–8)

`EXPO_PUBLIC_API_BASE_URL` turns on **live mode** (`src/config/apiConfig.js` → `isBackendEnabled()`):

```dotenv
# apps/customer-app/.env (or inline env when starting Expo)
EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099   # local emulator only
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:4000/api
EXPO_PUBLIC_SOCKET_URL=http://127.0.0.1:4000                   # optional; defaults to API origin
```

When `EXPO_PUBLIC_API_BASE_URL` is set, the app calls the real Express/PostgreSQL backend (user must be signed in for account/subscription/order/payment/notification routes):
- catalog (`/api/menu/daily`, `/api/food/:id`, `/api/plans`), profile bootstrap/sync, addresses CRUD, favorites, support tickets, reviews
- subscriptions (`PENDING` creation, list, cancel, renew), Razorpay checkout order + verification, orders + live tracking, payments history, notifications + mark-read, Socket.IO order rooms
- **Checkout is honest:** the server creates a `PENDING` subscription then calls `POST /api/payments/create-order`. Without Razorpay keys the backend returns `503 PAYMENT_NOT_CONFIGURED`; the UI reports “not configured … nothing was charged” and the subscription stays `PENDING`. On native builds Razorpay Web Checkout is unavailable and reports that honestly. No payment is ever faked.

When `EXPO_PUBLIC_API_BASE_URL` is **not** set:
- the app keeps the complete Stage 1 guest/sample catalog and local sample status cards, the Stage 2 Firebase auth flows, local-only favorites/addresses/support note (`SAVED_ON_DEVICE`), and honest messages that live orders/payments require the backend. Existing guest UI tests still pass.

### Screens added in Stages 3–8

| Screen | Route / Deep link | What it does |
| --- | --- | --- |
| **Subscriptions** | `/subscriptions` | Server subscriptions with status badges (`PENDING`, `ACTIVE`, …), plan/date/price/meals, pull-to-refresh, honest empty/auth/backend-off states |
| **Orders** | `/orders` | Server order list with status badges, items/address/date/amount, navigates to order detail |
| **Order Detail** | `/orders/:orderId` | Status + 5-step progress, item/total snapshot, immutable delivery-address snapshot, tracking timeline, joins Socket.IO `order:<id>` room and refetches on `order:status` / `tracking:update`, pull-to-refresh, delivered-order rating form (taste, food quality, packaging, delivery experience + comment) |
| **Payments** | `/payments` | Server payment history: status badges, amount, method, Razorpay order/payment IDs, timestamps |
| **Notifications** | `/notifications` | Unread count, per-item tap mark-read, mark-all-read, loading/error/empty states |
| **Addresses** | `/addresses` | Address CRUD + default/selected address, synced to backend when signed in (falls back to local sample addresses when backend disabled) |

Existing screens also gained live behavior: Home uses real daily menu/active plan/live tracker/rooms; Profile shows synced account data/favorites; Support submits server tickets; Plan Detail starts real subscription + checkout flow; Food Detail loads server reviews/favorites.

### Services & hooks added for live mode

```text
src/config/apiConfig.js          # API_BASE_URL, isBackendEnabled(), resolveRealtimeBaseUrl()
src/services/apiClient.js        # authenticated fetch with fresh Firebase ID token + ApiError codes
src/services/accountService.js   # /api/me bootstrap/profile/addresses/favorites/support/fcm
src/services/subscriptionService.js, checkoutService.js, paymentService.js, razorpayCheckout.js
src/services/orderService.js, reviewService.js, notificationService.js, socketService.js
src/hooks/useAccountQueries.js, useAccountSync.js, useSubscriptionQueries.js, useSocket.js, useFcmToken.js
src/utils/addressValidation.js, orderStatus.js
```

`useFcmToken()` honestly reports push delivery `unavailable` in this build (no native Firebase Messaging token is invented); in-app notifications still persist and sync via PostgreSQL.

Run the live-backend browser E2E test (needs Postgres + Auth Emulator + backend on 4000 **without** Razorpay keys + Expo web on 8081 started with `EXPO_PUBLIC_API_BASE_URL`; see root README):

```bash
npm run test:ui:stage3   # 18 checks pass
```

---

## 1. What Stage 2 adds (and what is still honestly not faked)

**Both login methods are real:**
1. **Phone number + 6-digit OTP** — `RecaptchaVerifier` + `signInWithPhoneNumber` + `confirmationResult.confirm(code)` on web; `signInWithPhoneNumber` on native. Wrong codes really fail with `auth/invalid-verification-code`.
2. **Google sign-in** — `GoogleAuthProvider` + `signInWithPopup` on web; native Google Sign-In v17 `idToken` → `GoogleAuthProvider.credential(idToken, accessToken)` → `signInWithCredential` on native.

A real Firebase `onAuthStateChanged` listener drives `useAuthStore`, persists the real Firebase ID token (JWT) across reloads/restarts, and syncs identity into `useUserStore`. When signed in, **Edit Profile really updates Firebase Auth `displayName`** (verifiable via `accounts:lookup`). **Logout** calls Firebase `signOut` and restores `Guest User` so no previous user's name/phone/email leaks.

**Guest browsing is preserved honestly:** unauthenticated users see Splash → Login, can tap "Continue browsing as guest" (or "Explore menus as guest" on Splash) to explore all Stage 1 menus/plans. Editing a guest profile is explicitly labelled "saved on this device" — it never upgrades a guest into a fake logged-in account.

### Screens implemented

| Screen | Route / Deep link | What you can do |
| --- | --- | --- |
| **Splash** | `/` | Branding; after ~1.4s auto-routes to `Main` if Firebase has a saved session, otherwise to `Login`; also has explicit "Log in / Sign up" and "Explore menus as guest" buttons |
| **Login** | `/login` | Honest `AuthModeBanner` (`EMULATOR` / `LIVE` / `NOT SET UP`), phone + country code input with E.164 normalization, **Send OTP**, **Continue with Google**, guest entry, clear mapped Firebase error codes |
| **OTP Verification** | `/verify-otp` | 6-digit OTP input, resend cooldown, change number, real `auth/invalid-verification-code` errors, and an **emulator-only** "Fetch code from Firebase Emulator" helper; deep-linking here without a pending OTP shows an honest "No active OTP session" guard |
| **Home** | `Main` → `HomeTab` → `/home` | Top **VEG / NON-VEG** + **North Indian / South Indian** selector, greeting & today's date, subscription status (sample), delivery status + tracker (sample), today's Breakfast/Lunch/Dinner, saved address switcher, support shortcut, **Log in** button for guests / **Account** button when signed in |
| **Daily Menu** | `Main` → `MenuTab` → `/menu` | Preference selector at top, **Today / Tomorrow / Upcoming** day tabs, Breakfast/Lunch/Dinner meal filters, dish photos, ratings, veg/non-veg badges, tap to open detail |
| **Subscription / Plans** | `Main` → `PlansTab` → `/plans` | Preference selector, monthly plans for the active diet + cuisine with monthly price, per-meal price, meals included, nutrition & delivery details |
| **Food Detail** | `/food/:foodId` | Full photo, description, ingredients, nutrition, ratings, cuisine/meal tags, favourite toggle, deep-link mismatch guard |
| **Plan Detail** (modal) | `/plan/:planId` | Meal breakdown, diet/cuisine badges, nutrition summary, delivery windows, honest Stage 4 checkout note + real login button for guests |
| **Profile** | `Main` → `ProfileTab` → `/profile` | `GUEST` vs `SIGNED IN` status pill, `Signed in with Phone OTP` / `Signed in with Google` provider badge, real Firebase UID & session card, logout with confirmation, guest login prompt, favourites (always filtered by active preference), saved addresses, notification toggle, Edit Profile & Support links |
| **Edit Profile** | `/edit-profile` | Name (updates real Firebase `displayName` when signed in), email (read-only for Google accounts), phone (read-only + `OTP VERIFIED` badge for phone accounts), validation, honest local-only guest save |
| **Support** | `/support` | FAQ accordion, helpline, contact form; saves a server ticket when live backend is enabled, otherwise honestly saves **on this device only** (`SAVED_ON_DEVICE`) |
| **Subscriptions / Orders / Order Detail / Payments / Notifications / Addresses** | `/subscriptions`, `/orders`, `/orders/:orderId`, `/payments`, `/notifications`, `/addresses` | Live backend screens described in section 0 above |

### The dietary-safety rule (never broken)

There are **4 valid combinations**:
1. `VEG` + `NORTH_INDIAN`
2. `VEG` + `SOUTH_INDIAN`
3. `NON_VEG` + `NORTH_INDIAN`
4. `NON_VEG` + `SOUTH_INDIAN`

Rules enforced everywhere:
- The preference selector sits at the **top** of Home, Menu, and Plans.
- Food items only render when `item.diet === foodPreference` **and** `item.cuisine === cuisine` **and** `item.isActive` (`src/utils/menuFilters.js`).
- Plans are filtered the same way (`src/services/planService.js`).
- Favorites on Profile are filtered by the active preference too, with an explicit "hidden for dietary safety" notice when incompatible.
- When you change diet or cuisine, TanStack Query's cache key changes (`['daily-menu', offset, foodPreference, cuisine]`) and `keepPreviousData` is deliberately **not** used — stale incompatible dishes never flash on screen.
- Deep links (e.g. `/food/<chicken-dish-id>` while in VEG mode, or `/plan/<veg-plan-id>` while in NON-VEG) hit a **mismatch gate**: details are hidden until you explicitly tap the switch button.

### Real vs configured vs credential-dependent (no fake backends)

| What is real right now | What needs YOUR config/credentials to go live | Honest fallback when absent |
| --- | --- | --- |
| Firebase Auth SDK integration, E.164 phone validation, OTP verification flow, JWT session persistence, logout, Firebase `displayName` update, error mapping, guest privacy | Live SMS/Google accounts + native builds (Firebase project keys, `google-services.json` / `GoogleService-Info.plist`, SHA fingerprints) | Emulator mode works locally; `NOT SET UP` with disabled sign-in if no config |
| All 4 diet/cuisine combinations, menus/plans (sample + live backend catalog), dietary-safety gates, favorites & addresses (local or synced), support tickets (local or server) | `EXPO_PUBLIC_API_BASE_URL` + running backend/Postgres/Firebase emulator or live project | Guest/sample local mode preserved |
| Live subscriptions, Razorpay checkout, orders/tracking, payments, notifications, Socket.IO rooms, order ratings, food reviews | Backend Razorpay keys + webhook secret for real payments; live Firebase for production auth | Subscription stays `PENDING`, checkout shows honest 503 “nothing was charged”; native shows web-only checkout message; push UI reports unavailable |
| Server-created orders, delivery tracking timeline, in-app notifications | Admin/delivery flow + live backend (or DB fixtures in E2E test) | Sample tracker in guest/sample mode |

---

## 2. Stage 2 setup: test REAL login locally for FREE (2 terminals)

Start the **Firebase Auth Emulator** in Terminal 1:
```bash
cd /Users/aditya.66/SaviMane
npm run firebase:emulator
```

Point `.env` at it and start Expo web in Terminal 2:
```bash
cd /Users/aditya.66/SaviMane
npm run firebase:setup -- --emulator --yes
# or interactive: npm run firebase:setup  -> choose "1) Local Firebase Emulator"

cd apps/customer-app
npx expo start --web --clear
```

`scripts/firebase-setup.js` writes `apps/customer-app/.env` with:
```dotenv
EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
```
It backs up an existing `.env` to `.env.backup` first. **Always restart Expo with `--clear` after changing `.env`** — `EXPO_PUBLIC_*` values are inlined at bundle time.

To verify without a browser: `npm run firebase:verify-auth` (8 real REST checks against the emulator).

### What to try in `http://localhost:8081`
- **Phone OTP:** `9876543210` → Send OTP → "Fetch code from Firebase Emulator" → try a wrong code first (`auth/invalid-verification-code`), then Auto-fill the real code → Verify & Sign In.
- **Profile:** `SIGNED IN`, provider badge, verified phone, real Firebase UID, Firebase-backed name edit, Log out (with cancel/confirm).
- **Reload:** Firebase restores the session automatically.
- **Google:** "Continue with Google" opens the emulator's Google OAuth test widget in a popup; enter an email + display name and sign in. Closing the popup shows `auth/popup-closed-by-user`.

### How the emulator helper stays honest
`src/services/auth/emulatorOtpHelper.js` only works when `authConfig.mode === 'emulator'`; it reads the code Firebase itself generated for your phone number from `/emulator/v1/projects/<projectId>/verificationCodes`. It is **never shown in live mode** and does not bypass `confirmationResult.confirm(code)`.

---

## 3. Stage 2 setup: live Firebase (real SMS + real Google accounts)

1. Create a free project at [console.firebase.google.com](https://console.firebase.google.com/).
2. **Project Settings → Your apps → Add Web app (`</>`)** and copy config into `apps/customer-app/.env`:
   ```dotenv
   EXPO_PUBLIC_FIREBASE_API_KEY=...
   EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
   EXPO_PUBLIC_FIREBASE_APP_ID=...
   EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=...   # OAuth Web client (client_type 3), needed for Android
   ```
   Remove/comment `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL` so `resolveAuthConfig` chooses `mode: 'live'`. See `.env.example` for the full list.
3. **Authentication → Sign-in method:** enable **Phone** and **Google**.
4. **Authentication → Settings → Authorized domains:** add `localhost` (plus your deployed domain).
5. **Google Web OAuth Client ID:** Google Cloud Console → Credentials → OAuth 2.0 Client IDs → type **Web application** (`client_type: 3`). `npm run firebase:setup` reads it automatically from `google-services.json` if present.
6. **Android:** Firebase → Add Android app (package `com.savimane.customer`, see `app.json`) → download `google-services.json` → put it in `apps/customer-app/`. Register **SHA-1 and SHA-256** in Firebase Android app settings:
   ```bash
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
   ```
7. **iOS:** Firebase → Add iOS app (bundle ID from `app.json`) → download `GoogleService-Info.plist` → put it in `apps/customer-app/`. Requires full Xcode, CocoaPods, and `ios.useFrameworks: "dynamic"` (already in `app.json` for Firebase Apple SDK 13+ SPM).
8. Restart Expo / rebuild the native dev app.

`.env`, `.env.backup`, `google-services.json`, and `GoogleService-Info.plist` are git-ignored — never commit real credentials.

### Why Expo Go cannot run native Stage 2 auth — exact commands

Standard Expo Go does not contain the `@react-native-firebase` or `RNGoogleSignin` native modules. The app checks for them at runtime and shows a clear error (`auth/native-module-missing` / `auth/native-google-module-missing`) instead of crashing. Build a development client with `expo-dev-client` (already installed):

```bash
cd /Users/aditya.66/SaviMane/apps/customer-app
npx expo run:android   # Android-only prebuild (needs google-services.json, ANDROID_HOME)
npx expo run:ios       # iOS-only prebuild (needs GoogleService-Info.plist, full Xcode + CocoaPods)
```

`app.config.js` dynamically adds `@react-native-firebase/app`, `@react-native-firebase/auth`, `@react-native-google-signin/google-signin` and `googleServicesFile` only when those real files exist.

> **Do NOT run bare `npx expo prebuild`:** it processes BOTH platforms and RNFB's plugins fail if either `google-services.json` or `GoogleService-Info.plist` is missing. Use `npx expo run:<platform>` (prebuilds only that platform) or `npx expo prebuild --platform android` / `--platform ios`.

**Android emulator loopback:** `resolveEmulatorUrlForPlatform` rewrites `http://127.0.0.1:9099` and `http://localhost:9099` to `http://10.0.2.2:9099` automatically on Android (Android's alias for the host machine). For a **physical Android phone** on the same Wi-Fi, set `EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://<computer-LAN-IP>:9099`. iOS Simulator uses Mac loopback directly.

---

## 4. Folder structure

```text
apps/customer-app/
├── App.js                      # Providers + starts the single Firebase onAuthStateChanged listener
├── index.js                    # Expo entry point (registerRootComponent)
├── app.json                    # Base Expo config + expo-build-properties (minSdk 24, ios dynamic frameworks)
├── app.config.js               # Dynamic config: passes EXPO_PUBLIC_* to extra.firebase + conditional native plugins
├── .env.example                # Template for .env (live keys + emulator URL + Google client IDs)
├── babel.config.js, metro.config.js, tailwind.config.js, global.css
├── package.json                # Dependencies and scripts (test, test:ui, test:ui:auth*)
├── AGENTS.md                   # Project rules for AI assistants (JS only, React Navigation, etc.)
├── assets/                     # Icons + bundled food photography
├── scripts/
│   ├── ui-smoke-test.js           # Stage 1 guest browser UI regression (57 assertions)
│   ├── stage2-auth-ui-test.js     # Stage 2 auth browser test (--mode=unconfigured / --mode=emulator)
│   └── stage3-backend-ui-test.js  # Stage 3+ live backend browser E2E (18 checks)
└── src/
    ├── __tests__/
    │   ├── stage1.test.js      # 7 Stage 1 pure unit tests
    │   └── stage2-auth.test.js # 18 Stage 2 pure unit tests
    ├── components/             # Reusable UI building blocks (.jsx)
    │   ├── auth/AuthModeBanner.jsx  # Honest EMULATOR / LIVE / NOT SET UP banner
    │   ├── PreferenceSelector.jsx   # VEG/NON-VEG + North/South buttons
    │   ├── FoodCard.jsx, DietBadge.jsx, FoodImage.jsx, Stars.jsx
    │   ├── StateViews.jsx, SectionHeader.jsx, ScreenHeader.jsx
    │   └── DeliveryTracker.jsx, PlanCard.jsx
    ├── config/
    │   ├── authConfig.js       # Reads EXPO_PUBLIC_* + Constants.expoConfig.extra.firebase -> {mode, firebaseOptions, ...}
    │   └── apiConfig.js        # EXPO_PUBLIC_API_BASE_URL/SOCKET_URL -> live backend toggle
    ├── data/                   # Pure CommonJS sample data (Metro + node --test)
    │   ├── foodItems.js, images.js, menuSchedule.js, plans.js, sampleProfile.js
    ├── hooks/
    │   ├── useMenuQueries.js, usePlanQueries.js
    │   └── useAccountQueries.js, useAccountSync.js, useSubscriptionQueries.js, useSocket.js, useFcmToken.js
    ├── navigation/
    │   ├── AppNavigator.js     # Root native stack: Splash, Login, OtpVerification, Main, FoodDetail, PlanDetail,
    │   │                       # EditProfile, Subscriptions, Orders, OrderDetail, Payments, Notifications, Addresses, Support
    │   ├── MainTabNavigator.js # Bottom tabs: HomeTab, MenuTab, PlansTab, ProfileTab
    │   ├── linking.js          # Deep-link path -> screen mapping (web origin + savimane://)
    │   └── (authNavigation.js is in src/utils/)
    ├── screens/                # 17 full screens (.js)
    │   ├── SplashScreen.js, LoginScreen.js, OtpVerificationScreen.js
    │   ├── HomeScreen.js, MenuScreen.js, PlansScreen.js
    │   ├── FoodDetailScreen.js, PlanDetailScreen.js
    │   ├── ProfileScreen.js, EditProfileScreen.js, SupportScreen.js
    │   └── AddressesScreen.js, SubscriptionsScreen.js, OrdersScreen.js, OrderDetailScreen.js,
    │       PaymentsScreen.js, NotificationsScreen.js
    ├── services/
    │   ├── menuService.js, planService.js      # catalog services (backend when enabled, sample otherwise)
    │   ├── apiClient.js, accountService.js, accountSync.js, subscriptionService.js, checkoutService.js
    │   ├── paymentService.js, razorpayCheckout.js, orderService.js, reviewService.js
    │   ├── notificationService.js, socketService.js
    │   └── auth/
    │       ├── authService.web.js              # Firebase Web SDK (Phone OTP + Google popup)
    │       ├── authService.native.js           # RNFB v27 modular SDK + Google Sign-In v17 native
    │       └── emulatorOtpHelper.js            # Emulator-only real OTP code lookup
    ├── store/
    │   ├── queryClient.js
    │   ├── usePreferenceStore.js  # '@savimane/food-preferences'
    │   ├── useAuthStore.js        # Real Firebase auth state, pendingOtp, requestPhoneOtp, confirmOtp, signInWithGoogle, signOut
    │   └── useUserStore.js        # v2: guestProfile by default, applyAuthenticatedUser / clearAuthenticatedUser
    ├── theme/colors.js
    └── utils/
        ├── menuFilters.js
        ├── addressValidation.js, orderStatus.js
        ├── authHelpers.js         # Pure CJS: resolveAuthConfig, buildE164FromLocalInput, mapFirebaseAuthError, JWT/code helpers
        └── authNavigation.js      # resetToPostLogin (honors returnTo tab)
```

---

## 5. Important Stage 2 files explained (what & why)

| File | What it does | Why it matters |
| --- | --- | --- |
| `src/config/authConfig.js` + `src/utils/authHelpers.js` | Parses `EXPO_PUBLIC_*` into `mode: 'live' \| 'emulator' \| 'unconfigured'`, normalizes phone to E.164, maps Firebase error codes to friendly messages, resolves Android emulator loopback | Pure CommonJS helpers unit-tested in Node; single source of truth for config and errors |
| `src/services/auth/authService.web.js` | `firebase/auth` browser SDK: invisible `RecaptchaVerifier` + `signInWithPhoneNumber`, `GoogleAuthProvider` + `signInWithPopup`, `browserLocalPersistence`, `connectAuthEmulator` in emulator mode | Real web login; never fakes a session |
| `src/services/auth/authService.native.js` | `@react-native-firebase/auth` v27 modular API + `@react-native-google-signin/google-signin` v17 `idToken` → `GoogleAuthProvider.credential(idToken, accessToken)` → `signInWithCredential`; lazy-loaded after TurboModule guards | Real native login; clear `auth/native-module-missing` error in Expo Go instead of a crash |
| `src/store/useAuthStore.js` | Singleton `onAuthStateChanged` listener (`startAuthListener`), `pendingOtp` kept in memory only (never serialized), `confirmOtp`, `signInWithGoogle`, `signOut`, `updateUserDisplayNameLocal` | Firebase is the authority for who is signed in; local state mirrors it |
| `src/store/useUserStore.js` (v2) | `guestProfile` by default (migrates Stage 1's sample "Aarav Sharma" away), `applyAuthenticatedUser` / `clearAuthenticatedUser` while keeping device-local favorites/addresses/preferences | Honest guest state and no personal-data leak after logout |
| `src/components/auth/AuthModeBanner.jsx` | Shows `EMULATOR` / `LIVE` / `NOT SET UP` and disables sign-in when unconfigured | Beginner always knows whether real auth is reachable |
| `src/screens/LoginScreen.js` & `OtpVerificationScreen.js` | Real phone OTP entry, wrong-code error display, emulator helper UI, resend cooldown, Google button, guest entry | Both login ways share the same Firebase session flow |
| `src/screens/SplashScreen.js` & `src/utils/authNavigation.js` | Waits for both min splash time and Firebase's first auth callback; `resetToPostLogin` honors `returnTo` (e.g. `PlansTab` from Plan Detail) | No flash of login screen for returning signed-in users; no stranded back stack |
| `src/screens/ProfileScreen.js` & `EditProfileScreen.js` | Identity/session cards, provider badge, real UID, logout confirm, Firebase `updateProfile` for displayName, phone/email read-only locks | Real Firebase identity visible and editable where safe |
| `app.config.js` + `app.json` | Conditionally enables native Firebase/Google config plugins only when `google-services.json` / `GoogleService-Info.plist` exist; sets `minSdkVersion: 24` and `ios.useFrameworks: "dynamic"` for Firebase Apple SDK 13+ SPM | Web-first setup works without native files; native builds activate plugins automatically |
| `scripts/firebase-setup.js` | Writes `.env` for emulator or live mode, backs up `.env`, auto-detects Google Web client ID from `google-services.json` | One command for the beginner setup; never commits secrets |

---

## 6. How to run the app (exact commands)

> Run `npm install` once from the **monorepo root** (`/Users/aditya.66/SaviMane`), not inside `apps/customer-app`. npm workspaces hoist dependencies to root `node_modules` and link `@savimane/*`.

### From the monorepo root
```bash
cd /Users/aditya.66/SaviMane
npm install

# Web (fastest — no simulator needed)
npm run customer:web
# Or interactive: npm run customer:start (then w / a / i)

# Stage 2 local auth (2 terminals)
npm run firebase:emulator
npm run firebase:setup -- --emulator --yes

# Android / iOS native dev builds (Stage 2 real native auth)
cd apps/customer-app
npx expo run:android
npx expo run:ios
```

### From inside `apps/customer-app/`
```bash
npx expo start --web --clear   # web at http://localhost:8081
npx expo start -c              # interactive, clears Metro cache after .env changes
npx expo-doctor
npm test
```

> **Expo Go limitation:** Stage 2 native Phone OTP and Google Sign-In require a development build (`npx expo run:android` / `npx expo run:ios`), not Expo Go. Web auth works in any normal browser.

---

## 7. How to test and verify

### 1) Unit tests (fast, offline, no Metro/browser)
```bash
cd apps/customer-app
npm test
# or from root: npm run customer:test
```
Runs `node --test src/__tests__/*.test.js` → **25 tests pass** (7 Stage 1 + 18 Stage 2 auth helper tests). Never run bare `node --test`: Node auto-discovers `scripts/ui-smoke-test.js`, which needs a live Metro server and Chrome.

### 2) Expo health checks
```bash
npx expo install --check    # Dependencies are up to date
npm run doctor              # expo-doctor -> 20/20 checks passed (no TS files generated)
```

### 3) Automated browser UI tests (macOS + Chrome)
Keep `npx expo start --web --port 8081 --clear` running in another terminal, matching the `.env` you want to test. Each script launches its own temporary headless Chrome on a dedicated CDP port and closes it afterwards.

```bash
cd apps/customer-app

# Stage 1 guest regression (57 assertions + 17 showcase screenshots)
npm run test:ui

# Stage 2 unconfigured mode (13 assertions: no fake login, guest browsing)
# First: node ../../scripts/firebase-setup.js --unconfigured  + restart Expo --clear
npm run test:ui:auth:unconfigured

# Stage 2 emulator mode (33 assertions: OTP, wrong code, JWT, Google OAuth popup)
# First: npm run firebase:emulator; node ../../scripts/firebase-setup.js --emulator --yes; restart Expo --clear
npm run test:ui:auth:emulator

# Stage 3+ live backend E2E (18 checks)
# Requires: Postgres on 5433 + migrations/seed, Firebase Auth Emulator on 9099,
# backend on 4000 WITHOUT Razorpay keys, Expo web on 8081 started with
# EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:4000/api (e.g. inline env).
npm run test:ui:stage3

# Root shortcuts also exist: npm run customer:test:ui:auth:unconfigured / :emulator / :stage3
```

What the emulator auth test actually proves (not mocked):
- Real Firebase Auth Emulator generates a 6-digit OTP; a wrong code returns `auth/invalid-verification-code` and creates no session.
- The in-app emulator helper reads the exact code stored by Firebase; verifying it creates a real Firebase JWT (`sign_in_provider: "phone"`, matching `phone_number` and UID).
- Profile UID equals the JWT subject; `accounts:lookup` confirms `displayName` really changed on Firebase; wiping AsyncStorage + reloading still restores the name from Firebase.
- Logout removes the Firebase token and restores `Guest User` (no personal info leak).
- Google popup cancellation surfaces `auth/popup-closed-by-user`; completing the emulator Google OAuth widget creates a real `sign_in_provider: "google.com"` JWT, with read-only Google email on Edit Profile.
- Zero uncaught runtime exceptions and zero unexpected `console.error` calls.

Results & screenshots are written to `preview/` (`smoke-results.json`, `stage2-auth-*-results.json`, `stage2-*.png`).

### 4) Emulator REST verification (optional, no browser)
```bash
cd /Users/aditya.66/SaviMane
npm run firebase:verify-auth
# 8/8 checks pass: real OTP generated, INVALID_CODE on wrong code, real UID/JWT on right code, cleanup
```

---

## 8. How to debug common problems (beginner guide)

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `NOT SET UP` banner, sign-in buttons disabled | `apps/customer-app/.env` missing or blank | Run `npm run firebase:setup` (choose 1 for free emulator or 2 for your Firebase keys), then restart Expo with `-c` |
| `auth/network-request-failed` in emulator mode | Emulator not running, or Android emulator using `127.0.0.1` instead of host | Start `npm run firebase:emulator`; on Android emulator our helper auto-rewrites to `10.0.2.2:9099`; on a physical phone set your computer's LAN IP in `.env` |
| `auth/operation-not-allowed` | Phone or Google provider not enabled in Firebase Console | Firebase Console → Authentication → Sign-in method → enable both |
| `auth/unauthorized-domain` on Google login | `localhost` not authorized | Firebase Console → Authentication → Settings → Authorized domains → add `localhost` |
| `auth/invalid-api-key` / `auth/app-not-authorized` | Wrong `.env` keys or missing SHA-1/SHA-256 | Check `EXPO_PUBLIC_FIREBASE_*`; register Android SHA-1 & SHA-256 in Firebase project settings |
| `auth/native-module-missing` / `auth/native-google-module-missing` | Running native Firebase in stock Expo Go | Build a dev client with `npx expo run:android` or `npx expo run:ios` with real Firebase config files |
| Bare `npx expo prebuild` complains about `google-services.json` | Bare prebuild runs BOTH platforms and needs BOTH Firebase files | Use `npx expo run:android` / `npx expo run:ios`, or `npx expo prebuild --platform android` / `--platform ios` |
| `auth/popup-blocked` | Browser blocked Google popup | Allow popups for `localhost`, then tap Continue with Google again |
| Emulator Google widget fails to load | Popup loads `unpkg.com` and `apis.google.com`; needs internet | Check connectivity to those hosts, then retry |
| Changed `.env` but app still shows old mode | `EXPO_PUBLIC_*` baked into Metro bundle at build time | Restart Expo with `--clear` / `-c` |
| `EBADENGINE` warnings | Node 25 odd-numbered version (works, just warns) | Use Node 22 LTS (`nvm install 22 && nvm use 22`) for zero warnings |
| Styles not updating | Dynamic Tailwind classes like ``bg-${color}`` aren't detected | Use literal classes or `src/theme/colors.js` |
| `npm run test:ui*` fails immediately | Metro web server not running on port 8081 or `.env` mode mismatch | Start `npx expo start --web --port 8081 --clear` with matching `.env` |
| Deep link opens mismatch gate | Dietary safety working as designed | Tap explicit "Switch preference" button, or change the top selector |

---

## 9. Where to make changes as a beginner (practice map)

1. **Change brand colours:** `src/theme/colors.js` and `tailwind.config.js`.
2. **Add or edit a sample dish:** `src/data/foodItems.js` (keep `diet`/`cuisine`/`mealType` exact, use an existing `imageKey`, list non-veg ingredients honestly), then `npm test`.
3. **Change auth error wording:** `mapFirebaseAuthError` in `src/utils/authHelpers.js` (add a unit test in `src/__tests__/stage2-auth.test.js`).
4. **Change login UI or add a provider:** `src/screens/LoginScreen.js`, `src/services/auth/authService.web.js`, `src/services/auth/authService.native.js`.
5. **Change post-login destination:** `getPostLoginTabName` in `src/utils/authHelpers.js` and `resetToPostLogin` in `src/utils/authNavigation.js`.
6. **Extend live backend calls:** `src/config/apiConfig.js` toggles live mode; `src/services/apiClient.js` attaches the fresh Firebase ID token; add endpoints in `src/services/*` and TanStack Query hooks in `src/hooks/*`. Update the corresponding integration/E2E tests.
7. **Add a live screen:** create `src/screens/YourScreen.js`, register it in `src/navigation/AppNavigator.js`, add a deep link in `src/navigation/linking.js`, and cover it in `scripts/stage3-backend-ui-test.js` if it talks to the backend.
