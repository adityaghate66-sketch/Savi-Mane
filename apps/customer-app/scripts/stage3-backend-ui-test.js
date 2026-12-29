/**
 * Stage 3+ live backend browser end-to-end test (no extra npm packages).
 *
 * Prerequisites (all real, nothing mocked):
 *  1. PostgreSQL running on 127.0.0.1:5433 with migrations + seed applied
 *     (`npm run db:start`, `npm run backend:setup`).
 *  2. Firebase Auth Emulator running on 127.0.0.1:9099
 *     (`npm run firebase:emulator`).
 *  3. Backend running on 127.0.0.1:4000 (`npm run backend:start`). It must NOT
 *     have Razorpay keys configured for the honest 503 checkout assertion.
 *  4. Expo web app running WITH the backend enabled, e.g.:
 *       EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099 \
 *       EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:4000/api \
 *       npx expo start --web --port 8081
 *  5. Run from apps/customer-app: `npm run test:ui:stage3`
 *
 * The test signs in through the real Firebase Auth Emulator phone OTP flow,
 * then exercises the real Express + PostgreSQL backend from the browser:
 * cloud sync, address CRUD, PENDING subscription creation, honest missing
 * Razorpay 503 handling, support tickets, favorites, reviews, live orders /
 * tracking / rating, payments and notifications. Order/payment/notification
 * fixtures for the signed-in test user are inserted directly into PostgreSQL
 * through `pg` (there is no customer endpoint to fabricate delivered orders).
 */

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Pool } = require('pg');

const BASE_URL = process.env.SAVIMANE_WEB_URL || 'http://localhost:8081';
const API_BASE_URL = (
  process.env.SAVIMANE_API_BASE_URL || 'http://127.0.0.1:4000/api'
).replace(/\/+$/, '');
const EMULATOR_URL = (
  process.env.SAVIMANE_EMULATOR_URL || 'http://127.0.0.1:9099'
).replace(/\/+$/, '');
const EMULATOR_PROJECT_ID =
  process.env.SAVIMANE_EMULATOR_PROJECT_ID || 'demo-savimane';
const DATABASE_URL =
  process.env.SAVIMANE_DATABASE_URL ||
  'postgres://savimane:savimane_local_dev@127.0.0.1:5433/savimane';
const PREVIEW_DIR = path.resolve(__dirname, '../../../preview');
const CHROME_PATH =
  process.env.SAVIMANE_CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DEBUG_PORT = Number(process.env.SAVIMANE_CDP_PORT || 9336);

fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function localISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function findJwtInObject(value) {
  if (typeof value === 'string') {
    return value.startsWith('eyJ') && value.split('.').length === 3
      ? value
      : null;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      const found = findJwtInObject(value[key]);
      if (found) return found;
    }
  }
  return null;
}

function decodeJwtPayload(jwt) {
  const part = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(Buffer.from(part, 'base64').toString('utf8'));
}

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  return res.json();
}

function createCdpConnection(webSocketDebuggerUrl) {
  const ws = new WebSocket(webSocketDebuggerUrl);
  const pending = new Map();
  let nextId = 1;
  const runtimeErrors = [];
  const consoleErrors = [];

  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      runtimeErrors.push(
        msg.params.exceptionDetails?.exception?.description ||
          msg.params.exceptionDetails?.text ||
          'Unknown runtime exception'
      );
    }
    if (
      msg.method === 'Runtime.consoleAPICalled' &&
      msg.params.type === 'error'
    ) {
      consoleErrors.push(
        msg.params.args
          .map((arg) => arg.value || arg.description || '')
          .join(' ')
      );
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        `Evaluate error: ${
          result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text
        }\nExpression: ${expression.slice(0, 260)}`
      );
    }
    return result.result.value;
  };

  return {
    ws,
    ready,
    send,
    evaluate,
    runtimeErrors,
    consoleErrors,
    close: () => {
      try {
        ws.close();
      } catch (e) {}
    },
  };
}

async function waitForHttp(url, label, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch (e) {
      // not ready yet
    }
    await sleep(300);
  }
  throw new Error(`Cannot reach ${label} at ${url}. Start it before running this test.`);
}

async function main() {
  console.log('Checking live prerequisites...');
  await waitForHttp(`${EMULATOR_URL}/`, 'Firebase Auth Emulator');
  await waitForHttp(`${API_BASE_URL}/health`, 'SaviMane backend');
  await waitForHttp(BASE_URL, 'Expo web app');

  const health = await (await fetch(`${API_BASE_URL}/health`)).json();
  if (health.database !== 'connected') {
    throw new Error(`Backend database is not connected: ${JSON.stringify(health)}`);
  }
  console.log(`Emulator: ${EMULATOR_URL}`);
  console.log(`Backend:  ${API_BASE_URL} (auth=${health.authMode})`);
  console.log(`Web app:  ${BASE_URL}`);

  const db = new Pool({ connectionString: DATABASE_URL });
  await db.query('SELECT 1');

  const RUN = String(Date.now()).slice(-8);
  const LOCAL_PHONE = `98${RUN}`;
  const E164_PHONE = `+91${LOCAL_PHONE}`;
  const profileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'savimane-stage3-chrome-')
  );

  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );

  let cdp = null;
  let uid = null;
  let token = null;
  const results = [];
  let failed = false;

  const pass = (label) => {
    results.push({ status: 'PASS', label });
    console.log(`  PASS  ${label}`);
  };
  const assertTrue = (condition, label) => {
    if (!condition) throw new Error(`Assertion failed: ${label}`);
    pass(label);
  };

  const api = async (pathname, options = {}) => {
    const res = await fetch(`${API_BASE_URL}${pathname}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    let body = null;
    try {
      body = await res.json();
    } catch (e) {
      body = null;
    }
    return { status: res.status, ok: res.ok, body };
  };

  try {
    // ── Connect to Chrome ────────────────────────────────────────────────
    let target = null;
    for (let i = 0; i < 60; i += 1) {
      try {
        const list = await listTargets();
        target = list.find((entry) => entry.type === 'page');
        if (target) break;
      } catch (e) {
        // Chrome still starting.
      }
      await sleep(200);
    }
    if (!target) throw new Error('Could not connect to headless Chrome.');

    cdp = createCdpConnection(target.webSocketDebuggerUrl);
    await cdp.ready;
    const { send, evaluate } = cdp;

    const byTestId = (id) =>
      `document.querySelector(${JSON.stringify(`[data-testid="${id}"]`)})`;

    const waitFor = async (label, expression, timeoutMs = 25000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        try {
          if (await evaluate(expression)) return true;
        } catch (e) {
          // Page navigation can briefly destroy the execution context.
        }
        await sleep(200);
      }
      const snippet = await evaluate(
        'document.body ? document.body.innerText.slice(0, 1400) : "no body"'
      ).catch(() => 'unavailable');
      const url = await evaluate('window.location.href').catch(() => '?');
      throw new Error(
        `Timed out waiting for: ${label}\nURL: ${url}\nPage text:\n${snippet}`
      );
    };

    const clickElementExpr = async (expr) => {
      const stableRect = await evaluate(`(async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const el = ${expr};
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
        const getSafeRect = () => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
        };
        for (let attempt = 0; attempt < 8; attempt++) {
          const before = getSafeRect();
          const r0 = el.getBoundingClientRect();
          const targetCenterY = Math.min(window.innerHeight * 0.42, window.innerHeight - 240);
          const delta = r0.top + r0.height / 2 - targetCenterY;
          let node = el.parentElement;
          while (node && node !== document.body) {
            if (node.scrollHeight > node.clientHeight + 4) node.scrollTop += delta;
            node = node.parentElement;
          }
          window.scrollBy(0, delta);
          await sleep(120);
          const after = getSafeRect();
          if (Math.abs(after.top - before.top) < 1.5 && after.cy > 70 && after.cy < window.innerHeight - 95) {
            const hit = document.elementFromPoint(after.cx, after.cy);
            if (hit && (el === hit || el.contains(hit))) {
              return { ok: true, x: after.cx, y: after.cy };
            }
          }
        }
        return { ok: false };
      })()`);

      if (stableRect && stableRect.ok) {
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
          await send('Input.dispatchMouseEvent', {
            type,
            x: stableRect.x,
            y: stableRect.y,
            button: 'left',
            clickCount: 1,
          });
        }
      } else {
        const clicked = await evaluate(`(() => {
          const el = ${expr};
          if (!el) return false;
          el.click();
          return true;
        })()`);
        if (!clicked) return false;
      }
      await sleep(180);
      return true;
    };

    const clickTestId = (id) => clickElementExpr(byTestId(id));

    const setInput = async (testId, value) => {
      const ok = await evaluate(`(() => {
        const el = ${byTestId(testId)};
        if (!el) return false;
        const proto = el.tagName === 'TEXTAREA'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
      if (!ok) throw new Error(`Input with testID "${testId}" not found`);
      await sleep(100);
    };

    const screenshot = async (name) => {
      await sleep(250);
      const shot = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      fs.writeFileSync(
        path.join(PREVIEW_DIR, `${name}.png`),
        Buffer.from(shot.data, 'base64')
      );
    };

    const navigate = async (route) => {
      await send('Page.navigate', { url: `${BASE_URL}${route}` });
    };

    const getBodyText = () => evaluate('document.body.innerText');

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    // ── 1. Real Firebase Emulator phone OTP login ────────────────────────
    console.log('\n=== S1. Real Firebase Emulator phone OTP login ===');
    await navigate('/login');
    await waitFor('Login screen rendered', `${byTestId('login-screen')} !== null`);
    await waitFor(
      'Auth emulator mode badge visible',
      `${byTestId('auth-mode-badge-emulator')} !== null`,
      15000
    );
    await setInput('country-code-input', '+91');
    await setInput('phone-input', LOCAL_PHONE);
    await clickTestId('send-otp-button');
    await waitFor(
      'OTP verification screen opened',
      `${byTestId('otp-verification-screen')} !== null`,
      30000
    );
    await clickTestId('fetch-emulator-code-button');
    await waitFor(
      'Emulator helper fetched real OTP',
      `${byTestId('emulator-code-value')} !== null`,
      15000
    );
    await clickTestId('autofill-emulator-code');
    await waitFor(
      'OTP input autofilled',
      `${byTestId('otp-input')} !== null && ${byTestId('otp-input')}.value.length === 6`
    );
    await clickTestId('verify-otp-button');
    await waitFor(
      'Signed in and landed on Home',
      `${byTestId('home-preference-top')} !== null && ${byTestId('home-account-button')} !== null`,
      30000
    );

    const stored = await evaluate(`(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('firebase:authUser:'));
      return key ? localStorage.getItem(key) : null;
    })()`);
    assertTrue(Boolean(stored), 'Firebase persisted a real auth session in localStorage');
    const parsedAuth = JSON.parse(stored);
    token = findJwtInObject(parsedAuth);
    const claims = decodeJwtPayload(token);
    uid = claims.sub;
    assertTrue(
      Boolean(uid && uid.length >= 10) &&
        claims.firebase?.sign_in_provider === 'phone' &&
        claims.phone_number === E164_PHONE,
      `Signed in Firebase phone user ${uid.slice(0, 8)}… with real ID token`
    );

    // ── 2. Account bootstrap / cloud sync ────────────────────────────────
    console.log('\n=== S2. Server bootstrap + cloud sync ===');
    // Wait for the /me/bootstrap call triggered by useAccountSync.
    let meRes = null;
    for (let i = 0; i < 40; i += 1) {
      const res = await api('/me');
      if (res.ok && res.body?.user) {
        meRes = res;
        break;
      }
      await sleep(300);
    }
    assertTrue(
      Boolean(meRes) && meRes.body.user.uid === uid,
      'GET /api/me returns the PostgreSQL user bootstrapped for the Firebase UID'
    );
    await navigate('/profile');
    await waitFor(
      'Profile shows cloud sync active',
      `${byTestId('cloud-sync-status')} !== null && ${byTestId('cloud-sync-status')}.textContent.includes('Cloud sync active')`,
      20000
    );
    assertTrue(
      (await evaluate(`${byTestId('profile-uid')}.textContent`)) === uid,
      'Profile displays the real Firebase UID alongside active cloud sync'
    );
    await screenshot('stage3-profile-cloud-sync');

    // ── 3. Address CRUD over the real API ────────────────────────────────
    console.log('\n=== S3. Address creation synced to server & Home ===');
    await navigate('/addresses');
    await waitFor('Addresses screen rendered', `${byTestId('address-add-button')} !== null`);
    await clickTestId('address-add-button');
    await waitFor('Address form opened', `${byTestId('address-label-input')} !== null`);
    await setInput('address-label-input', 'Home');
    await setInput('address-line1-input', '12 Green Park Road');
    await setInput('address-city-input', 'Bengaluru');
    await setInput('address-pincode-input', '560001');
    await setInput('address-landmark-input', 'Near Metro Station');
    await clickTestId('address-save-button');
    await waitFor(
      'New address card appears',
      `document.querySelectorAll('[data-testid^="address-card-"]').length === 1`
    );
    const meAfterAddress = await api('/me');
    assertTrue(
      meAfterAddress.body.addresses.length === 1 &&
        meAfterAddress.body.addresses[0].label === 'Home' &&
        meAfterAddress.body.addresses[0].pincode === '560001' &&
        meAfterAddress.body.user.selectedAddressId === meAfterAddress.body.addresses[0].id,
      'Address persisted in PostgreSQL and auto-selected as default'
    );
    const addressId = meAfterAddress.body.addresses[0].id;
    await screenshot('stage3-addresses');

    await navigate('/home');
    await waitFor(
      'Home saved-address card shows live address',
      `${byTestId('saved-address-card')} !== null && ${byTestId('saved-address-card')}.textContent.includes('12 Green Park Road')`,
      20000
    );
    await waitFor(
      'Home shows LIVE ACCOUNT for the signed-in backend user',
      `${byTestId('home-account-button')} !== null && document.body.innerText.includes('LIVE ACCOUNT')`,
      20000
    );
    assertTrue(
      (await getBodyText()).includes('LIVE ACCOUNT'),
      'Home switches to LIVE ACCOUNT data for the signed-in backend user'
    );

    // ── 4. PENDING subscription + honest missing Razorpay 503 ────────────
    console.log('\n=== S4. PENDING subscription + honest Razorpay 503 ===');
    await navigate('/plans');
    await waitFor(
      'Plans loaded from backend',
      `document.querySelectorAll('[data-testid^="plan-card-"]').length === 3`,
      20000
    );
    await clickElementExpr(`document.querySelector('[data-testid^="plan-card-"]')`);
    await waitFor('Plan detail opened', `${byTestId('plan-checkout-button')} !== null`);
    await clickTestId('plan-checkout-button');
    await waitFor(
      'Honest payment-not-configured error shown',
      `${byTestId('plan-checkout-error')} !== null`,
      30000
    );
    const checkoutError = await evaluate(`${byTestId('plan-checkout-error')}.textContent`);
    assertTrue(
      checkoutError.includes('not configured') &&
        checkoutError.includes('nothing was charged'),
      `Plan checkout creates PENDING subscription and honestly reports missing Razorpay credentials`
    );
    assertTrue(
      await evaluate(`${byTestId('plan-checkout-pending-link')} !== null`),
      'Pending subscription link appears after honest payment failure'
    );
    const subsRes = await api('/subscriptions');
    const pendingSub = (subsRes.body.subscriptions || []).find(
      (s) => s.status === 'PENDING'
    );
    assertTrue(
      Boolean(pendingSub) && pendingSub.addressId === addressId,
      'GET /api/subscriptions confirms the PENDING subscription with its address'
    );

    await clickTestId('plan-checkout-pending-link');
    await waitFor(
      'Subscriptions screen lists PENDING plan',
      `${byTestId(`subscription-card-${pendingSub.id}`)} !== null && ${byTestId(`subscription-card-${pendingSub.id}`)}.textContent.includes('PENDING')`,
      20000
    );
    await screenshot('stage3-subscriptions-pending');

    // ── 5. Support ticket stored on server ───────────────────────────────
    console.log('\n=== S5. Support ticket persisted on server ===');
    await navigate('/support');
    await waitFor('Support screen rendered', `${byTestId('ticket-message-input')} !== null`);
    await clickTestId('ticket-category-Plans');
    await setInput(
      'ticket-message-input',
      'Live backend test: I need help understanding my pending plan payment.'
    );
    await clickTestId('submit-ticket-button');
    await waitFor('Ticket confirmation shown', `${byTestId('ticket-confirmation')} !== null`, 20000);
    const confirmationText = await evaluate(`${byTestId('ticket-confirmation')}.textContent`);
    assertTrue(
      confirmationText.includes('saved to your account'),
      'Support ticket confirmation states it was saved to the account'
    );
    const ticketsRes = await api('/me/support-tickets');
    assertTrue(
      ticketsRes.body.tickets.length === 1 &&
        ticketsRes.body.tickets[0].category === 'Plans' &&
        ticketsRes.body.tickets[0].status === 'SAVED_ON_SERVER',
      'Support ticket is persisted in PostgreSQL with category Plans'
    );
    await screenshot('stage3-support-server');

    // ── 6. Favorites + review on a real dish ─────────────────────────────
    console.log('\n=== S6. Favorites and dish reviews ===');
    await navigate('/home');
    await waitFor(
      'Home lunch dishes loaded',
      `${byTestId('home-meal-section-LUNCH')} !== null && document.querySelectorAll('[data-testid^="food-card-"]').length > 0`,
      20000
    );
    await clickElementExpr(
      `document.querySelector('[data-testid="home-meal-section-LUNCH"] [data-testid^="food-card-"]')`
    );
    await waitFor('Food detail rendered', `${byTestId('food-detail-content')} !== null`, 20000);
    const foodId = await evaluate(`window.location.pathname.split('/food/')[1]`);
    await clickTestId('favorite-button');
    await waitFor(
      'Favorite saved to server',
      `(async () => {
        const res = await fetch('${API_BASE_URL}/me/favorites', {
          headers: { Authorization: 'Bearer ' + ${JSON.stringify(token)} },
        });
        const data = await res.json();
        return (data.foodIds || []).includes(${JSON.stringify(foodId)});
      })()`,
      15000
    );
    pass('Favorite is stored in PostgreSQL via /api/me/favorites');

    await waitFor('Reviews section rendered', `${byTestId('reviews-section')} !== null`);
    await clickTestId('review-star-5');
    await setInput('review-title-input', 'Fresh and tasty');
    await setInput('review-body-input', 'Loved the flavours and the warm packaging.');
    await clickTestId('submit-review-button');
    await waitFor('Review posted successfully', `${byTestId('review-success')} !== null`, 20000);
    const reviewsRes = await api(`/reviews?foodItemId=${encodeURIComponent(foodId)}`);
    assertTrue(
      (reviewsRes.body.reviews || []).some(
        (r) => r.foodItemId === foodId && r.rating === 5 && r.title === 'Fresh and tasty'
      ),
      'Review is stored in PostgreSQL and listed by GET /api/reviews'
    );
    await screenshot('stage3-food-reviews');

    // ── 7. Seed live order / payment / notification fixtures ─────────────
    console.log('\n=== S7. Live orders, tracking, rating, payments, notifications ===');
    const planRes = await db.query(
      `SELECT id, name, monthly_price FROM plans
       WHERE diet = 'VEG' AND cuisine = 'NORTH_INDIAN' AND is_active = TRUE
       ORDER BY sort_order LIMIT 1`
    );
    const plan = planRes.rows[0];
    const dishRes = await db.query(
      `SELECT id, name, meal_type, image_key FROM food_items
       WHERE diet = 'VEG' AND cuisine = 'NORTH_INDIAN' AND meal_type = 'LUNCH' AND is_active = TRUE
       ORDER BY sort_order LIMIT 1`
    );
    const dish = dishRes.rows[0];
    const today = localISODate(new Date());
    const endDate = localISODate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));

    const activeSubRes = await db.query(
      `INSERT INTO subscriptions
         (user_id, plan_id, diet, cuisine, status, start_date, end_date,
          total_meals, meals_delivered, price_amount, currency, address_id, activated_at)
       VALUES ($1,$2,'VEG','NORTH_INDIAN','ACTIVE',$3,$4,90,1,$5,'INR',$6,NOW())
       RETURNING id`,
      [uid, plan.id, today, endDate, plan.monthly_price, addressId]
    );
    const activeSubId = activeSubRes.rows[0].id;

    const orderRes = await db.query(
      `INSERT INTO orders
         (user_id, subscription_id, order_date, meal_type, diet, cuisine,
          status, total_amount, address_snapshot)
       VALUES ($1,$2,$3,'LUNCH','VEG','NORTH_INDIAN','OUT_FOR_DELIVERY',199,$4::jsonb)
       RETURNING id`,
      [
        uid,
        activeSubId,
        today,
        JSON.stringify({
          label: 'Home',
          line1: '12 Green Park Road',
          line2: '',
          city: 'Bengaluru',
          pincode: '560001',
          landmark: 'Near Metro Station',
        }),
      ]
    );
    const orderId = orderRes.rows[0].id;
    await db.query(
      `INSERT INTO order_items (order_id, food_item_id, food_snapshot, quantity, unit_price)
       VALUES ($1,$2,$3::jsonb,1,199)`,
      [
        orderId,
        dish.id,
        JSON.stringify({
          name: dish.name,
          mealType: 'LUNCH',
          imageKey: dish.image_key,
          diet: 'VEG',
          cuisine: 'NORTH_INDIAN',
        }),
      ]
    );
    await db.query(
      `INSERT INTO delivery_tracking (order_id, status, note, created_at)
       VALUES ($1,'READY','Order prepared by the kitchen', NOW() - interval '30 minutes'),
              ($1,'OUT_FOR_DELIVERY','Rider picked up your meal', NOW() - interval '10 minutes')`,
      [orderId]
    );
    const paymentRes = await db.query(
      `INSERT INTO payments
         (user_id, subscription_id, razorpay_order_id, razorpay_payment_id,
          amount, currency, status, method)
       VALUES ($1,$2,$3,$4,$5,'INR','CAPTURED','upi')
       RETURNING id`,
      [
        uid,
        activeSubId,
        `order_test_${RUN}`,
        `pay_test_${RUN}`,
        plan.monthly_price,
      ]
    );
    const paymentId = paymentRes.rows[0].id;
    const notifRes = await db.query(
      `INSERT INTO notifications (user_id, audience, title, body, type)
       VALUES ($1,'user','Your lunch is on the way','Rider picked up your meal. Track it live.','delivery')
       RETURNING id`,
      [uid]
    );
    const notificationId = notifRes.rows[0].id;

    // ── 8. Home live subscription + delivery tracker ─────────────────────
    await navigate('/home');
    await waitFor(
      'Home live delivery tracker shows today order',
      `${byTestId('delivery-eta')} !== null && ${byTestId('delivery-eta')}.textContent.includes('Out for delivery')`,
      25000
    );
    assertTrue(
      (await evaluate(`${byTestId('subscription-status-card')}.textContent`)).includes('ACTIVE') &&
        (await getBodyText()).includes(plan.name),
      `Home subscription card shows ACTIVE plan "${plan.name}" from PostgreSQL`
    );
    await screenshot('stage3-home-live');

    // ── 9. Orders + detail + tracking + rating ───────────────────────────
    await navigate('/orders');
    await waitFor(
      'Orders list shows the live order',
      `${byTestId(`order-card-${orderId}`)} !== null && ${byTestId(`order-card-${orderId}`)}.textContent.includes('Out for delivery')`,
      20000
    );
    await clickTestId(`order-card-${orderId}`);
    await waitFor(
      'Order detail shows live status, item & address snapshot',
      `${byTestId('order-detail-status')} !== null &&
       ${byTestId('order-detail-status')}.textContent === 'Out for delivery' &&
       document.body.innerText.includes(${JSON.stringify(dish.name)}) &&
       document.body.innerText.includes('12 Green Park Road') &&
       document.querySelectorAll('[data-testid^="tracking-entry-"]').length === 2`,
      20000
    );
    pass('Order detail renders status, item snapshot, address snapshot and 2 tracking entries');

    // Simulate delivery completion in PostgreSQL, then reload the detail.
    await db.query(
      `UPDATE orders SET status = 'DELIVERED', delivered_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [orderId]
    );
    await db.query(
      `INSERT INTO delivery_tracking (order_id, status, note) VALUES ($1,'DELIVERED','Delivered to your door')`,
      [orderId]
    );
    await navigate(`/orders/${orderId}`);
    await waitFor(
      'Order detail refreshed to Delivered with rating form',
      `${byTestId('order-detail-status')} !== null &&
       ${byTestId('order-detail-status')}.textContent === 'Delivered' &&
       ${byTestId('order-rating-submit')} !== null`,
      20000
    );
    await clickTestId('rating-taste-5');
    await clickTestId('rating-foodQuality-4');
    await clickTestId('rating-packaging-5');
    await clickTestId('rating-deliveryExperience-4');
    await setInput('order-rating-comment', 'Great lunch, delivered hot and on time.');
    await clickTestId('order-rating-submit');
    await waitFor(
      'Order rating saved confirmation shown',
      `${byTestId('order-rating-success')} !== null`,
      20000
    );
    const ratingRes = await db.query(
      'SELECT taste, food_quality, packaging, delivery_experience, comment FROM ratings WHERE order_id = $1',
      [orderId]
    );
    assertTrue(
      ratingRes.rowCount === 1 &&
        ratingRes.rows[0].taste === 5 &&
        ratingRes.rows[0].food_quality === 4 &&
        ratingRes.rows[0].packaging === 5 &&
        ratingRes.rows[0].delivery_experience === 4 &&
        ratingRes.rows[0].comment === 'Great lunch, delivered hot and on time.',
      'Delivered-order rating is stored in PostgreSQL via POST /api/orders/:id/rate'
    );
    await screenshot('stage3-order-detail-delivered');

    // ── 10. Payments ─────────────────────────────────────────────────────
    await navigate('/payments');
    await waitFor(
      'Payments screen lists captured payment',
      `${byTestId(`payment-card-${paymentId}`)} !== null && ${byTestId(`payment-card-${paymentId}`)}.textContent.includes('CAPTURED')`,
      20000
    );
    const paymentText = await evaluate(`${byTestId(`payment-card-${paymentId}`)}.textContent`);
    assertTrue(
      paymentText.includes('upi') && paymentText.includes(`pay_test_${RUN}`),
      'Payments screen shows captured Razorpay payment details from the server'
    );
    await screenshot('stage3-payments');

    // ── 11. Notifications ────────────────────────────────────────────────
    await navigate('/notifications');
    await waitFor(
      'Notifications screen shows one unread notification',
      `${byTestId('notifications-unread-count')} !== null &&
       ${byTestId('notifications-unread-count')}.textContent.includes('1 unread of 1') &&
       ${byTestId(`notification-card-${notificationId}`)} !== null`,
      20000
    );
    await clickTestId(`notification-card-${notificationId}`);
    await waitFor(
      'Notification marked read on server',
      `${byTestId('notifications-unread-count')} !== null &&
       ${byTestId('notifications-unread-count')}.textContent.includes('0 unread of 1')`,
      20000
    );
    const readRes = await db.query(
      'SELECT 1 FROM notification_reads WHERE notification_id = $1 AND user_id = $2',
      [notificationId, uid]
    );
    assertTrue(
      readRes.rowCount === 1,
      'Tapping the notification persists its read state in notification_reads'
    );
    await screenshot('stage3-notifications-read');

    if (cdp.runtimeErrors.length > 0) {
      throw new Error(`Browser runtime errors: ${cdp.runtimeErrors.join(' | ')}`);
    }
    const seriousConsoleErrors = cdp.consoleErrors.filter(
      (msg) => !/favicon|Download the React DevTools/i.test(msg)
    );
    if (seriousConsoleErrors.length > 0) {
      console.log('Console errors observed (non-fatal):');
      seriousConsoleErrors.forEach((msg) => console.log(`  - ${msg.slice(0, 240)}`));
    }

    fs.writeFileSync(
      path.join(PREVIEW_DIR, 'stage3-live-results.json'),
      JSON.stringify(
        {
          baseUrl: BASE_URL,
          apiBaseUrl: API_BASE_URL,
          generatedAt: new Date().toISOString(),
          results,
        },
        null,
        2
      )
    );

    console.log(`\nALL ${results.length} STAGE 3+ LIVE UI CHECKS PASSED`);
  } catch (err) {
    failed = true;
    console.error(`\nFAILED: ${err.message}`);
    if (cdp?.runtimeErrors?.length) {
      console.error('Runtime errors:', cdp.runtimeErrors.join('\n'));
    }
    if (cdp) {
      try {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(
          path.join(PREVIEW_DIR, 'stage3-failure.png'),
          Buffer.from(shot.data, 'base64')
        );
      } catch (e) {}
    }
  } finally {
    if (cdp) cdp.close();
    try {
      chrome.kill('SIGKILL');
    } catch (e) {}
    if (!failed && uid) {
      // Remove the temporary test account; ON DELETE CASCADE cleans its rows.
      try {
        await db.query('DELETE FROM users WHERE firebase_uid = $1', [uid]);
      } catch (e) {}
    }
    await db.end();
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch (e) {}
  }

  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
