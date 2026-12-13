import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { createUserSchema, updateUserSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);
router.use(requireRoles(PERMISSIONS.USERS_MANAGE));

router.get('/', async (_req, res, next) => {
  try {
    const usersRes = await query(`
      SELECT u.id, u.user_id, u.full_name, u.email, u.mobile, u.role,
             u.assigned_desk_id, d.name AS desk_name, d.code AS desk_code,
             u.can_view_sensitive_docs, u.is_active, u.failed_login_attempts,
             u.locked_until, u.last_login_at, u.last_active_at, u.created_at
      FROM users u
      LEFT JOIN desks d ON d.id = u.assigned_desk_id
      ORDER BY u.created_at ASC
    `);
    res.json({ users: usersRes.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const data = createUserSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(data.password, 12);

    const ins = await query(
      `INSERT INTO users (
        user_id, full_name, email, mobile, password_hash, role,
        assigned_desk_id, can_view_sensitive_docs, is_active
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE)
      RETURNING id, user_id, full_name, email, mobile, role, assigned_desk_id, can_view_sensitive_docs, is_active, created_at`,
      [
        data.userId,
        data.fullName,
        data.email || null,
        data.mobile || null,
        passwordHash,
        data.role,
        data.assignedDeskId || null,
        Boolean(data.canViewSensitiveDocs),
      ]
    );

    const created = ins.rows[0];
    await recordAuditLog({
      actorUserPk: req.user.id,
      actorUserId: req.user.userId,
      actorRole: req.user.role,
      action: 'USER_ACCOUNT_CREATED',
      deskId: created.assigned_desk_id,
      remarks: `Created user ${created.user_id} with role ${created.role}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ user: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const data = updateUserSchema.parse(req.body);

    const existingRes = await query('SELECT * FROM users WHERE id = $1', [
      req.params.id,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (existing.id === req.user.id && data.isActive === false) {
      return res
        .status(400)
        .json({ error: 'You cannot deactivate your own active Super Admin account' });
    }

    const passwordHash = data.newPassword
      ? await bcrypt.hash(data.newPassword, 12)
      : existing.password_hash;

    const upd = await query(
      `UPDATE users SET
        full_name = $1,
        email = $2,
        mobile = $3,
        role = $4,
        assigned_desk_id = $5,
        can_view_sensitive_docs = $6,
        is_active = $7,
        password_hash = $8,
        failed_login_attempts = CASE WHEN $9 = TRUE THEN 0 ELSE failed_login_attempts END,
        locked_until = CASE WHEN $9 = TRUE THEN NULL ELSE locked_until END,
        updated_at = NOW()
       WHERE id = $10
       RETURNING id, user_id, full_name, email, mobile, role, assigned_desk_id, can_view_sensitive_docs, is_active, locked_until`,
      [
        data.fullName ?? existing.full_name,
        data.email !== undefined ? data.email || null : existing.email,
        data.mobile !== undefined ? data.mobile || null : existing.mobile,
        data.role ?? existing.role,
        data.assignedDeskId !== undefined
          ? data.assignedDeskId
          : existing.assigned_desk_id,
        data.canViewSensitiveDocs ?? existing.can_view_sensitive_docs,
        data.isActive ?? existing.is_active,
        passwordHash,
        Boolean(data.unlockAccount),
        existing.id,
      ]
    );

    if (data.isActive === false) {
      await query(
        'UPDATE user_sessions SET revoked_at = NOW() WHERE user_pk = $1 AND revoked_at IS NULL',
        [existing.id]
      );
    }

    await recordAuditLog({
      actorUserPk: req.user.id,
      actorUserId: req.user.userId,
      actorRole: req.user.role,
      action:
        data.isActive === false
          ? 'USER_ACCOUNT_DEACTIVATED'
          : data.isActive === true && existing.is_active === false
            ? 'USER_ACCOUNT_REACTIVATED'
            : 'USER_ACCOUNT_UPDATED',
      remarks: `Updated user ${existing.user_id}`,
      ipAddress: req.ip,
    });

    res.json({ user: upd.rows[0] });
  } catch (err) {
    next(err);
  }
});

export default router;
