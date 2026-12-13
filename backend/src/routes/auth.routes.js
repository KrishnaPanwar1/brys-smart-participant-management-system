import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { sha256, generateOpaqueToken } from '../utils/crypto.js';
import { authenticate, getInactivityMinutes } from '../middleware/auth.js';
import { recordAuditLog } from '../services/audit.js';
import { loginSchema, setupInitialAdminSchema } from '../validators/schemas.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: { error: 'Too many login requests from this IP. Please try again later.' },
});

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    maxAge: maxAgeMs,
    path: '/',
  };
}

function issueAccessToken(user, sessionId) {
  return jwt.sign(
    {
      sub: user.id,
      sid: sessionId,
      role: user.role,
      userId: user.user_id,
    },
    env.jwtAccessSecret,
    { expiresIn: `${env.accessTokenTtlMinutes}m` }
  );
}

async function getLoginSecurityConfig() {
  const res = await query(
    `SELECT value FROM app_settings WHERE key = 'login_security'`
  );
  const val = res.rows[0]?.value || {};
  return {
    maxAttempts: Number(val.maxAttempts) || 5,
    lockoutMinutes: Number(val.lockoutMinutes) || 15,
  };
}

router.get('/setup-status', async (_req, res, next) => {
  try {
    const countRes = await query('SELECT COUNT(*)::int AS count FROM users');
    res.json({
      needsInitialSetup: countRes.rows[0].count === 0,
      eventName: 'Bhartiya Rashtriya Yuva Sansad Winter Session',
      eventDates: '27–29 December 2026',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/setup-initial-admin', async (req, res, next) => {
  try {
    const countRes = await query('SELECT COUNT(*)::int AS count FROM users');
    if (countRes.rows[0].count > 0) {
      return res.status(403).json({
        error: 'Initial Super Admin already exists. Please log in.',
      });
    }

    const input = setupInitialAdminSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(input.password, 12);

    const insertRes = await query(
      `INSERT INTO users (user_id, full_name, email, role, password_hash, can_view_sensitive_docs, is_active)
       VALUES ($1, $2, $3, 'SUPER_ADMIN', $4, TRUE, TRUE)
       RETURNING id, user_id, full_name, role`,
      [input.userId, input.fullName, input.email || null, passwordHash]
    );

    const admin = insertRes.rows[0];
    await recordAuditLog({
      actorUserPk: admin.id,
      actorUserId: admin.user_id,
      actorRole: admin.role,
      action: 'INITIAL_SUPER_ADMIN_CREATED',
      remarks: 'Initial Super Admin account provisioned via secure setup',
      ipAddress: req.ip,
    });

    res.status(201).json({
      message: 'Initial Super Admin created. You may now log in.',
      user: {
        id: admin.id,
        userId: admin.user_id,
        fullName: admin.full_name,
        role: admin.role,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { userId, password } = loginSchema.parse(req.body);
    const { maxAttempts, lockoutMinutes } = await getLoginSecurityConfig();

    const userRes = await query(
      `SELECT u.*, d.name AS desk_name, d.code AS desk_code
       FROM users u
       LEFT JOIN desks d ON d.id = u.assigned_desk_id
       WHERE LOWER(u.user_id) = LOWER($1)`,
      [userId]
    );
    const user = userRes.rows[0];

    if (!user) {
      await recordAuditLog({
        actorUserId: userId,
        action: 'LOGIN_FAILED_UNKNOWN_USER',
        remarks: 'Invalid user ID login attempt',
        ipAddress: req.ip,
      });
      return res.status(401).json({ error: 'Invalid User ID or password' });
    }

    if (!user.is_active) {
      return res.status(403).json({
        error: 'This account has been deactivated by an administrator',
      });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const minutesLeft = Math.ceil(
        (new Date(user.locked_until).getTime() - Date.now()) / 60000
      );
      return res.status(423).json({
        error: `Account temporarily locked due to repeated failed attempts. Try again in ${minutesLeft} minute(s).`,
        lockedUntil: user.locked_until,
      });
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      const nextAttempts = (user.failed_login_attempts || 0) + 1;
      const shouldLock = nextAttempts >= maxAttempts;
      const lockedUntil = shouldLock
        ? new Date(Date.now() + lockoutMinutes * 60 * 1000)
        : null;

      await query(
        `UPDATE users
         SET failed_login_attempts = $1, locked_until = $2, updated_at = NOW()
         WHERE id = $3`,
        [nextAttempts, lockedUntil, user.id]
      );

      await recordAuditLog({
        actorUserPk: user.id,
        actorUserId: user.user_id,
        actorRole: user.role,
        action: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED_BAD_PASSWORD',
        remarks: shouldLock
          ? `Account locked for ${lockoutMinutes} minutes after ${nextAttempts} failed attempts`
          : `Failed login attempt ${nextAttempts}/${maxAttempts}`,
        ipAddress: req.ip,
      });

      if (shouldLock) {
        return res.status(423).json({
          error: `Account temporarily locked for ${lockoutMinutes} minutes due to too many failed attempts.`,
        });
      }
      return res.status(401).json({ error: 'Invalid User ID or password' });
    }

    // Successful login: reset lockouts, create rotating refresh session
    const rawRefreshToken = generateOpaqueToken(32);
    const refreshHash = sha256(rawRefreshToken);
    const expiresAt = new Date(
      Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000
    );

    const sessionRes = await query(
      `INSERT INTO user_sessions (user_pk, refresh_token_hash, user_agent, ip_address, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        user.id,
        refreshHash,
        req.headers['user-agent'] || null,
        req.ip,
        expiresAt,
      ]
    );
    const sessionId = sessionRes.rows[0].id;

    await query(
      `UPDATE users
       SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), last_active_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [user.id]
    );

    const accessToken = issueAccessToken(user, sessionId);
    const inactivityMinutes = await getInactivityMinutes();

    await recordAuditLog({
      actorUserPk: user.id,
      actorUserId: user.user_id,
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      deskId: user.assigned_desk_id,
      remarks: 'User authenticated successfully',
      ipAddress: req.ip,
    });

    res.cookie(
      'ryps_access',
      accessToken,
      cookieOptions(env.accessTokenTtlMinutes * 60 * 1000)
    );
    res.cookie(
      'ryps_refresh',
      `${sessionId}.${rawRefreshToken}`,
      cookieOptions(env.refreshTokenTtlDays * 24 * 60 * 60 * 1000)
    );

    res.json({
      user: {
        id: user.id,
        userId: user.user_id,
        fullName: user.full_name,
        email: user.email,
        role: user.role,
        assignedDeskId: user.assigned_desk_id,
        deskName: user.desk_name,
        deskCode: user.desk_code,
        canViewSensitiveDocs: user.can_view_sensitive_docs,
      },
      inactivityMinutes,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const rawCookie = req.cookies?.ryps_refresh;
    if (!rawCookie || !rawCookie.includes('.')) {
      return res.status(401).json({ error: 'No refresh session found' });
    }
    const [sessionId, rawToken] = rawCookie.split('.');
    const tokenHash = sha256(rawToken);

    const sessionRes = await query(
      `SELECT s.*, u.id AS uid, u.user_id, u.full_name, u.email, u.role,
              u.assigned_desk_id, u.can_view_sensitive_docs, u.is_active,
              d.name AS desk_name, d.code AS desk_code
       FROM user_sessions s
       JOIN users u ON u.id = s.user_pk
       LEFT JOIN desks d ON d.id = u.assigned_desk_id
       WHERE s.id = $1`,
      [sessionId]
    );
    const row = sessionRes.rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at) < new Date()) {
      return res.status(401).json({ error: 'Refresh session invalid or expired' });
    }
    if (!row.is_active) {
      return res.status(403).json({ error: 'Account deactivated' });
    }
    if (row.refresh_token_hash !== tokenHash) {
      // Token reuse detected: revoke session
      await query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1',
        [sessionId]
      );
      return res.status(401).json({ error: 'Session invalidated for security' });
    }

    const inactivityMinutes = await getInactivityMinutes();
    const inactiveMs = Date.now() - new Date(row.last_active_at).getTime();
    if (inactiveMs > inactivityMinutes * 60 * 1000) {
      await query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1',
        [sessionId]
      );
      return res.status(401).json({
        error: 'Session expired due to inactivity',
        code: 'INACTIVITY_TIMEOUT',
      });
    }

    // Rotate refresh token
    const nextRawRefresh = generateOpaqueToken(32);
    const nextHash = sha256(nextRawRefresh);
    await query(
      `UPDATE user_sessions
       SET refresh_token_hash = $1, last_active_at = NOW()
       WHERE id = $2`,
      [nextHash, sessionId]
    );

    const accessToken = issueAccessToken(
      { id: row.uid, user_id: row.user_id, role: row.role },
      sessionId
    );

    res.cookie(
      'ryps_access',
      accessToken,
      cookieOptions(env.accessTokenTtlMinutes * 60 * 1000)
    );
    res.cookie(
      'ryps_refresh',
      `${sessionId}.${nextRawRefresh}`,
      cookieOptions(env.refreshTokenTtlDays * 24 * 60 * 60 * 1000)
    );

    res.json({
      user: {
        id: row.uid,
        userId: row.user_id,
        fullName: row.full_name,
        email: row.email,
        role: row.role,
        assignedDeskId: row.assigned_desk_id,
        deskName: row.desk_name,
        deskCode: row.desk_code,
        canViewSensitiveDocs: row.can_view_sensitive_docs,
      },
      inactivityMinutes,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const inactivityMinutes = await getInactivityMinutes();
    res.json({ user: req.user, inactivityMinutes });
  } catch (err) {
    next(err);
  }
});

router.post('/heartbeat', authenticate, async (req, res) => {
  res.json({ ok: true, serverTime: new Date().toISOString() });
});

router.post('/logout', authenticate, async (req, res, next) => {
  try {
    await query('UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1', [
      req.user.sessionId,
    ]);
    await recordAuditLog({
      actorUserPk: req.user.id,
      actorUserId: req.user.userId,
      actorRole: req.user.role,
      action: 'LOGOUT',
      deskId: req.user.assignedDeskId,
      remarks: 'User logged out',
      ipAddress: req.ip,
    });

    res.clearCookie('ryps_access', { path: '/' });
    res.clearCookie('ryps_refresh', { path: '/' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
