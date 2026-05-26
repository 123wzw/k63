const { Pool } = require('pg');

let pool = null;
const TENANT_PREFIX = 'tenant_';
const MAX_TENANT_ID_LENGTH = 63;
const QUERY_TIMEOUT_MS = 30000;

function createPool(config = {}) {
  if (pool) {
    return pool;
  }

  pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'postgres',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
    statement_timeout: QUERY_TIMEOUT_MS,
    ...config,
  });

  pool.on('error', (err) => {
    console.error('Unexpected error on idle client', err);
    process.exit(-1);
  });

  pool.on('acquire', () => {
    if (pool.totalCount > pool.max * 0.8) {
      console.warn(`High connection usage: ${pool.totalCount}/${pool.max}`);
    }
  });

  return pool;
}

function getPool() {
  if (!pool) {
    throw new Error('Database pool not initialized. Call createPool() first.');
  }
  return pool;
}

function isValidTenantId(tenantId) {
  if (!tenantId || typeof tenantId !== 'string') {
    return false;
  }
  if (tenantId.length === 0 || tenantId.length > MAX_TENANT_ID_LENGTH) {
    return false;
  }
  return /^[a-z][a-z0-9_]*$/.test(tenantId);
}

async function queryWithTenant(tenantId, text, params, options = {}) {
  if (!tenantId) {
    throw new Error('Tenant ID is required');
  }

  if (!isValidTenantId(tenantId)) {
    throw new Error('Invalid Tenant ID format');
  }

  const pool = getPool();
  const client = await pool.connect();

  let timeoutId = null;
  let queryCancelled = false;

  try {
    const timeoutMs = options.timeout || QUERY_TIMEOUT_MS;
    timeoutId = setTimeout(() => {
      queryCancelled = true;
      try {
        client.query('SELECT pg_cancel_backend($1)', [client.processID]);
      } catch (e) {
        console.warn('Failed to cancel query:', e.message);
      }
    }, timeoutMs);

    await client.query(
      `SELECT set_config('search_path', pg_catalog.quote_ident($1) || ', public', false)`,
      [TENANT_PREFIX + tenantId]
    );

    const result = await client.query(text, params);
    return result;
  } catch (err) {
    if (queryCancelled) {
      throw new Error(`Query timed out after ${options.timeout || QUERY_TIMEOUT_MS}ms`);
    }
    throw err;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
    try {
      await client.query('DISCARD ALL');
    } catch (e) {
      console.warn('Failed to reset session:', e.message);
    }
    client.release();
  }
}

async function query(text, params) {
  const pool = getPool();
  return pool.query(text, params);
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

function getPoolStats() {
  if (!pool) return null;
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
    max: pool.max,
  };
}

module.exports = {
  createPool,
  getPool,
  queryWithTenant,
  query,
  closePool,
  isValidTenantId,
  getPoolStats,
};
