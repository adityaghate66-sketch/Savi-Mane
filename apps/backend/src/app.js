const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { createHealthRouter } = require('./routes/healthRoutes');
const { createCatalogRouter } = require('./routes/catalogRoutes');
const { createMeRouter } = require('./routes/meRoutes');
const {
  createSubscriptionRouter,
  createOrderRouter,
  createPaymentRouter,
  createNotificationRouter,
  createReviewRouter,
} = require('./routes/subscriptionRoutes');
const { createAdminRouter } = require('./routes/adminRoutes');
const { createDeliveryRouter } = require('./routes/deliveryRoutes');
const { createRateLimiter } = require('./middleware/rateLimit');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

/**
 * Builds the Express app with explicit dependencies (dbPool, verifier, config)
 * so integration tests exercise the exact production app against a separate
 * `savimane_test` database and real Auth Emulator tokens.
 */
function createApp({ config, dbPool, verifier }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: config.corsOrigins === '*' ? true : config.corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  // Capture the exact raw request bytes (needed for Razorpay webhook HMAC).
  app.use(
    express.json({
      limit: '100kb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Basic abuse protection. In-memory (per process) is intentional here so the
  // app runs without Redis; it protects auth/payment endpoints from bursts.
  const generalLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 1200 });
  app.use('/api', generalLimiter);
  const paymentLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 120 });

  app.use('/api/health', createHealthRouter({ dbPool, verifier }));
  app.use('/api', createCatalogRouter({ dbPool }));
  app.use('/api/me', createMeRouter({ dbPool, verifier, config }));
  app.use('/api/subscriptions', createSubscriptionRouter({ dbPool, verifier }));
  app.use('/api/orders', createOrderRouter({ dbPool, verifier }));
  app.use('/api/payments', paymentLimiter, createPaymentRouter({ dbPool, verifier, config }));
  app.use('/api/notifications', createNotificationRouter({ dbPool, verifier }));
  app.use('/api/reviews', createReviewRouter({ dbPool, verifier }));
  app.use('/api/admin', createAdminRouter({ dbPool, verifier, config }));
  app.use('/api/delivery', createDeliveryRouter({ dbPool, verifier }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
