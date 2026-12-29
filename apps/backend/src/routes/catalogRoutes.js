const express = require('express');
const {
  getDailyMenu,
  getFoodById,
  getRelatedFood,
  listPlans,
  getPlanById,
} = require('../services/catalogService');

function createCatalogRouter({ dbPool }) {
  const router = express.Router();

  // Public menu endpoint — dietary + cuisine filtering happens on the server.
  router.get('/menu/daily', async (req, res, next) => {
    try {
      const menu = await getDailyMenu(dbPool, {
        offset: req.query.offset,
        diet: req.query.diet,
        cuisine: req.query.cuisine,
      });
      res.json(menu);
    } catch (err) {
      next(err);
    }
  });

  router.get('/food/:foodId', async (req, res, next) => {
    try {
      const item = await getFoodById(dbPool, req.params.foodId);
      res.json(item);
    } catch (err) {
      next(err);
    }
  });

  router.get('/food/:foodId/related', async (req, res, next) => {
    try {
      const related = await getRelatedFood(dbPool, {
        foodId: req.params.foodId,
        diet: req.query.diet,
        cuisine: req.query.cuisine,
      });
      res.json(related);
    } catch (err) {
      next(err);
    }
  });

  router.get('/plans', async (req, res, next) => {
    try {
      const plans = await listPlans(dbPool, {
        diet: req.query.diet,
        cuisine: req.query.cuisine,
      });
      res.json(plans);
    } catch (err) {
      next(err);
    }
  });

  router.get('/plans/:planId', async (req, res, next) => {
    try {
      const plan = await getPlanById(dbPool, req.params.planId);
      res.json(plan);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createCatalogRouter };
