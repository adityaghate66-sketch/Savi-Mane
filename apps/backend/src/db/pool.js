const { Pool, types } = require('pg');

// Keep PostgreSQL DATE columns (OID 1082) as plain `YYYY-MM-DD` strings instead
// of JS Date objects, which shift time zones and break date-only logic.
types.setTypeParser(1082, (value) => value);

/**
 * Creates a PostgreSQL connection pool from config.
 * `pg` returns NUMERIC columns as strings by design (to avoid float precision
 * loss on money); our model mappers explicitly convert them with Number().
 */
function createPool(config) {
  return new Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}

module.exports = { createPool };
