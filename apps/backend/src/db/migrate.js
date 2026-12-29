const fs = require('node:fs');
const path = require('node:path');
const { resolveConfig } = require('../config/config');
const { createPool } = require('./pool');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/**
 * Simple, dependency-free SQL migration runner.
 * Each *.sql file in migrations/ runs once inside its own transaction and is
 * recorded in `schema_migrations`.
 */
async function runMigrations(dbPool) {
  await dbPool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied = [];
  for (const file of files) {
    const existing = await dbPool.query(
      'SELECT version FROM schema_migrations WHERE version = $1',
      [file]
    );
    if (existing.rowCount > 0) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await dbPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO schema_migrations (version) VALUES ($1)',
        [file]
      );
      await client.query('COMMIT');
      applied.push(file);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
  return applied;
}

module.exports = { runMigrations };

if (require.main === module) {
  const config = resolveConfig();
  // Prefer Neon's direct (unpooled) URL for DDL/migrations when provided.
  const dbPool = createPool({
    ...config,
    databaseUrl: config.databaseUnpooledUrl,
  });
  runMigrations(dbPool)
    .then((applied) => {
      console.log(
        applied.length
          ? `Applied migrations: ${applied.join(', ')}`
          : 'Database schema already up to date.'
      );
      return dbPool.end();
    })
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}
