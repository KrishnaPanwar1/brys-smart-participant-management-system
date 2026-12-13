import dotenv from 'dotenv';
import crypto from 'crypto';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

function requireInProd(name, devFallback) {
  const val = process.env[name];
  if (val && val.trim().length > 0) return val.trim();
  if (isProd) {
    throw new Error(`Missing required production environment variable: ${name}`);
  }
  return devFallback;
}

const devRandom = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  isTest,
  port: parseInt(process.env.PORT || '5000', 10),
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  trustProxy: process.env.TRUST_PROXY === 'true',

  databaseUrl: process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL || '',
  databaseSslCa: process.env.DATABASE_SSL_CA || '',
  useEmbeddedPg:
    process.env.USE_EMBEDDED_PG === 'true' ||
    (!process.env.SUPABASE_DATABASE_URL &&
      !process.env.DATABASE_URL &&
      !isProd),
  embeddedPgDataDir:
    process.env.EMBEDDED_PG_DATA_DIR ||
    path.join(os.tmpdir(), 'brys-control-centre-pgdata'),

  jwtAccessSecret: requireInProd(
    'JWT_ACCESS_SECRET',
    `dev_access_${devRandom}`
  ),
  jwtRefreshSecret: requireInProd(
    'JWT_REFRESH_SECRET',
    `dev_refresh_${devRandom}`
  ),
  documentUrlSecret: requireInProd(
    'DOCUMENT_URL_SECRET',
    `dev_doc_${devRandom}`
  ),
  aadhaarEncryptionKey: requireInProd(
    'AADHAAR_ENCRYPTION_KEY',
    crypto.createHash('sha256').update('dev-only-aadhaar-key').digest('hex')
  ),

  accessTokenTtlMinutes: parseInt(
    process.env.ACCESS_TOKEN_TTL_MINUTES || '15',
    10
  ),
  refreshTokenTtlDays: parseInt(process.env.REFRESH_TOKEN_TTL_DAYS || '7', 10),
  cookieSecure:
    process.env.COOKIE_SECURE === 'true' ||
    (isProd && process.env.COOKIE_SECURE !== 'false'),

  initialAdminUserId: process.env.INITIAL_ADMIN_USER_ID || 'ryps.admin',
  initialAdminPassword: process.env.INITIAL_ADMIN_PASSWORD || '',
  initialAdminName:
    process.env.INITIAL_ADMIN_NAME || 'RYPS Super Administrator',

  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseSecretKey:
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  supabaseStorageBucket:
    process.env.SUPABASE_STORAGE_BUCKET || 'ryps-private-documents',
  signedUrlTtlSeconds: parseInt(
    process.env.SIGNED_URL_TTL_SECONDS || '300',
    10
  ),
  localPrivateStorageDir:
    process.env.LOCAL_PRIVATE_STORAGE_DIR ||
    path.resolve(__dirname, '../../.private-storage'),
};
