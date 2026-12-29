const path = require('node:path');
const dotenv = require('dotenv');

// Load apps/backend/.env if present (never overrides variables already in env).
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEFAULT_LOCAL_DATABASE_URL =
  'postgres://savimane:savimane_local_dev@127.0.0.1:5433/savimane';

/**
 * Pure config resolver (unit-testable without touching process.env).
 * Refuses unsafe combinations (e.g. NODE_ENV=production with emulator tokens).
 */
function resolveConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const authMode = env.FIREBASE_AUTH_MODE === 'live' ? 'live' : 'emulator';
  const port = Number(env.PORT || 4000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: "${env.PORT}"`);
  }

  const firebaseProjectId =
    env.FIREBASE_PROJECT_ID ||
    (authMode === 'emulator' ? 'demo-savimane' : '');

  const authEmulatorHost =
    env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';

  if (nodeEnv === 'production' && authMode !== 'live') {
    throw new Error(
      'Refusing to start: FIREBASE_AUTH_MODE must be "live" when NODE_ENV=production. Emulator tokens are never accepted in production.'
    );
  }

  if (authMode === 'live' && (!firebaseProjectId || firebaseProjectId.startsWith('demo-'))) {
    throw new Error(
      'Refusing to start in live mode without a real (non-"demo-") FIREBASE_PROJECT_ID.'
    );
  }

  const supportTicketHourlyLimit = Number(env.SUPPORT_TICKET_HOURLY_LIMIT || 10);
  const databaseUrl = env.DATABASE_URL || DEFAULT_LOCAL_DATABASE_URL;
  const requiresSslFromUrl = /[?&]sslmode=(require|verify-ca|verify-full)(?:&|$)/i.test(
    databaseUrl
  );

  return {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port,
    host: env.HOST || '127.0.0.1',
    databaseUrl,
    databaseUnpooledUrl: env.DATABASE_URL_UNPOOLED || databaseUrl,
    databaseSsl: env.DATABASE_SSL === 'true' || requiresSslFromUrl,
    authMode,
    firebaseProjectId,
    authEmulatorHost,
    firebaseServiceAccountPath: env.FIREBASE_SERVICE_ACCOUNT_PATH || '',
    supportTicketHourlyLimit:
      Number.isInteger(supportTicketHourlyLimit) && supportTicketHourlyLimit > 0
        ? supportTicketHourlyLimit
        : 10,
    corsOrigins:
      env.CORS_ORIGINS && env.CORS_ORIGINS.trim() !== '*'
        ? env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
        : '*',
  };
}

module.exports = { resolveConfig, DEFAULT_LOCAL_DATABASE_URL };
