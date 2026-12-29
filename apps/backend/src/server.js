const { resolveConfig } = require('./config/config');
const { createPool } = require('./db/pool');
const { createFirebaseVerifier } = require('./firebase/adminAuth');
const { createApp } = require('./app');
const realtimeService = require('./services/realtimeService');
const fcmService = require('./services/fcmService');
const orderWorker = require('./workers/orderWorker');

function startServer() {
  const config = resolveConfig();
  const dbPool = createPool(config);
  const verifier = createFirebaseVerifier(config);
  const app = createApp({ config, dbPool, verifier });

  // Attach Socket.IO to the same HTTP server.
  const http = require('node:http');
  const server = http.createServer(app);
  const { Server } = require('socket.io');
  const io = new Server(server, {
    cors: {
      origin: config.corsOrigins === '*' ? true : config.corsOrigins,
      methods: ['GET', 'POST'],
    },
  });
  realtimeService.setIo(io);
  fcmService.setApp(verifier.app || null);

  // Socket.IO auth: clients must present a valid Firebase ID token. Invalid
  // or missing tokens are rejected (no anonymous sockets).
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      if (!token || typeof token !== 'string') return next(new Error('UNAUTHORIZED'));
      const decoded = await verifier.verifyIdToken(token);
      const uid = decoded.uid || decoded.sub;
      if (!uid) return next(new Error('UNAUTHORIZED'));
      socket.data.uid = uid;
      socket.join(`user:${uid}`);
      return next();
    } catch (e) {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const respond = (ack, payload) => {
      if (typeof ack === 'function') ack(payload);
    };

    // A customer may join only their own order room; delivery staff may join
    // orders assigned to them; active admins may join any order.
    socket.on('join:order', async (orderId, ack) => {
      try {
        const { isValidUuid } = require('./services/validators');
        if (!isValidUuid(orderId)) return respond(ack, { ok: false, error: 'INVALID_ORDER' });
        const uid = socket.data.uid;
        const allowed = await dbPool.query(
          `SELECT 1 FROM orders o
           WHERE o.id = $1 AND (
             o.user_id = $2
             OR EXISTS (
               SELECT 1 FROM delivery_assignments da
               JOIN delivery_staff ds ON ds.id = da.delivery_staff_id
               WHERE da.order_id = o.id AND ds.firebase_uid = $2 AND ds.is_active = TRUE
             )
             OR EXISTS (
               SELECT 1 FROM admins a WHERE a.firebase_uid = $2 AND a.is_active = TRUE
             )
           ) LIMIT 1`,
          [orderId, uid]
        );
        if (allowed.rowCount === 0) return respond(ack, { ok: false, error: 'FORBIDDEN' });
        socket.join(`order:${orderId}`);
        return respond(ack, { ok: true });
      } catch (e) {
        return respond(ack, { ok: false, error: 'SERVER_ERROR' });
      }
    });
    socket.on('leave:order', (orderId) => {
      if (typeof orderId === 'string' && orderId) socket.leave(`order:${orderId}`);
    });
  });

  // Start BullMQ worker/scheduler only if Redis is available.
  orderWorker.startScheduler(dbPool, io, config).catch((e) => {
    console.warn('Redis/BullMQ scheduler not started:', e.message);
  });

  server.listen(config.port, config.host, () => {
    console.log(`SaviMane API listening at http://${config.host}:${config.port}/api`);
    console.log(
      `Firebase auth mode: ${verifier.mode} (project: ${verifier.projectId})`
    );
    console.log(`Database: ${config.databaseUrl.replace(/:[^:@]+@/, ':***@')}`);
  });

  async function shutdown(signal) {
    console.log(`Received ${signal}, shutting down SaviMane API...`);
    server.close(async () => {
      await dbPool.end();
      process.exit(0);
    });
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };