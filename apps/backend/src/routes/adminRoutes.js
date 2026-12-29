const express = require('express');
const { createRequireAuth } = require('../middleware/authMiddleware');
const adminService = require('../services/adminService');
const orderService = require('../services/orderService');
const deliveryService = require('../services/deliveryService');
const paymentService = require('../services/paymentService');
const notificationService = require('../services/notificationService');
const subscriptionService = require('../services/subscriptionService');
const orderWorker = require('../workers/orderWorker');
const { createCloudinaryUploadSignature } = require('../services/uploadService');

function createAdminRouter({ dbPool, verifier, config }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);

  // All admin routes require auth + an active row in the `admins` table.
  router.use(requireAuth);
  router.use(async (req, res, next) => {
    try {
      req.admin = await adminService.assertAdmin(dbPool, req.auth);
      next();
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', (req, res) => {
    res.json({ admin: adminService.mapAdmin(req.admin) });
  });

  router.get('/analytics', async (req, res, next) => {
    try {
      res.json({ analytics: await adminService.getAnalytics(dbPool) });
    } catch (e) { next(e); }
  });

  // ── Customers ────────────────────────────────────────────────────────────
  router.get('/customers', async (req, res, next) => {
    try {
      res.json({ customers: await adminService.listCustomers(dbPool, { search: req.query.search }) });
    } catch (e) { next(e); }
  });
  router.get('/customers/:uid', async (req, res, next) => {
    try {
      res.json(await adminService.getCustomerDetail(dbPool, req.params.uid));
    } catch (e) { next(e); }
  });
  router.patch('/customers/:uid/active', async (req, res, next) => {
    try {
      const result = await adminService.setCustomerActive(dbPool, verifier, req.params.uid, req.body?.isActive);
      res.json(result);
    } catch (e) { next(e); }
  });

  // ── Plans ────────────────────────────────────────────────────────────────
  router.get('/plans', async (req, res, next) => {
    try { res.json({ plans: await adminService.listPlansAdmin(dbPool) }); } catch (e) { next(e); }
  });
  router.post('/plans', async (req, res, next) => {
    try { res.status(201).json({ plan: await adminService.createPlan(dbPool, req.body || {}) }); } catch (e) { next(e); }
  });
  router.patch('/plans/:id', async (req, res, next) => {
    try { res.json({ plan: await adminService.updatePlan(dbPool, req.params.id, req.body || {}) }); } catch (e) { next(e); }
  });
  router.delete('/plans/:id', async (req, res, next) => {
    try { res.json(await adminService.deactivatePlan(dbPool, req.params.id)); } catch (e) { next(e); }
  });

  // ── Food catalog ─────────────────────────────────────────────────────────
  router.get('/food', async (req, res, next) => {
    try { res.json({ food: await adminService.listFoodItemsAdmin(dbPool) }); } catch (e) { next(e); }
  });
  router.post('/food', async (req, res, next) => {
    try { res.status(201).json({ food: await adminService.createFoodItem(dbPool, req.body || {}) }); } catch (e) { next(e); }
  });
  router.patch('/food/:id', async (req, res, next) => {
    try { res.json({ food: await adminService.updateFoodItem(dbPool, req.params.id, req.body || {}) }); } catch (e) { next(e); }
  });
  router.delete('/food/:id', async (req, res, next) => {
    try { res.json(await adminService.deactivateFoodItem(dbPool, req.params.id)); } catch (e) { next(e); }
  });
  router.post('/uploads/cloudinary-signature', (req, res, next) => {
    try {
      res.json({ upload: createCloudinaryUploadSignature({ folder: req.body?.folder }) });
    } catch (e) { next(e); }
  });

  // ── Curated daily menus ──────────────────────────────────────────────────
  router.get('/menus', async (req, res, next) => {
    try {
      res.json({
        menus: await adminService.listDailyMenus(dbPool, { from: req.query.from, to: req.query.to }),
      });
    } catch (e) { next(e); }
  });
  router.get('/menus/:id', async (req, res, next) => {
    try { res.json({ menu: await adminService.getDailyMenuById(dbPool, req.params.id) }); } catch (e) { next(e); }
  });
  router.post('/menus', async (req, res, next) => {
    try {
      const { date, diet, cuisine, foodItemIds } = req.body || {};
      const menu = await adminService.createDailyMenu(
        dbPool,
        { date, diet, cuisine, foodItemIds },
        req.admin.firebase_uid
      );
      res.status(201).json({ menu });
    } catch (e) { next(e); }
  });
  router.patch('/menus/:id', async (req, res, next) => {
    try { res.json({ menu: await adminService.updateDailyMenu(dbPool, req.params.id, req.body || {}) }); } catch (e) { next(e); }
  });
  router.delete('/menus/:id', async (req, res, next) => {
    try { res.json(await adminService.deleteDailyMenu(dbPool, req.params.id)); } catch (e) { next(e); }
  });

  // ── Orders / dispatch ────────────────────────────────────────────────────
  router.get('/orders', async (req, res, next) => {
    try {
      const orders = await orderService.listOrdersAdmin(dbPool, {
        date: req.query.date,
        status: req.query.status,
        diet: req.query.diet,
        cuisine: req.query.cuisine,
        mealType: req.query.mealType,
      });
      res.json({ orders });
    } catch (e) { next(e); }
  });
  router.patch('/orders/:id/status', async (req, res, next) => {
    try {
      const order = await orderService.updateOrderStatus(dbPool, req.params.id, req.body?.status);
      res.json({ order });
    } catch (e) { next(e); }
  });
  router.post('/orders/:id/assign', async (req, res, next) => {
    try {
      const assignment = await deliveryService.assignDelivery(dbPool, {
        orderId: req.params.id,
        deliveryStaffId: req.body?.deliveryStaffId,
      });
      res.status(201).json({ assignment });
    } catch (e) { next(e); }
  });

  router.get('/assignments', async (req, res, next) => {
    try {
      const scope = req.query.scope;
      const assignments = await deliveryService.listAssignments(dbPool, {
        staffId: req.query.staffId,
        status: req.query.status,
        date: req.query.date,
        activeOnly: scope === 'active',
        historyOnly: scope === 'history',
      });
      res.json({ assignments });
    } catch (e) { next(e); }
  });

  // ── Delivery staff accounts ──────────────────────────────────────────────
  router.get('/delivery-staff', async (req, res, next) => {
    try { res.json({ staff: await adminService.listDeliveryStaff(dbPool) }); } catch (e) { next(e); }
  });
  router.post('/delivery-staff', async (req, res, next) => {
    try {
      res.status(201).json({ staff: await adminService.createDeliveryStaff(dbPool, verifier, req.body || {}) });
    } catch (e) { next(e); }
  });
  router.patch('/delivery-staff/:id', async (req, res, next) => {
    try {
      const staff = await adminService.setDeliveryStaffActive(dbPool, verifier, req.params.id, req.body?.isActive);
      res.json({ staff });
    } catch (e) { next(e); }
  });
  router.delete('/delivery-staff/:id', async (req, res, next) => {
    try {
      const staff = await adminService.deactivateDeliveryStaff(dbPool, verifier, req.params.id);
      res.json({ staff, success: true });
    } catch (e) { next(e); }
  });

  // ── Payments / refunds ───────────────────────────────────────────────────
  router.get('/payments', async (req, res, next) => {
    try {
      res.json({ payments: await adminService.listAdminPayments(dbPool, { status: req.query.status }) });
    } catch (e) { next(e); }
  });
  router.post('/payments/:id/refund', async (req, res, next) => {
    try {
      const result = await paymentService.refundPayment(dbPool, req.auth, req.params.id, {
        amount: req.body?.amount,
        notes: req.body?.notes,
      });
      res.json(result);
    } catch (e) { next(e); }
  });

  // ── Support tickets / feedback ───────────────────────────────────────────
  router.get('/support-tickets', async (req, res, next) => {
    try {
      res.json({ tickets: await adminService.listSupportTickets(dbPool, { status: req.query.status }) });
    } catch (e) { next(e); }
  });
  router.patch('/support-tickets/:id', async (req, res, next) => {
    try {
      const ticket = await adminService.updateSupportTicket(
        dbPool,
        req.params.id,
        { status: req.body?.status, response: req.body?.response },
        req.admin
      );
      res.json({ ticket });
    } catch (e) { next(e); }
  });

  router.get('/ratings', async (req, res, next) => {
    try { res.json({ ratings: await adminService.listRatingsAdmin(dbPool) }); } catch (e) { next(e); }
  });
  router.patch('/ratings/:id/response', async (req, res, next) => {
    try {
      res.json(await adminService.respondToRating(dbPool, req.params.id, req.body?.response, req.admin));
    } catch (e) { next(e); }
  });

  router.get('/reviews', async (req, res, next) => {
    try { res.json({ reviews: await adminService.listReviewsAdmin(dbPool) }); } catch (e) { next(e); }
  });
  router.patch('/reviews/:id/response', async (req, res, next) => {
    try {
      res.json(await adminService.respondToReview(dbPool, req.params.id, req.body?.response, req.admin));
    } catch (e) { next(e); }
  });

  // ── Notifications broadcast ──────────────────────────────────────────────
  router.get('/notifications', async (req, res, next) => {
    try { res.json({ notifications: await notificationService.listAdminBroadcasts(dbPool) }); } catch (e) { next(e); }
  });
  router.post('/notifications', async (req, res, next) => {
    try {
      const { audience, title, body, type } = req.body || {};
      const result = await notificationService.broadcastNotification(dbPool, {
        audience,
        title,
        body,
        type,
        createdBy: req.admin.firebase_uid,
      });
      res.status(201).json(result);
    } catch (e) { next(e); }
  });

  // ── Scheduled jobs (manual triggers for admins) ──────────────────────────
  router.post('/jobs/generate-orders', async (req, res, next) => {
    try {
      res.json(await subscriptionService.generateDailyOrders(dbPool, req.body?.date));
    } catch (e) { next(e); }
  });
  router.post('/jobs/expiry-reminders', async (req, res, next) => {
    try {
      res.json(await orderWorker.sendExpiryReminders(dbPool, req.body?.days));
    } catch (e) { next(e); }
  });
  router.post('/jobs/expire-subscriptions', async (req, res, next) => {
    try {
      res.json(await orderWorker.expireSubscriptions(dbPool, { today: req.body?.today }));
    } catch (e) { next(e); }
  });

  return router;
}

module.exports = { createAdminRouter };
