import { Platform } from 'react-native';
import * as paymentService from './paymentService';
import {
  openRazorpayCheckout,
  makeError,
} from './razorpayCheckout';

/**
 * Pays for an existing PENDING subscription:
 *  1. Ask the backend to create a Razorpay order (amount comes from the DB).
 *  2. Open the real Razorpay web Checkout and wait for the signed response.
 *  3. Send the signature to the backend, which verifies it AND independently
 *     confirms capture with Razorpay before activating the subscription.
 */
export async function payForSubscription({ subscription, prefill }) {
  if (!subscription?.id) {
    throw makeError('INVALID_SUBSCRIPTION', 'Choose a pending subscription to pay for.');
  }
  if (Platform.OS !== 'web') {
    throw makeError(
      'RAZORPAY_WEB_ONLY',
      'Razorpay Checkout is only available in the web app in this build. Nothing was charged; your subscription stays PENDING.'
    );
  }

  const order = await paymentService.createPaymentOrder(subscription.id);
  const response = await openRazorpayCheckout({
    keyId: order.keyId,
    amount: order.amount,
    currency: order.currency || 'INR',
    orderId: order.razorpayOrderId,
    name: 'SaviMane',
    description: `Subscription${subscription.planName ? ` · ${subscription.planName}` : ''}`,
    prefill,
  });

  const verification = await paymentService.verifyPayment({
    razorpayOrderId: order.razorpayOrderId,
    razorpayPaymentId: response.razorpay_payment_id,
    razorpaySignature: response.razorpay_signature,
  });

  return { order, verification };
}
