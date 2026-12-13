import { Router } from 'express';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get('/', async (_req, res, next) => {
  try {
    const [
      totalsRes,
      attSummaryRes,
      notArrivedRes,
      recentRegistrationsRes,
      recentVerificationsRes,
      recentAttendanceRes,
      stateDistRes,
      accommodationStatsRes,
    ] = await Promise.all([
      query(`
        SELECT
          COUNT(*)::int AS total_registered,
          COUNT(*) FILTER (WHERE overall_status = 'Approved')::int AS approved_participants,
          COUNT(*) FILTER (WHERE overall_status IN ('Pending', 'Requires Review') OR identity_status = 'Pending')::int AS pending_verification,
          COUNT(*) FILTER (WHERE identity_status IN ('Rejected', 'Mismatch') OR overall_status = 'Rejected')::int AS rejected_documents
        FROM participants
      `),
      query(`
        SELECT
          event_day,
          COUNT(*) FILTER (WHERE status IN ('Present', 'Late'))::int AS present_count,
          COUNT(*) FILTER (WHERE status = 'Late')::int AS late_count,
          COUNT(*) FILTER (WHERE status = 'Excused')::int AS excused_count,
          COUNT(*) FILTER (WHERE status = 'Absent')::int AS absent_count
        FROM attendance
        GROUP BY event_day
        ORDER BY event_day
      `),
      query(`
        SELECT COUNT(*)::int AS not_arrived
        FROM participants p
        WHERE NOT EXISTS (
          SELECT 1 FROM attendance a
          WHERE a.participant_id = p.id AND a.status IN ('Present', 'Late')
        )
      `),
      query(`
        SELECT id, registration_id, full_name, state, district, overall_status, identity_status, created_at
        FROM participants
        ORDER BY created_at DESC
        LIMIT 8
      `),
      query(`
        SELECT p.id, p.registration_id, p.full_name, p.state,
               v.identity_status,
               COALESCE(v.identity_verified_at, v.updated_at) AS verified_at,
               u.full_name AS verified_by_name
        FROM verifications v
        JOIN participants p ON p.id = v.participant_id
        LEFT JOIN users u ON u.id = v.identity_verified_by
        WHERE v.identity_status <> 'Pending'
        ORDER BY COALESCE(v.identity_verified_at, v.updated_at) DESC
        LIMIT 8
      `),
      query(`
        SELECT a.id, a.event_day, a.status, a.marked_at,
               p.id AS participant_id, p.registration_id, p.full_name,
               d.name AS desk_name, u.full_name AS volunteer_name
        FROM attendance a
        JOIN participants p ON p.id = a.participant_id
        LEFT JOIN desks d ON d.id = a.desk_id
        LEFT JOIN users u ON u.id = a.marked_by
        ORDER BY a.marked_at DESC
        LIMIT 10
      `),
      query(`
        SELECT state, COUNT(*)::int AS count
        FROM participants
        GROUP BY state
        ORDER BY count DESC, state ASC
        LIMIT 15
      `),
      query(`
        SELECT
          (SELECT COUNT(*)::int FROM participants WHERE accommodation_required = TRUE) AS requiring_accommodation,
          (SELECT COUNT(*)::int FROM room_allocations) AS allocated_count,
          (SELECT COUNT(*)::int FROM room_allocations WHERE check_in_status = 'Checked In') AS checked_in_count,
          (SELECT COUNT(*)::int FROM room_allocations WHERE check_in_status = 'Checked Out') AS checked_out_count,
          (SELECT COALESCE(SUM(capacity), 0)::int FROM rooms WHERE is_active = TRUE) AS total_bed_capacity
      `),
    ]);

    const totals = totalsRes.rows[0] || {};
    const dayMap = { 1: 0, 2: 0, 3: 0 };
    const dayBreakdown = [1, 2, 3].map((d) => {
      const found = attSummaryRes.rows.find((r) => r.event_day === d);
      const present = found ? found.present_count : 0;
      dayMap[d] = present;
      const totalReg = totals.total_registered || 0;
      return {
        eventDay: d,
        label:
          d === 1
            ? 'Day 1 (27 Dec)'
            : d === 2
              ? 'Day 2 (28 Dec)'
              : 'Day 3 (29 Dec)',
        present,
        late: found ? found.late_count : 0,
        excused: found ? found.excused_count : 0,
        absent: Math.max(0, totalReg - present - (found ? found.excused_count : 0)),
        percentage: totalReg > 0 ? Math.round((present / totalReg) * 100) : 0,
      };
    });

    res.json({
      stats: {
        totalRegistered: totals.total_registered || 0,
        approvedParticipants: totals.approved_participants || 0,
        pendingVerification: totals.pending_verification || 0,
        rejectedDocuments: totals.rejected_documents || 0,
        day1Attendance: dayMap[1],
        day2Attendance: dayMap[2],
        day3Attendance: dayMap[3],
        notArrived: notArrivedRes.rows[0]?.not_arrived || 0,
      },
      recentRegistrations: recentRegistrationsRes.rows,
      recentVerifications: recentVerificationsRes.rows,
      recentAttendance: recentAttendanceRes.rows,
      dayWiseAttendance: dayBreakdown,
      stateDistribution: stateDistRes.rows,
      accommodationStats: accommodationStatsRes.rows[0] || {},
    });
  } catch (err) {
    next(err);
  }
});

export default router;
