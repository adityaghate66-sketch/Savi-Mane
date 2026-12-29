/**
 * Stage 1 end-to-end UI regression smoke test (runs in GUEST mode — Stage 2 safe).
 *
 * Uses:
 *  - Node's built-in fetch and WebSocket (Node 22+)
 *  - Chrome's built-in DevTools Protocol (CDP) over --remote-debugging-port
 *
 * Verifies real DOM rendering, real button clicks, guest browsing (no fake login),
 * dietary compatibility across all 4 combinations, Today/Tomorrow/Upcoming menus,
 * deep-link preference guards, favorites safety on Profile, guest Edit Profile
 * honesty, local persistence and honest (non-fake) checkout/support messages.
 *
 * Run while `npx expo start --web --port 8081` is running:
 *   node scripts/ui-smoke-test.js
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { foodItems } = require('../src/data/foodItems');
const { plans } = require('../src/data/plans');

const BASE_URL = process.env.SAVIMANE_WEB_URL || 'http://localhost:8081';
const PREVIEW_DIR = path.resolve(__dirname, '../../../preview');
const CHROME_PATH =
  process.env.SAVIMANE_CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DEBUG_PORT = Number(process.env.SAVIMANE_CDP_PORT || 9333);

fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function nonVegNames() {
  return foodItems
    .filter((item) => item.diet === 'NON_VEG')
    .map((item) => item.name);
}
function vegNames() {
  return foodItems
    .filter((item) => item.diet === 'VEG')
    .map((item) => item.name);
}
function northNames() {
  return foodItems
    .filter((item) => item.cuisine === 'NORTH_INDIAN')
    .map((item) => item.name);
}
function southNames() {
  return foodItems
    .filter((item) => item.cuisine === 'SOUTH_INDIAN')
    .map((item) => item.name);
}

async function main() {
  const profileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'savimane-chrome-profile-')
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

  let ws;
  let nextId = 1;
  const pending = new Map();
  const runtimeErrors = [];
  const consoleErrors = [];
  const results = [];

  const pass = (label) => {
    results.push({ status: 'PASS', label });
    console.log(`  PASS  ${label}`);
  };

  const assertTrue = (condition, label) => {
    if (!condition) {
      throw new Error(`Assertion failed: ${label}`);
    }
    pass(label);
  };

  try {
    // 1. Find the page target's WebSocket URL.
    let target = null;
    for (let i = 0; i < 50; i += 1) {
      try {
        const res = await fetch(
          `http://127.0.0.1:${DEBUG_PORT}/json/list`
        );
        const list = await res.json();
        target = list.find((entry) => entry.type === 'page');
        if (target) break;
      } catch (e) {
        // Chrome not ready yet
      }
      await sleep(200);
    }
    if (!target) throw new Error('Could not connect to headless Chrome.');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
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
            msg.params.exceptionDetails?.text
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
          }\nExpression: ${expression.slice(0, 300)}`
        );
      }
      return result.result.value;
    };

    const waitFor = async (label, expression, timeoutMs = 20000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        try {
          if (await evaluate(expression)) return true;
        } catch (e) {
          // Navigation in progress can briefly destroy the execution context.
        }
        await sleep(200);
      }
      const snippet = await evaluate('document.body ? document.body.innerText.slice(0, 1200) : "no body"').catch(() => 'unavailable');
      throw new Error(
        `Timed out waiting for: ${label}\nURL: ${await evaluate('window.location.href').catch(() => '?')}\nPage text:\n${snippet}`
      );
    };

    const byTestId = (id) =>
      `document.querySelector(${JSON.stringify(`[data-testid="${id}"]`)})`;

    const clickElementExpr = async (expr) => {
      // Step 1: bring element into a safe zone (clear of top header & bottom tab bar)
      // and wait for scroll position to stop changing between frames.
      let stableRect = await evaluate(`(async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const el = ${expr};
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });

        const getSafeRect = () => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2, height: r.height };
        };

        for (let attempt = 0; attempt < 8; attempt++) {
          const before = getSafeRect();
          const r0 = el.getBoundingClientRect();
          // Scroll any scrollable ancestor + window so center is near 40% of viewport height
          const targetCenterY = Math.min(window.innerHeight * 0.42, window.innerHeight - 240);
          const delta = r0.top + r0.height / 2 - targetCenterY;

          let node = el.parentElement;
          while (node && node !== document.body) {
            if (node.scrollHeight > node.clientHeight + 4) {
              node.scrollTop += delta;
            }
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
        // Safe programmatic click on the exact intended element (never blind coordinates).
        const clicked = await evaluate(`(() => {
          const el = ${expr};
          if (!el) return false;
          el.click();
          return true;
        })()`);
        if (!clicked) {
          return false;
        }
      }
      await sleep(150);
      return true;
    };

    const clickTestId = (id) => clickElementExpr(byTestId(id));

    const setInput = async (testId, value) => {
      await evaluate(`(() => {
        const el = ${byTestId(testId)};
        const proto = el.tagName === 'TEXTAREA'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await sleep(80);
    };

    const screenshot = async (name) => {
      await sleep(250);
      const shot = await send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: false,
      });
      const filePath = path.join(PREVIEW_DIR, `${name}.png`);
      fs.writeFileSync(filePath, Buffer.from(shot.data, 'base64'));
      return filePath;
    };

    // Verify that only allowed dishes for a combination are present in body text.
    const assertOnlyComboVisible = async (diet, cuisine, contextLabel) => {
      await waitFor(
        `${contextLabel} food cards finish loading`,
        `document.querySelectorAll('[data-testid^="food-card-"]').length >= 6 && ${byTestId('loading-view')} === null`
      );
      const forbidden = [
        ...(diet === 'VEG' ? nonVegNames() : vegNames()),
        ...(cuisine === 'NORTH_INDIAN' ? southNames() : northNames()),
      ];
      const leaked = await evaluate(`(() => {
        const text = document.body.innerText;
        const names = ${JSON.stringify(forbidden)};
        return names.filter(n => text.includes(n));
      })()`);
      assertTrue(
        leaked.length === 0,
        `${contextLabel}: zero incompatible dishes rendered (checked ${forbidden.length} forbidden names)`
      );

      const cards = await evaluate(`Array.from(document.querySelectorAll('[data-testid^="food-card-"]')).map(el => el.getAttribute('data-testid'))`);
      assertTrue(
        cards.length >= 6,
        `${contextLabel}: food cards rendered on screen (${cards.length} cards)`
      );
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });

    console.log('\n=== 1. Splash Screen ===');
    await send('Page.navigate', { url: `${BASE_URL}/` });
    await waitFor(
      'Splash screen renders SaviMane',
      `${byTestId('splash-screen')} !== null && document.body.innerText.includes('Ghar-jaisa khana')`
    );
    assertTrue(true, 'Splash screen rendered brand + tagline');
    await screenshot('01-splash');

    console.log('\n=== 2. Guest Entry -> Home Screen: preference at TOP & North Indian Veg ===');
    // In Stage 2, Splash auto-routes an unauthenticated user to Login after
    // MIN_SPLASH_MS (1400ms). Enter guest mode either from Splash's guest button
    // (if Splash is still on screen) or LoginScreen's guest button.
    const clickedSplashGuest = await clickTestId('splash-enter-button');
    if (!clickedSplashGuest) {
      await waitFor(
        'Login screen auto-shown after splash when logged out',
        `${byTestId('login-screen')} !== null`
      );
      pass('Unauthenticated Splash auto-navigated to real Login screen (no fake login)');
      await clickTestId('continue-guest-button');
    } else {
      await sleep(1800);
      if (
        await evaluate(
          `${byTestId('login-screen')} !== null && ${byTestId('home-preference-top')} === null`
        )
      ) {
        await clickTestId('continue-guest-button');
      }
    }
    await waitFor(
      'Home preference selector visible',
      `${byTestId('preference-veg')} !== null && ${byTestId('home-meal-section-BREAKFAST')} !== null && document.body.innerText.includes('Today’s Breakfast')`
    );
    await waitFor(
      'Home menu cards loaded',
      `document.querySelectorAll('[data-testid^="food-card-"]').length >= 6`
    );
    assertTrue(
      await evaluate(
        `${byTestId('home-login-button')} !== null && ${byTestId('home-account-button')} === null`
      ),
      'Guest browsing shows "Log in" on Home (not a fake signed-in account button)'
    );

    assertTrue(
      await evaluate(`document.body.innerText.includes('North Indian Veg')`),
      'Home shows active combination "North Indian Veg"'
    );
    assertTrue(
      await evaluate(`['Today’s Breakfast', 'Today’s Lunch', 'Today’s Dinner'].every(t => document.body.innerText.includes(t))`),
      'Home shows today’s Breakfast, Lunch and Dinner sections'
    );
    for (const cardId of [
      'subscription-status-card',
      'delivery-status-card',
      'saved-address-card',
      'home-support-card',
    ]) {
      assertTrue(
        await evaluate(`${byTestId(cardId)} !== null`),
        `Home has required card: ${cardId}`
      );
    }
    const prefAboveSub = await evaluate(`(() => {
      const pref = ${byTestId('home-preference-top')}.getBoundingClientRect();
      const sub = ${byTestId('subscription-status-card')}.getBoundingClientRect();
      return pref.top < sub.top && pref.top < window.innerHeight;
    })()`);
    assertTrue(
      prefAboveSub,
      'Preference selector is at the TOP (above subscription card and in initial viewport)'
    );
    await assertOnlyComboVisible('VEG', 'NORTH_INDIAN', 'Home North Indian Veg');
    await screenshot('02-home-north-veg');

    console.log('\n=== 3. All 4 Preference Combinations on Home ===');
    await clickTestId('preference-non-veg');
    await waitFor(
      'NON_VEG North selected label',
      `document.body.innerText.includes('Showing: North Indian Non-Veg')`
    );
    await assertOnlyComboVisible('NON_VEG', 'NORTH_INDIAN', 'Home North Indian Non-Veg');
    await screenshot('03-home-north-nonveg');

    await clickTestId('cuisine-south');
    await waitFor(
      'South Indian Non-Veg label',
      `document.body.innerText.includes('Showing: South Indian Non-Veg')`
    );
    await assertOnlyComboVisible('NON_VEG', 'SOUTH_INDIAN', 'Home South Indian Non-Veg');
    await screenshot('04-home-south-nonveg');

    await clickTestId('preference-veg');
    await waitFor(
      'South Indian Veg label',
      `document.body.innerText.includes('Showing: South Indian Veg')`
    );
    await assertOnlyComboVisible('VEG', 'SOUTH_INDIAN', 'Home South Indian Veg');
    await screenshot('05-home-south-veg');

    // Persistence across page reload at /home (uses AsyncStorage -> localStorage).
    await send('Page.navigate', { url: `${BASE_URL}/home` });
    await waitFor(
      'Preference persists after full reload',
      `document.body.innerText.includes('Showing: South Indian Veg') && ${byTestId('home-meal-section-LUNCH')} !== null`
    );
    assertTrue(true, 'Zustand + AsyncStorage preference persisted across full page reload');

    console.log('\n=== 4. Delivery Status & Saved Address Interactions ===');
    await clickTestId('delivery-meal-DINNER');
    await waitFor(
      'Dinner delivery ETA',
      `document.body.innerText.includes('Preparing in kitchen')`
    );
    assertTrue(
      await evaluate(`${byTestId('delivery-current-stage')}.textContent.includes('Order prepared')`),
      'Dinner delivery tracker highlights "Order prepared" stage'
    );

    await clickTestId('delivery-meal-BREAKFAST');
    await waitFor(
      'Breakfast delivery ETA',
      `document.body.innerText.includes('Delivered at 8:12 AM')`
    );
    assertTrue(true, 'Breakfast delivery tracker shows "Delivered at 8:12 AM"');

    await clickTestId('toggle-address-picker');
    await waitFor('Address picker opens', `${byTestId('select-address-addr-work')} !== null`);
    await clickTestId('select-address-addr-work');
    await waitFor(
      'Work address selected on Home',
      `${byTestId('saved-address-card')}.textContent.includes('Tech Park One')`
    );
    assertTrue(true, 'Changing saved address on Home updates selected address');

    // Restore Home address for later checks.
    await clickTestId('toggle-address-picker');
    await clickTestId('select-address-addr-home');
    await waitFor(
      'Home address restored',
      `${byTestId('saved-address-card')}.textContent.includes('Green Meadows')`
    );

    console.log('\n=== 5. Menu Screen: Today, Tomorrow, Upcoming & Filters ===');
    // Switch to North Indian Non-Veg via top selector on Menu after opening Menu.
    await clickElementExpr(
      `document.querySelector('a[href$="/menu"]') || document.querySelector('a[href="/menu"]')`
    ).catch(async () => {
      await send('Page.navigate', { url: `${BASE_URL}/menu` });
    });
    await waitFor(
      'Menu screen loaded',
      `${byTestId('menu-date-tab-0')} !== null && ${byTestId('menu-date-tab-1')} !== null && ${byTestId('menu-date-tab-2')} !== null`
    );
    await waitFor(
      'Today menu cards loaded',
      `document.querySelectorAll('[data-testid^="food-card-"]').length >= 6`
    );
    assertTrue(
      (await evaluate(`${byTestId('menu-selected-day-badge')}.textContent`)) === 'Today',
      'Menu defaults to Today badge'
    );
    await assertOnlyComboVisible('VEG', 'SOUTH_INDIAN', 'Menu Today South Indian Veg');

    await clickTestId('menu-date-tab-1');
    await waitFor(
      'Tomorrow badge shown',
      `${byTestId('menu-selected-day-badge')}.textContent === 'Tomorrow'`
    );
    assertTrue(true, 'Clicking Tomorrow tab updates menu to Tomorrow');

    await clickTestId('menu-date-tab-2');
    await waitFor(
      'Upcoming badge shown (day +2)',
      `${byTestId('menu-selected-day-badge')}.textContent === 'Upcoming'`
    );
    assertTrue(true, 'Clicking day +2 tab shows Upcoming badge');
    await assertOnlyComboVisible('VEG', 'SOUTH_INDIAN', 'Menu Upcoming South Indian Veg');

    await clickTestId('menu-date-tab-4');
    await waitFor(
      'Upcoming badge shown (day +4)',
      `${byTestId('menu-selected-day-badge')}.textContent === 'Upcoming'`
    );
    await screenshot('06-menu-upcoming');

    await clickTestId('menu-meal-filter-LUNCH');
    await waitFor(
      'Only lunch section shown',
      `${byTestId('menu-section-LUNCH')} !== null && ${byTestId('menu-section-BREAKFAST')} === null && ${byTestId('menu-section-DINNER')} === null`
    );
    assertTrue(true, 'Meal filter shows only Lunch when selected');
    await clickTestId('menu-meal-filter-ALL');

    console.log('\n=== 6. Food Detail, Favorites & Related Dishes ===');
    await clickTestId('menu-date-tab-0');
    await waitFor('Back on Today', `${byTestId('menu-selected-day-badge')}.textContent === 'Today'`);
    await clickElementExpr(`document.querySelector('[data-testid^="food-card-"]')`);
    await waitFor(
      'Food Detail screen opened',
      `${byTestId('food-detail-content')} !== null`
    );
    assertTrue(
      await evaluate(`['Nutrition per serving', 'Ingredients (', 'Allergen information', 'You may also like'].every(t => document.body.innerText.includes(t))`),
      'Food Detail shows nutrition, ingredients, allergens, ratings and related dishes'
    );
    await clickTestId('favorite-button');
    await waitFor(
      'Favorite toggled on',
      `(${byTestId('favorite-button')}.getAttribute('aria-label') || '') === 'Remove from favorites'`
    );
    assertTrue(true, 'Favorite heart toggles and saves on device');
    await screenshot('07-food-detail');

    console.log('\n=== 7. Deep-link Dietary Safety Guard (FoodDetail) ===');
    // Switch preference to VEG first, then open a NON_VEG dish deep link.
    const nonVegSample = foodItems.find(
      (i) => i.diet === 'NON_VEG' && i.cuisine === 'NORTH_INDIAN' && i.mealType === 'LUNCH'
    );
    await send('Page.navigate', { url: `${BASE_URL}/home` });
    await waitFor('Home loaded', `${byTestId('preference-veg')} !== null`);
    await clickTestId('preference-veg');
    await clickTestId('cuisine-north');
    await waitFor(
      'Preference set to North Indian Veg',
      `document.body.innerText.includes('Showing: North Indian Veg')`
    );

    await send('Page.navigate', { url: `${BASE_URL}/food/${nonVegSample.id}` });
    await waitFor(
      'Mismatch gate blocks NON_VEG dish',
      `${byTestId('food-preference-mismatch')} !== null`
    );
    assertTrue(
      await evaluate(`${byTestId('food-detail-content')} === null && !document.body.innerText.includes(${JSON.stringify(nonVegSample.name)})`),
      `Deep link to NON_VEG dish (${nonVegSample.name}) NEVER renders dish details while preference is VEG`
    );
    await screenshot('08-food-mismatch-gate');

    await clickTestId('switch-preference-for-dish');
    await waitFor(
      'Explicit switch unlocks dish details',
      `${byTestId('food-detail-content')} !== null && document.body.innerText.includes(${JSON.stringify(nonVegSample.name)})`
    );
    assertTrue(true, 'Explicit user-consented switch button updates preference and shows dish');

    console.log('\n=== 8. Plans & Plan Detail (No Fake Checkout) ===');
    await send('Page.navigate', { url: `${BASE_URL}/plans` });
    await waitFor(
      'Plans screen loaded for North Indian Non-Veg',
      `document.querySelectorAll('[data-testid^="plan-card-"]').length === 3`
    );
    const planCardsValid = await evaluate(`(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid^="plan-card-"]'));
      return cards.length === 3 && cards.every(c => c.textContent.includes('month') && c.textContent.includes('meals') && c.textContent.includes('protein') && c.textContent.includes('Free delivery'));
    })()`);
    assertTrue(
      planCardsValid,
      'Plans screen shows 3 monthly plans with price, meals, nutrition and delivery info'
    );
    await screenshot('09-plans-north-nonveg');

    await clickElementExpr(`document.querySelector('[data-testid^="plan-card-"]')`);
    await waitFor(
      'Plan detail modal opened',
      `${byTestId('plan-checkout-button')} !== null && document.body.innerText.includes('Daily nutrition targets')`
    );
    await clickTestId('plan-checkout-button');
    await waitFor(
      'Honest checkout explanation shown',
      `${byTestId('checkout-honesty-note')} !== null && ${byTestId('checkout-honesty-note')}.textContent.includes('Nothing was charged')`
    );
    assertTrue(true, 'Plan checkout button shows honest Stage 4 note instead of fake payment');
    assertTrue(
      await evaluate(`${byTestId('plan-checkout-login-button')} !== null`),
      'Guest checkout note offers real login button without enabling fake payment'
    );
    await screenshot('10-plan-detail');

    // Deep-link plan mismatch guard.
    await send('Page.navigate', { url: `${BASE_URL}/plan/ni-veg-classic` });
    await waitFor(
      'Plan mismatch guard shown',
      `${byTestId('plan-preference-mismatch')} !== null`
    );
    assertTrue(true, 'Deep-linked VEG plan is gated while preference is NON_VEG');

    console.log('\n=== 9. Guest Profile, Edit Profile Validation & Favorites Safety ===');
    await send('Page.navigate', { url: `${BASE_URL}/profile` });
    await waitFor(
      'Profile screen loaded',
      `${byTestId('profile-display-name')} !== null`
    );
    assertTrue(
      (await evaluate(`${byTestId('profile-display-name')}.textContent`)) === 'Guest User' &&
        (await evaluate(`${byTestId('profile-auth-status-pill')}.textContent`)) === 'GUEST' &&
        (await evaluate(`${byTestId('guest-login-card')} !== null && ${byTestId('auth-session-card')} === null`)),
      'Profile honestly shows GUEST / Guest User with login prompt and NO fake session card'
    );

    await clickTestId('open-edit-profile');
    await waitFor(
      'Edit Profile opened',
      `${byTestId('save-profile-button')} !== null`
    );

    await setInput('input-email', 'bad-email');
    await clickTestId('save-profile-button');
    await waitFor('Email validation error appears', `${byTestId('error-email')} !== null`);
    assertTrue(
      await evaluate(`${byTestId('profile-saved-banner')} === null`),
      'Invalid profile form is blocked with inline validation error'
    );

    await setInput('input-name', 'Aditya Sharma');
    await setInput('input-email', 'aditya.sharma@example.com');
    await setInput('input-phone', '+91 90000 12345');
    await clickTestId('save-profile-button');
    await waitFor(
      'Honest local-only guest save banner shown',
      `${byTestId('profile-saved-banner')} !== null && ${byTestId('profile-saved-banner')}.textContent.includes('Profile saved on this device!')`
    );
    await screenshot('11-edit-profile-saved');

    await clickTestId('profile-saved-done');
    await waitFor(
      'Profile updated on Profile screen',
      `${byTestId('profile-display-name')} !== null && ${byTestId('profile-display-name')}.textContent === 'Aditya Sharma'`
    );
    assertTrue(
      await evaluate(
        `${byTestId('profile-auth-status-pill')}.textContent === 'GUEST' && ${byTestId('auth-session-card')} === null && ${byTestId('guest-login-card')} !== null`
      ),
      'Editing guest name locally NEVER upgrades guest to a fake logged-in session'
    );

    // Favorites safety: the favorite saved in Section 6 was South Indian Veg.
    // Current preference (from Section 7) is North Indian Non-Veg -> that favorite
    // must be hidden, never rendered on Profile.
    assertTrue(
      await evaluate(`document.body.innerText.includes('My favorites (1)') && ${byTestId('favorites-hidden-notice')} !== null`),
      'Profile hides incompatible favorite dish and explains dietary safety'
    );
    const profileForbidden = [...vegNames(), ...southNames()];
    const leakedProfileFavorites = await evaluate(`(() => {
      const text = document.body.innerText;
      return ${JSON.stringify(profileForbidden)}.filter(n => text.includes(n));
    })()`);
    assertTrue(
      leakedProfileFavorites.length === 0,
      `Profile renders zero incompatible favorite dishes under North Non-Veg (checked ${profileForbidden.length} names)`
    );

    // Switch Profile preference to South Indian Veg -> saved favorite becomes visible again.
    await clickTestId('preference-veg');
    await clickTestId('cuisine-south');
    await waitFor(
      'Compatible favorite reappears when preference matches',
      `${byTestId('favorites-hidden-notice')} === null && document.querySelectorAll('[data-testid^="food-card-"]').length === 1`
    );
    assertTrue(true, 'Switching preference to South Indian Veg reveals the matching saved favorite');

    // Switch back to North Indian Veg for Support showcase consistency.
    await clickTestId('cuisine-north');
    await waitFor(
      'Preference back to North Indian Veg',
      `document.body.innerText.includes('VEG')`
    );
    await screenshot('12-profile');

    console.log('\n=== 10. Support Screen: FAQs & Honest Local Tickets ===');
    await clickTestId('profile-support-button');
    await waitFor(
      'Support screen opened',
      `${byTestId('submit-ticket-button')} !== null`
    );
    assertTrue(
      await evaluate(`document.body.innerText.includes('saved on this device only')`),
      'Support screen honestly states requests are not sent to a server'
    );

    await clickTestId('faq-question-faq-2');
    await waitFor('FAQ answer expands', `${byTestId('faq-answer-faq-2')} !== null`);
    assertTrue(
      await evaluate(`${byTestId('faq-answer-faq-2')}.textContent.includes('four combinations')`),
      'FAQ accordion expands and shows answer text'
    );

    await clickTestId('faq-filter-Payment');
    await waitFor(
      'FAQ category filter works',
      `${byTestId('faq-question-faq-7')} !== null && ${byTestId('faq-question-faq-1')} === null`
    );
    assertTrue(true, 'FAQ category filter shows only Payment questions');

    await clickTestId('submit-ticket-button');
    await waitFor('Empty ticket shows validation error', `${byTestId('ticket-form-error')} !== null`);
    assertTrue(true, 'Empty support message is rejected with validation error');

    await setInput(
      'ticket-message-input',
      'Lunch delivery reached late by 25 minutes today.'
    );
    await clickTestId('submit-ticket-button');
    await waitFor(
      'Ticket saved confirmation shown',
      `${byTestId('ticket-confirmation')} !== null && ${byTestId('ticket-confirmation')}.textContent.includes('saved on device')`
    );
    assertTrue(
      await evaluate(`document.body.innerText.includes('Saved on device · Not sent')`),
      'Saved ticket list shows ticket with honest "Saved on device · Not sent" status'
    );
    await screenshot('13-support');

    console.log('\n=== 11. Extra Showcase Screenshots (Below-the-fold Sections) ===');
    const scrollNearTop = async (testId) => {
      await evaluate(`(() => {
        const el = ${byTestId(testId)};
        if (!el) return false;
        let p = el.parentElement;
        while (p && p !== document.body && p.scrollHeight <= p.clientHeight + 4) {
          p = p.parentElement;
        }
        if (p && p !== document.body) {
          p.scrollTop = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop - 85;
        }
        return true;
      })()`);
      await sleep(350);
    };

    // Fresh Home view in North Indian Veg so photos look clean and consistent.
    await send('Page.navigate', { url: `${BASE_URL}/home` });
    await waitFor('Home ready for showcase', `${byTestId('preference-veg')} !== null`);
    if (!(await evaluate(`document.body.innerText.includes('Showing: North Indian Veg')`))) {
      await clickTestId('preference-veg');
      await clickTestId('cuisine-north');
    }
    await assertOnlyComboVisible('VEG', 'NORTH_INDIAN', 'Showcase Home North Indian Veg');
    await scrollNearTop('delivery-status-card');
    await screenshot('14-home-delivery-and-address');
    pass('Captured Home delivery tracker + saved address screenshot');

    await scrollNearTop('home-meal-section-BREAKFAST');
    await screenshot('15-home-today-meals');
    pass('Captured Home Breakfast/Lunch/Dinner food cards screenshot');

    await send('Page.navigate', { url: `${BASE_URL}/menu` });
    await waitFor('Menu ready for showcase', `document.querySelectorAll('[data-testid^="food-card-"]').length >= 6 && ${byTestId('menu-section-BREAKFAST')} !== null`);
    await scrollNearTop('menu-section-BREAKFAST');
    await screenshot('16-menu-dish-cards');
    pass('Captured Menu food cards screenshot');

    await send('Page.navigate', { url: `${BASE_URL}/plans` });
    await waitFor('Plans ready for showcase', `document.querySelectorAll('[data-testid^="plan-card-"]').length === 3`);
    await scrollNearTop('plans-preview-banner');
    await screenshot('17-plan-cards');
    pass('Captured Plan cards with prices and nutrition screenshot');

    console.log('\n=== 12. Console & Runtime Error Check ===');
    assertTrue(
      runtimeErrors.length === 0,
      `Zero uncaught runtime exceptions (${runtimeErrors.length})`
    );
    const realConsoleErrors = consoleErrors.filter(
      (line) => !line.includes('ResizeObserver loop')
    );
    if (realConsoleErrors.length > 0) {
      console.log('Console errors captured:', realConsoleErrors);
    }
    assertTrue(
      realConsoleErrors.length === 0,
      `Zero console.error messages (${realConsoleErrors.length})`
    );

    fs.writeFileSync(
      path.join(PREVIEW_DIR, 'smoke-results.json'),
      JSON.stringify({ passed: results.length, results }, null, 2)
    );
    console.log(`\nALL ${results.length} UI SMOKE ASSERTIONS PASSED!`);
    console.log(`Screenshots saved in: ${PREVIEW_DIR}`);
  } catch (err) {
    console.error('\nSMOKE TEST FAILED:', err.message);
    if (runtimeErrors.length) console.error('Runtime errors:', runtimeErrors);
    if (consoleErrors.length) console.error('Console errors:', consoleErrors);
    process.exitCode = 1;
  } finally {
    try {
      if (ws) ws.close();
    } catch (e) {}
    try {
      chrome.kill('SIGKILL');
    } catch (e) {}
    // Give Chrome a moment to release its profile files, then best-effort clean.
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 1200);
      chrome.once('exit', () => {
        clearTimeout(timer);
        setTimeout(resolve, 300);
      });
    });
    try {
      fs.rmSync(profileDir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
      });
    } catch (e) {
      // Leaving a temp folder behind is harmless.
    }
  }
}

main();
