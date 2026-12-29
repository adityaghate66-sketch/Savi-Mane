const CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
const LOAD_TIMEOUT_MS = 12000;

let scriptPromise = null;

function makeError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/**
 * Loads Razorpay's real web Checkout script. Never invents a payment result:
 * if the script cannot load (offline, blocked, native app), the checkout fails
 * honestly and the subscription stays PENDING.
 */
function loadRazorpayCheckout() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      makeError(
        'RAZORPAY_WEB_ONLY',
        'Razorpay Checkout is only available in the web app in this build. Nothing was charged; your subscription stays PENDING.'
      )
    );
  }
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      `script[src="${CHECKOUT_SCRIPT_URL}"]`
    );
    const script = existing || document.createElement('script');
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      scriptPromise = null;
      finish(
        reject,
        makeError(
          'RAZORPAY_LOAD_FAILED',
          'Razorpay Checkout took too long to load. Check your connection and try again. Nothing was charged.'
        )
      );
    }, LOAD_TIMEOUT_MS);

    script.addEventListener(
      'load',
      () => {
        if (window.Razorpay) {
          finish(resolve, window.Razorpay);
        } else {
          scriptPromise = null;
          finish(
            reject,
            makeError(
              'RAZORPAY_LOAD_FAILED',
              'Razorpay Checkout did not initialize. Nothing was charged.'
            )
          );
        }
      },
      { once: true }
    );
    script.addEventListener(
      'error',
      () => {
        scriptPromise = null;
        finish(
          reject,
          makeError(
            'RAZORPAY_LOAD_FAILED',
            'Could not load Razorpay Checkout. Check your connection and try again. Nothing was charged.'
          )
        );
      },
      { once: true }
    );

    if (!existing) {
      script.src = CHECKOUT_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return scriptPromise;
}

/**
 * Opens the real Razorpay Checkout modal for a server-created order.
 * Resolves with Razorpay's signed payment response on success.
 */
async function openRazorpayCheckout({
  keyId,
  amount,
  currency = 'INR',
  orderId,
  name = 'SaviMane',
  description = '',
  prefill = {},
}) {
  if (!keyId) {
    throw makeError(
      'PAYMENT_NOT_CONFIGURED',
      'Razorpay is not configured on the server. Nothing was charged.'
    );
  }
  if (!orderId || !amount) {
    throw makeError(
      'INVALID_PAYMENT_ORDER',
      'The payment order from the server is incomplete. Nothing was charged.'
    );
  }

  const Razorpay = await loadRazorpayCheckout();

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };

    const options = {
      key: keyId,
      amount: String(amount),
      currency,
      name,
      description,
      order_id: orderId,
      handler: (response) => {
        if (
          !response ||
          !response.razorpay_payment_id ||
          !response.razorpay_signature
        ) {
          finish(
            reject,
            makeError(
              'PAYMENT_RESPONSE_INVALID',
              'Payment did not return a verifiable signature. Your subscription was not activated.'
            )
          );
          return;
        }
        finish(resolve, response);
      },
      modal: {
        ondismiss: () => {
          finish(
            reject,
            makeError(
              'PAYMENT_CANCELLED',
              'Payment window was closed. Nothing was charged — your subscription stays PENDING and can be paid later.'
            )
          );
        },
      },
      prefill: {
        ...(prefill.name ? { name: prefill.name } : {}),
        ...(prefill.email ? { email: prefill.email } : {}),
        ...(prefill.contact ? { contact: prefill.contact } : {}),
      },
      theme: { color: '#166534' },
    };

    try {
      const instance = new Razorpay(options);
      if (typeof instance.on === 'function') {
        instance.on('payment.failed', (response) => {
          const reason =
            response?.error?.description ||
            'Razorpay reported that the payment failed.';
          finish(
            reject,
            makeError(
              'PAYMENT_FAILED',
              `${reason} Nothing was charged and your subscription was not activated.`
            )
          );
        });
      }
      instance.open();
    } catch (e) {
      finish(
        reject,
        makeError(
          'RAZORPAY_OPEN_FAILED',
          e?.message ||
            'Could not open Razorpay Checkout. Nothing was charged.'
        )
      );
    }
  });
}

function describePaymentError(error) {
  const code = error?.code;
  if (code === 'PAYMENT_NOT_CONFIGURED') {
    return 'Online payment is not configured on the server yet. Your subscription is saved as PENDING and nothing was charged.';
  }
  if (code === 'PAYMENT_CANCELLED') {
    return 'Payment was cancelled. Nothing was charged — your subscription stays PENDING and you can pay later.';
  }
  if (code === 'RAZORPAY_WEB_ONLY') {
    return 'Razorpay Checkout is only available in the web app in this build. Your subscription is saved as PENDING and nothing was charged.';
  }
  return (
    error?.message ||
    'Payment could not be completed. Nothing was charged and your subscription was not activated.'
  );
}

module.exports = {
  CHECKOUT_SCRIPT_URL,
  loadRazorpayCheckout,
  openRazorpayCheckout,
  describePaymentError,
  makeError,
};
