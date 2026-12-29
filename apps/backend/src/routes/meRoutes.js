const express = require('express');
const { HttpError } = require('../utils/httpError');
const {
  createRequireAuth,
  createRequireActiveUser,
} = require('../middleware/authMiddleware');
const {
  validateProfilePatch,
  validateAddressInput,
  validateSupportTicketInput,
  validateBootstrapInput,
  isValidFoodId,
} = require('../services/validators');
const userService = require('../services/userService');

function createMeRouter({ dbPool, verifier, config }) {
  const router = express.Router();
  const requireAuth = createRequireAuth(verifier);

  // Every /api/me route below requires a verified Firebase ID token. Disabled
  // accounts are blocked here; a missing row is allowed so first login can
  // bootstrap the account.
  router.use(requireAuth, createRequireActiveUser(dbPool, { allowMissing: true }));

  // GET /api/me -> profile + addresses + favorites + support tickets in one call.
  router.get('/', async (req, res, next) => {
    try {
      const snapshot = await userService.getAccount(dbPool, req.auth);
      res.json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/me/bootstrap -> one-time guest merge on first login, else pull.
  router.post('/bootstrap', async (req, res, next) => {
    try {
      const mergeInput = validateBootstrapInput(req.body);
      const snapshot = await userService.bootstrapAccount(dbPool, req.auth, mergeInput);
      res.status(snapshot.isNewUser ? 201 : 200).json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/me -> whitelisted profile + dietary preference fields.
  router.patch('/', async (req, res, next) => {
    try {
      const patch = validateProfilePatch(req.body);
      const user = await userService.updateProfile(dbPool, req.auth, patch);
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  // ── Addresses (always scoped to req.auth.uid from verified token) ─────────
  router.get('/addresses', async (req, res, next) => {
    try {
      const addresses = await userService.listUserAddresses(dbPool, req.auth);
      res.json({ addresses });
    } catch (err) {
      next(err);
    }
  });

  router.post('/addresses', async (req, res, next) => {
    try {
      const input = validateAddressInput(req.body);
      const result = await userService.createAddress(dbPool, req.auth, input);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/addresses/:addressId', async (req, res, next) => {
    try {
      const input = validateAddressInput(req.body, { partial: true });
      const result = await userService.updateAddress(
        dbPool,
        req.auth,
        req.params.addressId,
        input
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/addresses/:addressId', async (req, res, next) => {
    try {
      const result = await userService.deleteAddress(
        dbPool,
        req.auth,
        req.params.addressId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/addresses/:addressId/select', async (req, res, next) => {
    try {
      const result = await userService.selectAddress(
        dbPool,
        req.auth,
        req.params.addressId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Favorites ────────────────────────────────────────────────────────────
  router.get('/favorites', async (req, res, next) => {
    try {
      const foodIds = await userService.listFavoriteIds(dbPool, req.auth);
      res.json({ foodIds });
    } catch (err) {
      next(err);
    }
  });

  router.post('/favorites/merge', async (req, res, next) => {
    try {
      const foodIds = Array.isArray(req.body?.foodIds) ? req.body.foodIds : [];
      const merged = await userService.mergeFavorites(dbPool, req.auth, foodIds);
      res.json({ foodIds: merged });
    } catch (err) {
      next(err);
    }
  });

  router.put('/favorites/:foodId', async (req, res, next) => {
    try {
      if (!isValidFoodId(req.params.foodId)) {
        throw new HttpError(404, 'FOOD_NOT_FOUND', 'Dish not found.');
      }
      const foodIds = await userService.addFavorite(dbPool, req.auth, req.params.foodId);
      res.json({ foodIds });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/favorites/:foodId', async (req, res, next) => {
    try {
      const foodIds = await userService.removeFavorite(dbPool, req.auth, req.params.foodId);
      res.json({ foodIds });
    } catch (err) {
      next(err);
    }
  });

  // ── Support tickets (persisted in PostgreSQL, rate-limited in PostgreSQL) ──
  router.get('/support-tickets', async (req, res, next) => {
    try {
      const tickets = await userService.listSupportTickets(dbPool, req.auth);
      res.json({ tickets });
    } catch (err) {
      next(err);
    }
  });

  router.post('/support-tickets', async (req, res, next) => {
    try {
      const input = validateSupportTicketInput(req.body);
      const ticket = await userService.createSupportTicket(
        dbPool,
        req.auth,
        input,
        config.supportTicketHourlyLimit
      );
      res.status(201).json({ ticket });
    } catch (err) {
      next(err);
    }
  });

  // ── FCM token registration (device push token) ────────────────────────────
  router.post('/fcm-token', async (req, res, next) => {
    try {
      const raw = req.body?.token;
      if (typeof raw !== 'string' || raw.trim().length < 20 || raw.trim().length > 4096) {
        throw new HttpError(400, 'INVALID_FCM_TOKEN', 'A valid device push token is required.');
      }
      const token = raw.trim();
      const dbRes = await dbPool.query(
        'UPDATE users SET fcm_token = $1, updated_at = NOW() WHERE firebase_uid = $2 RETURNING firebase_uid',
        [token, req.auth.uid]
      );
      if (dbRes.rowCount === 0) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found. Bootstrap first.');
      res.json({ success: true });
    } catch (e) { next(e); }
  });

  router.delete('/fcm-token', async (req, res, next) => {
    try {
      await dbPool.query(
        'UPDATE users SET fcm_token = NULL, updated_at = NOW() WHERE firebase_uid = $1',
        [req.auth.uid]
      );
      res.json({ success: true });
    } catch (e) { next(e); }
  });

  return router;
}

module.exports = { createMeRouter };
