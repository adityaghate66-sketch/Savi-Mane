const express = require('express');
const {
  createRequireAuth,
  createRequireActiveUser,
} = require('../middleware/authMiddleware');
const subService = require('../services/subscriptionService');
const orderService = require('../services/orderService');
const paymentService = require('../services/paymentService');
const ratingService = require('../services/ratingService');
const notificationService = require('../services/notificationService');
const { HttpError } = require('../utils/httpError');

function createSubscriptionRouter({ dbPool, verifier }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);
  const requireActiveUser = createRequireActiveUser(dbPool);
  router.use(requireAuth, requireActiveUser);

  router.get('/', async (req, res, next) => {
    try { res.json({ subscriptions: await subService.listSubscriptions(dbPool, req.auth) }); } catch (e) { next(e); }
  });
  router.post('/', async (req, res, next) => {
    try {
      const sub = await subService.createSubscription(dbPool, req.auth, req.body || {});
      res.status(201).json({ subscription: sub });
    } catch (e) { next(e); }
  });
  router.get('/:id', async (req, res, next) => {
    try { res.json({ subscription: await subService.getSubscription(dbPool, req.auth, req.params.id) }); } catch (e) { next(e); }
  });
  router.post('/:id/cancel', async (req, res, next) => {
    try { res.json({ subscription: await subService.cancelSubscription(dbPool, req.auth, req.params.id) }); } catch (e) { next(e); }
  });
  router.post('/:id/renew', async (req, res, next) => {
    try { res.status(201).json({ subscription: await subService.renewSubscription(dbPool, req.auth, req.params.id) }); } catch (e) { next(e); }
  });
  return router;
}

function createOrderRouter({ dbPool, verifier }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);
  const requireActiveUser = createRequireActiveUser(dbPool);
  router.use(requireAuth, requireActiveUser);

  router.get('/', async (req, res, next) => {
    try { res.json({ orders: await orderService.listUserOrders(dbPool, req.auth, { date: req.query.date }) }); } catch (e) { next(e); }
  });
  router.get('/:id', async (req, res, next) => {
    try { res.json({ order: await orderService.getOrder(dbPool, req.auth, req.params.id) }); } catch (e) { next(e); }
  });
  router.get('/:id/tracking', async (req, res, next) => {
    try {
      await orderService.getOrder(dbPool, req.auth, req.params.id);
      res.json({ tracking: await orderService.getTracking(dbPool, req.params.id) });
    } catch (e) { next(e); }
  });
  router.post('/:id/rate', async (req, res, next) => {
    try {
      const rating = await ratingService.rateOrder(dbPool, req.auth, req.params.id, req.body || {});
      res.status(201).json({ rating });
    } catch (e) { next(e); }
  });
  return router;
}

function createPaymentRouter({ dbPool, verifier }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);
  const requireActiveUser = createRequireActiveUser(dbPool);

  // Webhook is public (no auth) and authenticated with the provider HMAC
  // signature computed over the EXACT raw request body.
  router.post('/webhook', async (req, res, next) => {
    try {
      const result = await paymentService.handleWebhook(dbPool, {
        rawBody: req.rawBody,
        body: req.body,
        signature: req.headers['x-razorpay-signature'],
      });
      res.json(result);
    } catch (e) { next(e); }
  });

  router.use(requireAuth, requireActiveUser);
  router.get('/', async (req, res, next) => {
    try { res.json({ payments: await paymentService.listPayments(dbPool, req.auth) }); } catch (e) { next(e); }
  });
  router.post('/create-order', async (req, res, next) => {
    try {
      const result = await paymentService.createPaymentOrder(dbPool, req.auth, req.body || {});
      res.status(201).json(result);
    } catch (e) { next(e); }
  });
  router.post('/verify', async (req, res, next) => {
    try {
      const result = await paymentService.verifyPayment(dbPool, req.auth, req.body || {});
      res.json(result);
    } catch (e) { next(e); }
  });
  return router;
}

function createNotificationRouter({ dbPool, verifier }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);
  const requireActiveUser = createRequireActiveUser(dbPool);
  router.use(requireAuth, requireActiveUser);

  router.get('/', async (req, res, next) => {
    try { res.json({ notifications: await notificationService.listNotifications(dbPool, req.auth) }); } catch (e) { next(e); }
  });
  router.post('/:id/read', async (req, res, next) => {
    try { res.json(await notificationService.markRead(dbPool, req.auth, req.params.id)); } catch (e) { next(e); }
  });
  return router;
}

function createReviewRouter({ dbPool, verifier }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);
  const requireActiveUser = createRequireActiveUser(dbPool);

  router.get('/', async (req, res, next) => {
    try { res.json({ reviews: await ratingService.listReviews(dbPool, { foodItemId: req.query.foodItemId }) }); } catch (e) { next(e); }
  });
  router.post('/', requireAuth, requireActiveUser, async (req, res, next) => {
    try {
      const review = await ratingService.createReview(dbPool, req.auth, req.body || {});
      res.status(201).json({ review });
    } catch (e) { next(e); }
  });
  return router;
}

module.exports = {
  createSubscriptionRouter,
  createOrderRouter,
  createPaymentRouter,
  createNotificationRouter,
  createReviewRouter,
};
