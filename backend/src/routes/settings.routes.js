import { Router } from 'express';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { deletePrivateDocument } from '../services/storage.js';
import { recordAuditLog } from '../services/audit.js';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res, next) => {
  try {
    const resSettings = await query('SELECT key, value, updated_at FROM app_settings');
    const settings = {};
    for (const row of resSettings.rows) {
      settings[row.key] = row.value;
    }
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

router.put(
  '/:key',
  requireRoles(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const allowedKeys = [
        'session_inactivity_minutes',
        'login_security',
        'aadhaar_retention_days',
        'event_config',
      ];
      if (!allowedKeys.includes(req.params.key)) {
        return res.status(400).json({ error: 'Unknown settings key' });
      }

      await query(
        `INSERT INTO app_settings (key, value, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3, NOW())
         ON CONFLICT (key) DO UPDATE SET
           value = EXCLUDED.value,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()`,
        [req.params.key, JSON.stringify(req.body.value || {}), req.user.id]
      );

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'SETTINGS_UPDATED',
        remarks: `Updated setting ${req.params.key}`,
        ipAddress: req.ip,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// Data retention purge: securely delete Aadhaar documents & encrypted Aadhaar numbers older than retention days (or all post-event)
router.post(
  '/retention/purge-aadhaar',
  requireRoles(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const forceAll = req.body?.forceAll === true;
      const retRes = await query(
        `SELECT value FROM app_settings WHERE key = 'aadhaar_retention_days'`
      );
      const days = Number(retRes.rows[0]?.value?.days) || 30;

      const docsRes = await query(
        forceAll
          ? `SELECT id, participant_id, storage_provider, bucket_name, object_path
             FROM participant_documents
             WHERE doc_type = 'AADHAAR_DOC' AND is_deleted = FALSE`
          : `SELECT id, participant_id, storage_provider, bucket_name, object_path
             FROM participant_documents
             WHERE doc_type = 'AADHAAR_DOC' AND is_deleted = FALSE
               AND created_at < NOW() - ($1 || ' days')::interval`,
        forceAll ? [] : [String(days)]
      );

      for (const d of docsRes.rows) {
        await deletePrivateDocument({
          provider: d.storage_provider,
          bucket: d.bucket_name,
          objectPath: d.object_path,
        }).catch(() => {});
        await query(
          `UPDATE participant_documents SET is_deleted = TRUE, deleted_at = NOW() WHERE id = $1`,
          [d.id]
        );
      }

      const numRes = await query(
        forceAll
          ? `UPDATE participants SET aadhaar_encrypted = NULL, aadhaar_hash = NULL WHERE aadhaar_encrypted IS NOT NULL`
          : `UPDATE participants SET aadhaar_encrypted = NULL, aadhaar_hash = NULL
             WHERE aadhaar_encrypted IS NOT NULL AND created_at < NOW() - ($1 || ' days')::interval`,
        forceAll ? [] : [String(days)]
      );

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'AADHAAR_RETENTION_PURGE',
        remarks: `Purged ${docsRes.rows.length} Aadhaar documents and ${numRes.rowCount} encrypted Aadhaar numbers`,
        ipAddress: req.ip,
      });

      res.json({
        purgedDocuments: docsRes.rows.length,
        purgedEncryptedNumbers: numRes.rowCount,
      });
    } catch (err) {
      next(err);
    }
  }
);

// Logical database backup export (JSON snapshot without passwords/encrypted Aadhaar)
router.get(
  '/backup',
  requireRoles(PERMISSIONS.SETTINGS_MANAGE),
  async (req, res, next) => {
    try {
      const [participants, verifications, attendance, desks, rooms, allocations] =
        await Promise.all([
          query(
            `SELECT id, registration_id, full_name, date_of_birth, gender, mobile, email,
                    state, district, full_address, emergency_contact, aadhaar_last4,
                    food_preference, special_food_request, accommodation_required,
                    reporting_date, reporting_time, registration_category,
                    identity_status, payment_status, overall_status, created_at
             FROM participants ORDER BY registration_id`
          ),
          query('SELECT * FROM verifications'),
          query('SELECT * FROM attendance'),
          query('SELECT * FROM desks'),
          query('SELECT * FROM rooms'),
          query('SELECT * FROM room_allocations'),
        ]);

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'DATABASE_BACKUP_EXPORTED',
        remarks: 'Exported logical database backup snapshot',
        ipAddress: req.ip,
      });

      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ryps-backup-${new Date().toISOString().slice(0, 10)}.json"`
      );
      res.send(
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            participants: participants.rows,
            verifications: verifications.rows,
            attendance: attendance.rows,
            desks: desks.rows,
            rooms: rooms.rows,
            roomAllocations: allocations.rows,
          },
          null,
          2
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
