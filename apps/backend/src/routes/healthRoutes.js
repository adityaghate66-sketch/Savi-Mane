const express = require('express');

function createHealthRouter({ dbPool, verifier }) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      // Real database round-trip — never report healthy if Postgres is down.
      await dbPool.query('SELECT 1 AS ok');
      res.json({
        ok: true,
        service: 'savimane-backend',
        stage: 3,
        database: 'connected',
        authMode: verifier.mode,
        firebaseProjectId: verifier.projectId,
        time: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createHealthRouter };
