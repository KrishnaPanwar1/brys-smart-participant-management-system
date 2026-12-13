import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { recordAuditLog } from '../services/audit.js';

export async function getInactivityMinutes() {
  try {
    const res = await query(
      `SELECT value FROM app_settings WHERE key = 'session_inactivity_minutes'`
    );
    const minutes = res.rows[0]?.value?.minutes;
    return Number(minutes) > 0 ? Number(minutes) : 30;
  } catch {
    return 30;
  }
}

export async function authenticate(req, res, next) {
  try {
    const token =
      req.cookies?.ryps_access ||
      (req.headers.authorization?.startsWith('Bearer ')
        ? req.headers.authorization.slice(7)
        : null);

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.jwtAccessSecret);
    } catch {
      return res.status(401).json({ error: 'Session expired or invalid' });
    }

    const sessionRes = await query(
      `SELECT s.id AS session_id, s.last_active_at, s.revoked_at, s.expires_at,
              u.id, u.user_id, u.full_name, u.email, u.role, u.assigned_desk_id,
              u.can_view_sensitive_docs, u.is_active,
              d.name AS desk_name, d.code AS desk_code
       FROM user_sessions s
       JOIN users u ON u.id = s.user_pk
       LEFT JOIN desks d ON d.id = u.assigned_desk_id
       WHERE s.id = $1 AND u.id = $2`,
      [decoded.sid, decoded.sub]
    );

    const row = sessionRes.rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at) < new Date()) {
      return res.status(401).json({ error: 'Session is no longer active' });
    }
    if (!row.is_active) {
      return res.status(403).json({ error: 'User account has been deactivated' });
    }

    const inactivityMinutes = await getInactivityMinutes();
    const inactiveMs = Date.now() - new Date(row.last_active_at).getTime();
    if (inactiveMs > inactivityMinutes * 60 * 1000) {
      await query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1',
        [row.session_id]
      );
      await recordAuditLog({
        actorUserPk: row.id,
        actorUserId: row.user_id,
        actorRole: row.role,
        action: 'SESSION_TIMEOUT_LOGOUT',
        remarks: `Auto-logged out after ${inactivityMinutes} minutes of inactivity`,
        ipAddress: req.ip,
      });
      return res.status(401).json({
        error: 'Logged out due to inactivity',
        code: 'INACTIVITY_TIMEOUT',
      });
    }

    // Update last active timestamps (throttle DB write to once per 30s unless heartbeat)
    if (inactiveMs > 30000 || req.path === '/heartbeat') {
      await query(
        'UPDATE user_sessions SET last_active_at = NOW() WHERE id = $1',
        [row.session_id]
      );
      await query('UPDATE users SET last_active_at = NOW() WHERE id = $1', [
        row.id,
      ]);
    }

    req.user = {
      id: row.id,
      userId: row.user_id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      assignedDeskId: row.assigned_desk_id,
      deskName: row.desk_name,
      deskCode: row.desk_code,
      canViewSensitiveDocs: row.can_view_sensitive_docs,
      sessionId: row.session_id,
    };

    next();
  } catch (err) {
    next(err);
  }
}
