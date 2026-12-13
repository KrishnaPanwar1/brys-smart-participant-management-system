import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { broadcastEvent } from '../services/realtime.js';
import {
  correctAttendanceSchema,
  markAttendanceSchema,
} from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

export const EVENT_DATES = {
  1: '2026-12-27',
  2: '2026-12-28',
  3: '2026-12-29',
};

router.get('/day/:day', async (req, res, next) => {
  try {
    const day = parseInt(req.params.day, 10);
    if (![1, 2, 3].includes(day)) {
      return res.status(400).json({ error: 'Event day must be 1, 2, or 3' });
    }

    const { q = '', status = '' } = req.query;
    const params = [day];
    const extraFilters = [];

    if (q.trim()) {
      params.push(`%${q.trim()}%`);
      extraFilters.push(
        `(p.full_name ILIKE $${params.length} OR p.registration_id ILIKE $${params.length} OR p.mobile ILIKE $${params.length})`
      );
    }
    if (status === 'Absent') {
      extraFilters.push(`(a.status IS NULL OR a.status = 'Absent')`);
    } else if (status) {
      params.push(status);
      extraFilters.push(`a.status = $${params.length}`);
    }

    const where =
      extraFilters.length > 0 ? `WHERE ${extraFilters.join(' AND ')}` : '';

    const [summaryRes, listRes] = await Promise.all([
      query(
        `SELECT
          (SELECT COUNT(*)::int FROM participants) AS total_participants,
          COUNT(*) FILTER (WHERE status = 'Present')::int AS present_count,
          COUNT(*) FILTER (WHERE status = 'Late')::int AS late_count,
          COUNT(*) FILTER (WHERE status = 'Excused')::int AS excused_count,
          COUNT(*) FILTER (WHERE status = 'Absent')::int AS explicit_absent_count
         FROM attendance
         WHERE event_day = $1`,
        [day]
      ),
      query(
        `SELECT p.id AS participant_id, p.registration_id, p.full_name, p.state, p.district,
                p.mobile, p.overall_status, p.registration_category,
                a.id AS attendance_id, COALESCE(a.status, 'Absent') AS status,
                a.marked_at, a.remarks, a.correction_reason, a.corrected_at,
                d.name AS desk_name, d.code AS desk_code,
                u.full_name AS volunteer_name, u.user_id AS volunteer_user_id,
                cu.full_name AS corrected_by_name
         FROM participants p
         LEFT JOIN attendance a ON a.participant_id = p.id AND a.event_day = $1
         LEFT JOIN desks d ON d.id = a.desk_id
         LEFT JOIN users u ON u.id = a.marked_by
         LEFT JOIN users cu ON cu.id = a.corrected_by
         ${where}
         ORDER BY LOWER(p.full_name) ASC`,
        params
      ),
    ]);

    const s = summaryRes.rows[0] || {};
    const total = s.total_participants || 0;
    const present = s.present_count || 0;
    const late = s.late_count || 0;
    const excused = s.excused_count || 0;
    const attended = present + late;
    const absent = Math.max(0, total - attended - excused);

    res.json({
      eventDay: day,
      eventDate: EVENT_DATES[day],
      summary: {
        totalParticipants: total,
        present,
        late,
        excused,
        absent,
        attendedTotal: attended,
        attendancePercentage: total > 0 ? Math.round((attended / total) * 100) : 0,
      },
      records: listRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/mark',
  requireRoles(PERMISSIONS.ATTENDANCE_MARK),
  async (req, res, next) => {
    try {
      const data = markAttendanceSchema.parse(req.body);
      const effectiveDeskId = data.deskId || req.user.assignedDeskId || null;
      const eventDate = EVENT_DATES[data.eventDay];

      const pRes = await query(
        'SELECT id, registration_id, full_name FROM participants WHERE id = $1',
        [data.participantId]
      );
      const participant = pRes.rows[0];
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      // Check existing attendance (never silently overwrite)
      const existingRes = await query(
        `SELECT a.*, d.name AS desk_name, u.full_name AS volunteer_name
         FROM attendance a
         LEFT JOIN desks d ON d.id = a.desk_id
         LEFT JOIN users u ON u.id = a.marked_by
         WHERE a.participant_id = $1 AND a.event_day = $2`,
        [data.participantId, data.eventDay]
      );
      const existing = existingRes.rows[0];
      if (existing) {
        return res.status(409).json({
          error: 'ALREADY_MARKED',
          message: `Attendance for Day ${data.eventDay} is already marked as ${existing.status}`,
          existingRecord: {
            id: existing.id,
            status: existing.status,
            markedAt: existing.marked_at,
            deskName: existing.desk_name || 'Unassigned Desk',
            volunteerName: existing.volunteer_name || 'Staff',
          },
        });
      }

      const insertRes = await query(
        `INSERT INTO attendance (
          participant_id, event_day, event_date, status, marked_by, desk_id, client_sync_id, remarks
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *`,
        [
          data.participantId,
          data.eventDay,
          eventDate,
          data.status,
          req.user.id,
          effectiveDeskId,
          data.clientSyncId || null,
          data.remarks || null,
        ]
      );
      const record = insertRes.rows[0];

      const deskRes = effectiveDeskId
        ? await query('SELECT name FROM desks WHERE id = $1', [effectiveDeskId])
        : { rows: [] };
      const deskName = deskRes.rows[0]?.name || req.user.deskName || 'Registration Desk';

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'ATTENDANCE_MARKED',
        participantId: participant.id,
        participantRegId: participant.registration_id,
        deskId: effectiveDeskId,
        remarks: `Day ${data.eventDay} marked ${data.status} at ${deskName}`,
        ipAddress: req.ip,
      });

      broadcastEvent('attendance:marked', {
        participantId: participant.id,
        registrationId: participant.registration_id,
        fullName: participant.full_name,
        eventDay: data.eventDay,
        status: data.status,
        deskName,
        volunteerName: req.user.fullName,
        markedAt: record.marked_at,
      });

      res.status(201).json({
        attendance: {
          ...record,
          desk_name: deskName,
          volunteer_name: req.user.fullName,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/sync-offline',
  requireRoles(PERMISSIONS.ATTENDANCE_MARK),
  async (req, res, next) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const results = [];

      for (const raw of items) {
        const parsed = markAttendanceSchema.safeParse(raw);
        if (!parsed.success) {
          results.push({
            clientSyncId: raw?.clientSyncId,
            status: 'invalid',
            error: 'Invalid payload',
          });
          continue;
        }
        const data = parsed.data;
        const effectiveDeskId = data.deskId || req.user.assignedDeskId || null;

        try {
          const existing = await query(
            `SELECT id, status, marked_at FROM attendance WHERE participant_id = $1 AND event_day = $2`,
            [data.participantId, data.eventDay]
          );
          if (existing.rows.length > 0) {
            results.push({
              clientSyncId: data.clientSyncId,
              participantId: data.participantId,
              eventDay: data.eventDay,
              status: 'duplicate_skipped',
              existing: existing.rows[0],
            });
            continue;
          }

          await query(
            `INSERT INTO attendance (
              participant_id, event_day, event_date, status, marked_by, desk_id, client_sync_id, remarks
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [
              data.participantId,
              data.eventDay,
              EVENT_DATES[data.eventDay],
              data.status,
              req.user.id,
              effectiveDeskId,
              data.clientSyncId || null,
              data.remarks || 'Synced from offline queue',
            ]
          );

          results.push({
            clientSyncId: data.clientSyncId,
            participantId: data.participantId,
            eventDay: data.eventDay,
            status: 'synced',
          });
        } catch (err) {
          results.push({
            clientSyncId: data.clientSyncId,
            status: 'error',
            error: err.message,
          });
        }
      }

      broadcastEvent('attendance:synced', { count: results.length });
      res.json({ results });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:participantId/day/:day/correct',
  requireRoles(PERMISSIONS.ATTENDANCE_CORRECT),
  async (req, res, next) => {
    try {
      const day = parseInt(req.params.day, 10);
      if (![1, 2, 3].includes(day)) {
        return res.status(400).json({ error: 'Event day must be 1, 2, or 3' });
      }
      const data = correctAttendanceSchema.parse(req.body);

      const outcome = await withTransaction(async (client) => {
        const pRes = await client.query(
          'SELECT id, registration_id, full_name FROM participants WHERE id = $1',
          [req.params.participantId]
        );
        const participant = pRes.rows[0];
        if (!participant) {
          const err = new Error('Participant not found');
          err.statusCode = 404;
          throw err;
        }

        const attRes = await client.query(
          'SELECT * FROM attendance WHERE participant_id = $1 AND event_day = $2',
          [participant.id, day]
        );
        let attendance = attRes.rows[0];
        const previousStatus = attendance ? attendance.status : 'Absent';

        if (!attendance) {
          const ins = await client.query(
            `INSERT INTO attendance (
              participant_id, event_day, event_date, status, marked_by, desk_id,
              correction_reason, corrected_by, corrected_at
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$5,NOW())
            RETURNING *`,
            [
              participant.id,
              day,
              EVENT_DATES[day],
              data.status,
              req.user.id,
              req.user.assignedDeskId || null,
              data.reason,
            ]
          );
          attendance = ins.rows[0];
        } else {
          const upd = await client.query(
            `UPDATE attendance
             SET status = $1, correction_reason = $2, corrected_by = $3, corrected_at = NOW(), updated_at = NOW()
             WHERE id = $4
             RETURNING *`,
            [data.status, data.reason, req.user.id, attendance.id]
          );
          attendance = upd.rows[0];
        }

        await client.query(
          `INSERT INTO attendance_history (
            attendance_id, participant_id, event_day, previous_status, new_status, reason, changed_by
          ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            attendance.id,
            participant.id,
            day,
            previousStatus,
            data.status,
            data.reason,
            req.user.id,
          ]
        );

        return { participant, attendance, previousStatus };
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'ATTENDANCE_MODIFIED',
        participantId: outcome.participant.id,
        participantRegId: outcome.participant.registration_id,
        remarks: `Day ${day} corrected from ${outcome.previousStatus} to ${data.status}. Reason: ${data.reason}`,
        ipAddress: req.ip,
      });

      broadcastEvent('attendance:corrected', {
        participantId: outcome.participant.id,
        eventDay: day,
        status: data.status,
      });

      res.json({ attendance: outcome.attendance });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
