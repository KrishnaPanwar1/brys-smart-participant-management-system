import crypto from 'crypto';
import { env } from '../config/env.js';

function getAesKey() {
  const raw = env.aadhaarEncryptionKey;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptAadhaar(aadhaarNumber) {
  const digits = String(aadhaarNumber || '').replace(/\D/g, '');
  if (!digits) return null;
  if (!/^\d{12}$/.test(digits)) {
    throw new Error('Aadhaar number must be exactly 12 digits');
  }

  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(digits, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    last4: digits.slice(-4),
    hash: crypto
      .createHmac('sha256', key)
      .update(digits)
      .digest('hex'),
    encrypted: `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`,
  };
}

export function decryptAadhaar(payload) {
  if (!payload) return null;
  const parts = payload.split(':');
  if (parts.length !== 3) return null;
  const [ivHex, tagHex, encHex] = parts;
  const key = getAesKey();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskAadhaar(last4) {
  if (!last4) return null;
  return `XXXX-XXXX-${String(last4).slice(-4)}`;
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function signDocumentToken({ docId, userId, canDownload, expiresInSec }) {
  const exp = Math.floor(Date.now() / 1000) + (expiresInSec || env.signedUrlTtlSeconds);
  const payload = Buffer.from(
    JSON.stringify({ docId, userId, canDownload: Boolean(canDownload), exp })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.documentUrlSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyDocumentToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto
    .createHmac('sha256', env.documentUrlSecret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }
  return decoded;
}

/**
 * Parses UIDAI Offline XML / Secure QR payload structure without performing
 * unauthorized Aadhaar database lookups or OTP calls.
 * Note: Full RSA signature validation requires the official UIDAI public key
 * certificate configured in UIDAI_OFFLINE_PUBLIC_KEY_PEM.
 */
export function inspectSecureQrPayload(rawQrText) {
  if (!rawQrText || typeof rawQrText !== 'string') {
    return {
      status: 'Not Applicable',
      notes: 'No Secure QR payload provided.',
    };
  }
  const trimmed = rawQrText.trim();
  // UIDAI Secure QR v2+ is a big numeric integer payload; legacy QR is XML PrintLetterBarcodeData
  if (trimmed.startsWith('<PrintLetterBarcodeData')) {
    return {
      status: 'Not Applicable',
      notes:
        'Legacy non-signed Aadhaar XML QR detected. Visual inspection and offline verification rules apply.',
    };
  }
  if (/^\d{100,}$/.test(trimmed)) {
    return {
      status: 'Not Checked',
      notes:
        'UIDAI Secure QR numeric payload detected. Configure UIDAI_OFFLINE_PUBLIC_KEY_PEM and decompress BigInt payload to cryptographically verify signature offline.',
    };
  }
  return {
    status: 'Invalid Signature',
    notes: 'Provided payload does not match UIDAI Secure QR or Offline XML format.',
  };
}
