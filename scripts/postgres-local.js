#!/usr/bin/env node
/**
 * SaviMane — Project-local PostgreSQL manager (macOS / Linux, no Docker needed).
 *
 * Why a separate instance on port 5433?
 * Many developer machines already run Postgres on 5432 (Homebrew services,
 * Postgres.app, EDB installer). SaviMane starts its OWN isolated PostgreSQL
 * cluster on 127.0.0.1:5433 with data stored OUTSIDE the git repo in:
 *   ~/.savimane/pgdata
 *
 * Databases created:
 *   - savimane       (local development — used by `npm run backend:start`)
 *   - savimane_test  (automated integration tests — safe to wipe/reseed)
 *
 * Usage:
 *   node scripts/postgres-local.js start    # init if needed + start + create DBs/role
 *   node scripts/postgres-local.js stop     # stop this instance only
 *   node scripts/postgres-local.js status   # print status + connection info
 *   node scripts/postgres-local.js reset    # DROP + recreate savimane (local DB ONLY)
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const PG_PORT = Number(process.env.SAVIMANE_PG_PORT || 5433);
const PG_HOST = '127.0.0.1';
const SAVIMANE_HOME = path.join(os.homedir(), '.savimane');
const PGDATA = process.env.SAVIMANE_PGDATA || path.join(SAVIMANE_HOME, 'pgdata');
const LOG_FILE = path.join(SAVIMANE_HOME, 'postgres.log');
const SOCKET_DIR = '/tmp';

const SUPERUSER = os.userInfo().username;
// Local-only development passwords (never used in production, not real secrets).
const LOCAL_DB_PASSWORD = 'savimane_local_dev';
const APP_DB_USER = 'savimane';
const DEV_DB_NAME = 'savimane';
const TEST_DB_NAME = 'savimane_test';

function findPgBinDir() {
  if (process.env.SAVIMANE_PG_BIN_DIR) {
    return process.env.SAVIMANE_PG_BIN_DIR;
  }
  const candidates = [
    '/opt/homebrew/opt/postgresql@17/bin',
    '/usr/local/opt/postgresql@17/bin',
    '/opt/homebrew/opt/postgresql@16/bin',
    '/usr/local/opt/postgresql@16/bin',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'postgres')) && fs.existsSync(path.join(dir, 'initdb'))) {
      return dir;
    }
  }
  // Fallback: ask pg_config on PATH (must be PostgreSQL >= 14, matching server & client).
  const pgConfig = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8' });
  if (pgConfig.status === 0) {
    const dir = pgConfig.stdout.trim();
    if (fs.existsSync(path.join(dir, 'postgres'))) {
      return dir;
    }
  }
  throw new Error(
    'Could not find PostgreSQL server binaries (initdb/postgres/pg_ctl).\n' +
      'Install PostgreSQL 17 with Homebrew:  brew install postgresql@17\n' +
      'Or set SAVIMANE_PG_BIN_DIR=/path/to/postgres/bin in your environment.'
  );
}

const BIN_DIR = findPgBinDir();
const bin = (name) => path.join(BIN_DIR, name);

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: 'utf8',
    stdio: options.stdio || 'pipe',
    env: { ...process.env, ...(options.env || {}) },
  });
}

function isDataDirInitialized() {
  return fs.existsSync(path.join(PGDATA, 'PG_VERSION'));
}

function isRunning() {
  if (!isDataDirInitialized()) return false;
  const res = spawnSync(bin('pg_ctl'), ['-D', PGDATA, 'status'], { stdio: 'ignore' });
  return res.status === 0;
}

function runPsql({ db = 'postgres', sql, user = SUPERUSER, password = LOCAL_DB_PASSWORD }) {
  return run(
    bin('psql'),
    [
      '-h', PG_HOST,
      '-p', String(PG_PORT),
      '-U', user,
      '-d', db,
      '-v', 'ON_ERROR_STOP=1',
      '-tAc', sql,
    ],
    { env: { PGPASSWORD: password } }
  ).trim();
}

function databaseExists(dbName) {
  const out = runPsql({
    sql: `SELECT 1 FROM pg_database WHERE datname = '${dbName}'`,
  });
  return out === '1';
}

function ensureRoleAndDatabases() {
  runPsql({
    sql:
      `DO $$ BEGIN ` +
      `IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${APP_DB_USER}') THEN ` +
      `CREATE ROLE ${APP_DB_USER} LOGIN PASSWORD '${LOCAL_DB_PASSWORD}'; ` +
      `ELSE ALTER ROLE ${APP_DB_USER} WITH LOGIN PASSWORD '${LOCAL_DB_PASSWORD}'; END IF; END $$;`,
  });

  for (const dbName of [DEV_DB_NAME, TEST_DB_NAME]) {
    if (!databaseExists(dbName)) {
      runPsql({
        sql: `CREATE DATABASE ${dbName} OWNER ${APP_DB_USER} ENCODING 'UTF8'`,
      });
      console.log(`Created database: ${dbName} (owner: ${APP_DB_USER})`);
    } else {
      runPsql({ sql: `ALTER DATABASE ${dbName} OWNER TO ${APP_DB_USER}` });
    }
  }
}

function initClusterIfNeeded() {
  if (isDataDirInitialized()) return;
  fs.mkdirSync(SAVIMANE_HOME, { recursive: true });
  const pwFile = path.join(SAVIMANE_HOME, `.initdb-pw-${process.pid}.txt`);
  fs.writeFileSync(pwFile, `${LOCAL_DB_PASSWORD}\n`, { mode: 0o600 });
  try {
    console.log(`Initializing new PostgreSQL cluster in ${PGDATA} ...`);
    run(bin('initdb'), [
      '-D', PGDATA,
      '-U', SUPERUSER,
      '--encoding=UTF8',
      '--locale=C',
      '--auth-local=trust',
      '--auth-host=scram-sha-256',
      `--pwfile=${pwFile}`,
    ], { stdio: 'inherit' });
  } finally {
    fs.rmSync(pwFile, { force: true });
  }
}

function start() {
  fs.mkdirSync(SAVIMANE_HOME, { recursive: true });
  initClusterIfNeeded();
  if (isRunning()) {
    console.log(`SaviMane PostgreSQL is already running on ${PG_HOST}:${PG_PORT}`);
  } else {
    // `pg_ctl -w start` exits non-zero if port 5433 is already taken by another server.
    run(bin('pg_ctl'), [
      '-D', PGDATA,
      '-l', LOG_FILE,
      '-o', `-p ${PG_PORT} -k ${SOCKET_DIR} -h ${PG_HOST} -c listen_addresses=${PG_HOST}`,
      '-w',
      'start',
    ], { stdio: 'inherit' });
    console.log(`Started SaviMane PostgreSQL on ${PG_HOST}:${PG_PORT}`);
  }
  ensureRoleAndDatabases();
  printStatus();
}

function stop() {
  if (!isDataDirInitialized() || !isRunning()) {
    console.log('SaviMane PostgreSQL is not running.');
    return;
  }
  run(bin('pg_ctl'), ['-D', PGDATA, '-m', 'fast', '-w', 'stop'], { stdio: 'inherit' });
  console.log('Stopped SaviMane PostgreSQL.');
}

function connectionString(dbName = DEV_DB_NAME) {
  return `postgres://${APP_DB_USER}:${LOCAL_DB_PASSWORD}@${PG_HOST}:${PG_PORT}/${dbName}`;
}

function printStatus() {
  const running = isRunning();
  console.log(`PostgreSQL binaries : ${BIN_DIR}`);
  console.log(`Data directory      : ${PGDATA} (outside git repo)`);
  console.log(`Status              : ${running ? 'RUNNING' : 'STOPPED'} on ${PG_HOST}:${PG_PORT}`);
  if (running) {
    const version = runPsql({ sql: 'SHOW server_version' });
    console.log(`Server version      : PostgreSQL ${version}`);
  }
  console.log(`DATABASE_URL (dev)  : ${connectionString(DEV_DB_NAME)}`);
  console.log(`Test database URL   : ${connectionString(TEST_DB_NAME)}`);
  console.log(
    `Open SQL shell      : psql "${connectionString(DEV_DB_NAME)}"`
  );
}

function resetDevDb() {
  // Hard safety guard: never drop anything except the local `savimane` dev DB on our own port.
  if (PG_HOST !== '127.0.0.1' || PG_PORT === 5432 || !isRunning()) {
    throw new Error(
      `Refusing reset: SaviMane local Postgres on port ${PG_PORT} (non-5432) must be running on 127.0.0.1.`
    );
  }
  runPsql({ sql: `DROP DATABASE IF EXISTS ${DEV_DB_NAME} WITH (FORCE)` });
  runPsql({ sql: `CREATE DATABASE ${DEV_DB_NAME} OWNER ${APP_DB_USER} ENCODING 'UTF8'` });
  console.log(`Reset database "${DEV_DB_NAME}". Run npm run backend:setup to migrate + seed.`);
}

const command = process.argv[2] || 'status';
try {
  if (command === 'start') start();
  else if (command === 'stop') stop();
  else if (command === 'status') printStatus();
  else if (command === 'reset') resetDevDb();
  else {
    console.error(`Unknown command "${command}". Use start | stop | status | reset.`);
    process.exit(1);
  }
} catch (error) {
  console.error(`postgres-local ${command} failed:`);
  console.error(error.stderr || error.message || error);
  process.exit(1);
}
