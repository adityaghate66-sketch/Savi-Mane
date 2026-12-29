const express = require('express');
const { createRequireAuth } = require('../middleware/authMiddleware');
const deliveryService = require('../services/deliveryService');
const orderService = require('../services/orderService');

function createDeliveryRouter({ dbPool, verifier }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);
  router.use(requireAuth);

  // Every route resolves staff identity from the verified Firebase token and
  // requires an active row in delivery_staff.
  router.use(async (req, res, next) => {
    try {
      req.staff = await deliveryService.getStaffForAuth(dbPool, req.auth);
      next();
    } catch (e) { next(e); }
  });

  router.get('/me', (req, res) => {
    const s = req.staff;
    res.json({
      staff: {
        id: s.id,
        uid: s.firebase_uid,
        name: s.name,
        phone: s.phone_e164,
        email: s.email || '',
        vehicleType: s.vehicle_type,
      },
    });
  });

  router.get('/assignments', async (req, res, next) => {
    try {
      const scope = req.query.scope;
      const assignments = await deliveryService.listAssignments(dbPool, {
        staffId: req.staff.id,
        status: req.query.status,
        date: req.query.date,
        activeOnly: scope === 'active',
        historyOnly: scope === 'history',
      });
      res.json({ assignments });
    } catch (e) { next(e); }
  });

  router.get('/assignments/:id', async (req, res, next) => {
    try {
      const assignment = await deliveryService.getAssignment(dbPool, req.params.id, { staffId: req.staff.id });
      res.json({ assignment });
    } catch (e) { next(e); }
  });

  router.patch('/assignments/:id/status', async (req, res, next) => {
    try {
      const assignment = await deliveryService.updateAssignmentStatus(
        dbPool,
        req.params.id,
        req.auth,
        req.body || {},
        { staffId: req.staff.id }
      );
      res.json({ assignment });
    } catch (e) { next(e); }
  });

  router.post('/assignments/:id/location', async (req, res, next) => {
    try {
      const result = await deliveryService.appendLocation(
        dbPool,
        req.params.id,
        req.auth,
        req.body || {},
        { staffId: req.staff.id }
      );
      res.status(201).json(result);
    } catch (e) { next(e); }
  });

  router.get('/assignments/:id/tracking', async (req, res, next) => {
    try {
      const assignment = await deliveryService.getAssignment(dbPool, req.params.id, { staffId: req.staff.id });
      res.json({ tracking: await orderService.getTracking(dbPool, assignment.orderId) });
    } catch (e) { next(e); }
  });

  return router;
}

module.exports = { createDeliveryRouter };
