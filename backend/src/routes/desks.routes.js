import { Router } from 'express';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { deskSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res, next) => {
  try {
    const desksRes = await query(`
      SELECT d.*,
             COUNT(u.id) FILTER (WHERE u.is_active = TRUE)::int AS assigned_volunteers_count,
             COALESCE(
               json_agg(
                 json_build_object('id', u.id, 'userId', u.user_id, 'fullName', u.full_name, 'role', u.role)
               ) FILTER (WHERE u.id IS NOT NULL AND u.is_active = TRUE),
               '[]'::json
             ) AS volunteers
      FROM desks d
      LEFT JOIN users u ON u.assigned_desk_id = d.id
      GROUP BY d.id
      ORDER BY d.code ASC
    `);
    res.json({ desks: desksRes.rows });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/',
  requireRoles(PERMISSIONS.DESKS_MANAGE),
  async (req, res, next) => {
    try {
      const data = deskSchema.parse(req.body);
      const insertRes = await query(
        `INSERT INTO desks (code, name, location, is_active)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [data.code.toUpperCase(), data.name, data.location || null, data.isActive]
      );

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'DESK_CREATED',
        deskId: insertRes.rows[0].id,
        remarks: `Created desk ${data.name} (${data.code})`,
        ipAddress: req.ip,
      });

      res.status(201).json({ desk: insertRes.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles(PERMISSIONS.DESKS_MANAGE),
  async (req, res, next) => {
    try {
      const data = deskSchema.parse(req.body);
      const updRes = await query(
        `UPDATE desks SET code = $1, name = $2, location = $3, is_active = $4, updated_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [
          data.code.toUpperCase(),
          data.name,
          data.location || null,
          data.isActive,
          req.params.id,
        ]
      );
      if (!updRes.rows[0]) {
        return res.status(404).json({ error: 'Desk not found' });
      }
      res.json({ desk: updRes.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/activity', async (_req, res, next) => {
  try {
    const feedRes = await query(`
      SELECT a.id, a.event_day, a.status, a.marked_at,
             p.id AS participant_id, p.registration_id, p.full_name AS participant_name,
             d.id AS desk_id, COALESCE(d.name, 'Unassigned Desk') AS desk_name,
             COALESCE(u.full_name, 'Staff') AS volunteer_name
      FROM attendance a
      JOIN participants p ON p.id = a.participant_id
      LEFT JOIN desks d ON d.id = a.desk_id
      LEFT JOIN users u ON u.id = a.marked_by
      ORDER BY a.marked_at DESC
      LIMIT 40
    `);
    res.json({ feed: feedRes.rows });
  } catch (err) {
    next(err);
  }
});

export default router;
