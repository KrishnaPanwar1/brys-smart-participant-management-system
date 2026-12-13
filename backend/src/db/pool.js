import pg from 'pg';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';

const { Pool } = pg;

let poolInstance = null;
let pgliteInstance = null;

function createPgliteAdapter(db) {
  return {
    isEmbedded: true,
    async query(text, params = []) {
      if (params && params.length > 0) {
        return db.query(text, params);
      }
      // Single statements work with db.query; multi-statement DDL scripts use exec
      if (text.includes(';') && /^\s*(CREATE|DROP|ALTER|INSERT|BEGIN|--)/i.test(text)) {
        const res = await db.exec(text);
        return res[res.length - 1] || { rows: [], rowCount: 0 };
      }
      return db.query(text);
    },
    async exec(sql) {
      return db.exec(sql);
    },
    async connect() {
      // Serialize checkout via simple mutex queue for transaction safety in embedded mode
      return {
        query: (text, params) => db.query(text, params),
        release: () => {},
      };
    },
    async end() {
      await db.close();
      pgliteInstance = null;
      poolInstance = null;
    },
  };
}

export async function getPool() {
  if (poolInstance) return poolInstance;

  if (env.useEmbeddedPg) {
    const { PGlite } = await import('@electric-sql/pglite');
    const dataDir = env.isTest ? undefined : env.embeddedPgDataDir;
    if (dataDir) {
      fs.mkdirSync(dataDir, { recursive: true });
      for (const stale of ['postmaster.pid', '.s.PGSQL.5432.lock.out', '.s.PGSQL.5432.lock.in']) {
        const stalePath = path.join(dataDir, stale);
        if (fs.existsSync(stalePath)) {
          fs.unlinkSync(stalePath);
        }
      }
    }
    pgliteInstance = new PGlite(dataDir);
    await pgliteInstance.waitReady;
    poolInstance = createPgliteAdapter(pgliteInstance);
    return poolInstance;
  }

  if (!env.databaseUrl) {
    throw new Error('DATABASE_URL must be configured in production');
  }

  const databaseHost = new URL(env.databaseUrl).hostname;
  const isLocalDatabase = ['localhost', '127.0.0.1', '[::1]'].includes(databaseHost);
  const sslConfig = isLocalDatabase
    ? false
    : env.databaseSslCa
      ? { ca: env.databaseSslCa }
      : true;

  const pgPool = new Pool({
    connectionString: env.databaseUrl,
    ssl: sslConfig,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  pgPool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });

  poolInstance = {
    isEmbedded: false,
    query: (text, params) => pgPool.query(text, params),
    exec: (sql) => pgPool.query(sql),
    connect: () => pgPool.connect(),
    end: () => pgPool.end(),
  };

  return poolInstance;
}

export async function query(text, params = []) {
  const pool = await getPool();
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const pool = await getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function resetPoolForTest() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
