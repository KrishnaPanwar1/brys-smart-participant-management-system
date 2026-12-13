import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { broadcastEvent } from '../services/realtime.js';
import { allocateRoomSchema, roomSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

router.get(
  '/accommodation',
  requireRoles(PERMISSIONS.HOSPITALITY_MANAGE),
  async (_req, res, next) => {
    try {
      const [roomsRes, participantsRes] = await Promise.all([
        query(`
          SELECT r.*,
                 COUNT(ra.id)::int AS occupied_count,
                 (r.capacity - COUNT(ra.id)::int) AS vacant_beds,
                 COALESCE(
                   json_agg(
                     json_build_object(
                       'allocationId', ra.id,
                       'participantId', p.id,
                       'registrationId', p.registration_id,
                       'fullName', p.full_name,
                       'gender', p.gender,
                       'state', p.state,
                       'mobile', p.mobile,
                       'checkInStatus', ra.check_in_status,
                       'checkedInAt', ra.checked_in_at,
                       'checkedOutAt', ra.checked_out_at
                     )
                   ) FILTER (WHERE ra.id IS NOT NULL),
                   '[]'::json
                 ) AS occupants
          FROM rooms r
          LEFT JOIN room_allocations ra ON ra.room_id = r.id
          LEFT JOIN participants p ON p.id = ra.participant_id
          GROUP BY r.id
          ORDER BY r.room_number ASC
        `),
        query(`
          SELECT p.id, p.registration_id, p.full_name, p.gender, p.state, p.district,
                 p.mobile, p.accommodation_required, p.reporting_date, p.reporting_time,
                 p.special_requirements,
                 ra.id AS allocation_id, ra.room_id, ra.check_in_status,
                 ra.checked_in_at, ra.checked_out_at,
                 r.room_number, r.building_or_wing
          FROM participants p
          LEFT JOIN room_allocations ra ON ra.participant_id = p.id
          LEFT JOIN rooms r ON r.id = ra.room_id
          WHERE p.accommodation_required = TRUE OR ra.id IS NOT NULL
          ORDER BY LOWER(p.full_name) ASC
        `),
      ]);

      const rooms = roomsRes.rows;
      const participants = participantsRes.rows;

      res.json({
        summary: {
          totalRooms: rooms.length,
          vacantRooms: rooms.filter((r) => r.vacant_beds > 0 && r.is_active).length,
          totalCapacity: rooms.reduce((acc, r) => acc + r.capacity, 0),
          totalOccupied: rooms.reduce((acc, r) => acc + r.occupied_count, 0),
          requiringAccommodation: participants.filter((p) => p.accommodation_required).length,
          unallocated: participants.filter((p) => p.accommodation_required && !p.room_id).length,
          checkedIn: participants.filter((p) => p.check_in_status === 'Checked In').length,
          checkedOut: participants.filter((p) => p.check_in_status === 'Checked Out').length,
        },
        rooms,
        participants,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/rooms',
  requireRoles(PERMISSIONS.HOSPITALITY_MANAGE),
  async (req, res, next) => {
    try {
      const data = roomSchema.parse(req.body);
      const resRoom = await query(
        `INSERT INTO rooms (room_number, building_or_wing, gender_restriction, capacity, notes, is_active)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING *`,
        [
          data.roomNumber,
          data.buildingOrWing || null,
          data.genderRestriction,
          data.capacity,
          data.notes || null,
          data.isActive,
        ]
      );
      res.status(201).json({ room: resRoom.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/allocate',
  requireRoles(PERMISSIONS.HOSPITALITY_MANAGE),
  async (req, res, next) => {
    try {
      const data = allocateRoomSchema.parse(req.body);

      const outcome = await withTransaction(async (client) => {
        const pRes = await client.query(
          'SELECT id, registration_id, full_name, gender FROM participants WHERE id = $1',
          [data.participantId]
        );
        const participant = pRes.rows[0];
        if (!participant) {
          const err = new Error('Participant not found');
          err.statusCode = 404;
          throw err;
        }

        const roomRes = await client.query(
          `SELECT r.*, COUNT(ra.id)::int AS occupied
           FROM rooms r
           LEFT JOIN room_allocations ra ON ra.room_id = r.id AND ra.participant_id <> $2
           WHERE r.id = $1
           GROUP BY r.id`,
          [data.roomId, data.participantId]
        );
        const room = roomRes.rows[0];
        if (!room) {
          const err = new Error('Room not found');
          err.statusCode = 404;
          throw err;
        }
        if (!room.is_active) {
          const err = new Error(`Room ${room.room_number} is inactive and cannot be allocated`);
          err.statusCode = 409;
          throw err;
        }
        if (
          room.gender_restriction !== 'Any' &&
          room.gender_restriction !== participant.gender
        ) {
          const err = new Error(
            `${room.gender_restriction}-only rooms can only be allocated to ${room.gender_restriction.toLowerCase()} participants`
          );
          err.statusCode = 409;
          throw err;
        }
        if (room.occupied >= room.capacity) {
          const err = new Error(`Room ${room.room_number} is already at full capacity`);
          err.statusCode = 409;
          throw err;
        }

        const allocRes = await client.query(
          `INSERT INTO room_allocations (
            participant_id, room_id, check_in_status, checked_in_at, allocated_by, remarks, updated_at
          ) VALUES (
            $1, $2, $3, ${data.checkInStatus === 'Checked In' ? 'NOW()' : 'NULL'}, $4, $5, NOW()
          )
          ON CONFLICT (participant_id) DO UPDATE SET
            room_id = EXCLUDED.room_id,
            check_in_status = EXCLUDED.check_in_status,
            checked_in_at = CASE
              WHEN EXCLUDED.check_in_status = 'Checked In' AND room_allocations.checked_in_at IS NULL THEN NOW()
              ELSE room_allocations.checked_in_at
            END,
            checked_out_at = CASE
              WHEN EXCLUDED.check_in_status = 'Checked Out' THEN NOW()
              ELSE NULL
            END,
            allocated_by = EXCLUDED.allocated_by,
            remarks = EXCLUDED.remarks,
            updated_at = NOW()
          RETURNING *`,
          [
            data.participantId,
            data.roomId,
            data.checkInStatus,
            req.user.id,
            data.remarks || null,
          ]
        );

        return { room, participant, allocation: allocRes.rows[0] };
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'ROOM_ALLOCATED',
        participantId: outcome.participant.id,
        participantRegId: outcome.participant.registration_id,
        remarks: `Assigned Room ${outcome.room.room_number} (${data.checkInStatus})${data.remarks ? ` — ${data.remarks}` : ''}`,
        ipAddress: req.ip,
      });

      broadcastEvent('hospitality:updated', {
        participantId: outcome.participant.id,
        roomId: outcome.room.id,
      });

      res.json({ allocation: outcome.allocation, roomNumber: outcome.room.room_number });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/allocations/:participantId/status',
  requireRoles(PERMISSIONS.HOSPITALITY_MANAGE),
  async (req, res, next) => {
    try {
      const { checkInStatus } = req.body;
      if (!['Allocated', 'Checked In', 'Checked Out'].includes(checkInStatus)) {
        return res.status(400).json({ error: 'Invalid check-in status' });
      }

      const updRes = await query(
        `UPDATE room_allocations
         SET check_in_status = $1::varchar,
             checked_in_at = CASE WHEN $1::text = 'Checked In' AND checked_in_at IS NULL THEN NOW() ELSE checked_in_at END,
             checked_out_at = CASE WHEN $1::text = 'Checked Out' THEN NOW() ELSE NULL END,
             updated_at = NOW()
         WHERE participant_id = $2
         RETURNING *`,
        [checkInStatus, req.params.participantId]
      );
      if (!updRes.rows[0]) {
        return res.status(404).json({ error: 'Room allocation not found' });
      }

      broadcastEvent('hospitality:updated', {
        participantId: req.params.participantId,
      });
      res.json({ allocation: updRes.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
