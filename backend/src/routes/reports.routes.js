import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { query } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';

const router = Router();
router.use(authenticate);
router.use(requireRoles(PERMISSIONS.REPORTS_VIEW_EXPORT));

const REPORT_CATALOG = [
  { id: 'complete-participants', title: 'Complete Participant List' },
  { id: 'verified-participants', title: 'Verified Participant List' },
  { id: 'pending-verification', title: 'Pending Verification List' },
  { id: 'day1-attendance', title: 'Day 1 Attendance Report (27 Dec 2026)' },
  { id: 'day2-attendance', title: 'Day 2 Attendance Report (28 Dec 2026)' },
  { id: 'day3-attendance', title: 'Day 3 Attendance Report (29 Dec 2026)' },
  { id: 'three-day-attendance', title: 'Three-Day Attendance Summary' },
  { id: 'state-wise', title: 'State-wise Participant Report' },
  { id: 'district-wise', title: 'District-wise Participant Report' },
  { id: 'accommodation', title: 'Accommodation Report' },
  { id: 'certificate-eligibility', title: 'Certificate Eligibility Report' },
];

async function buildReportData(reportId) {
  switch (reportId) {
    case 'complete-participants':
    case 'verified-participants':
    case 'pending-verification': {
      const where =
        reportId === 'verified-participants'
          ? `WHERE p.overall_status = 'Approved'`
          : reportId === 'pending-verification'
            ? `WHERE p.overall_status IN ('Pending', 'Requires Review') OR p.identity_status = 'Pending'`
            : '';
      const res = await query(
        `SELECT p.registration_id, p.full_name, p.gender, p.mobile, p.email,
                p.state, p.district, p.registration_category,
                p.identity_status, p.overall_status
         FROM participants p
         ${where}
         ORDER BY LOWER(p.full_name) ASC`
      );
      return {
        title: REPORT_CATALOG.find((r) => r.id === reportId).title,
        columns: [
          { key: 'registration_id', label: 'Reg ID' },
          { key: 'full_name', label: 'Full Name' },
          { key: 'gender', label: 'Gender' },
          { key: 'mobile', label: 'Mobile' },
          { key: 'state', label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'registration_category', label: 'Category' },
          { key: 'identity_status', label: 'Verification' },
          { key: 'overall_status', label: 'Overall Status' },
        ],
        rows: res.rows,
      };
    }

    case 'day1-attendance':
    case 'day2-attendance':
    case 'day3-attendance': {
      const day = reportId === 'day1-attendance' ? 1 : reportId === 'day2-attendance' ? 2 : 3;
      const res = await query(
        `SELECT p.registration_id, p.full_name, p.state, p.district, p.mobile,
                COALESCE(a.status, 'Absent') AS attendance_status,
                a.marked_at, d.name AS desk_name, u.full_name AS marked_by
         FROM participants p
         LEFT JOIN attendance a ON a.participant_id = p.id AND a.event_day = $1
         LEFT JOIN desks d ON d.id = a.desk_id
         LEFT JOIN users u ON u.id = a.marked_by
         ORDER BY LOWER(p.full_name) ASC`,
        [day]
      );
      return {
        title: REPORT_CATALOG.find((r) => r.id === reportId).title,
        columns: [
          { key: 'registration_id', label: 'Reg ID' },
          { key: 'full_name', label: 'Full Name' },
          { key: 'state', label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'attendance_status', label: 'Status' },
          { key: 'desk_name', label: 'Desk' },
          { key: 'marked_by', label: 'Marked By' },
          { key: 'marked_at', label: 'Timestamp' },
        ],
        rows: res.rows,
      };
    }

    case 'three-day-attendance': {
      const res = await query(`
        SELECT p.registration_id, p.full_name, p.state, p.district,
               COALESCE(MAX(CASE WHEN a.event_day = 1 THEN a.status END), 'Absent') AS day1,
               COALESCE(MAX(CASE WHEN a.event_day = 2 THEN a.status END), 'Absent') AS day2,
               COALESCE(MAX(CASE WHEN a.event_day = 3 THEN a.status END), 'Absent') AS day3,
               COUNT(*) FILTER (WHERE a.status IN ('Present', 'Late'))::int AS days_attended
        FROM participants p
        LEFT JOIN attendance a ON a.participant_id = p.id
        GROUP BY p.id
        ORDER BY LOWER(p.full_name) ASC
      `);
      return {
        title: 'Three-Day Attendance Summary',
        columns: [
          { key: 'registration_id', label: 'Reg ID' },
          { key: 'full_name', label: 'Full Name' },
          { key: 'state', label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'day1', label: 'Day 1 (27 Dec)' },
          { key: 'day2', label: 'Day 2 (28 Dec)' },
          { key: 'day3', label: 'Day 3 (29 Dec)' },
          { key: 'days_attended', label: 'Days Attended' },
        ],
        rows: res.rows,
      };
    }

    case 'state-wise': {
      const res = await query(`
        SELECT state,
               COUNT(*)::int AS total_participants,
               COUNT(*) FILTER (WHERE overall_status = 'Approved')::int AS approved,
               COUNT(*) FILTER (WHERE overall_status IN ('Pending', 'Requires Review'))::int AS pending
        FROM participants
        GROUP BY state
        ORDER BY total_participants DESC, state ASC
      `);
      return {
        title: 'State-wise Participant Report',
        columns: [
          { key: 'state', label: 'State' },
          { key: 'total_participants', label: 'Total Registered' },
          { key: 'approved', label: 'Approved' },
          { key: 'pending', label: 'Pending / Review' },
        ],
        rows: res.rows,
      };
    }

    case 'district-wise': {
      const res = await query(`
        SELECT state, district,
               COUNT(*)::int AS total_participants,
               COUNT(*) FILTER (WHERE overall_status = 'Approved')::int AS approved
        FROM participants
        GROUP BY state, district
        ORDER BY state ASC, total_participants DESC, district ASC
      `);
      return {
        title: 'District-wise Participant Report',
        columns: [
          { key: 'state', label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'total_participants', label: 'Total Registered' },
          { key: 'approved', label: 'Approved' },
        ],
        rows: res.rows,
      };
    }

    case 'accommodation': {
      const res = await query(`
        SELECT p.registration_id, p.full_name, p.gender, p.state, p.mobile,
               p.accommodation_required,
               COALESCE(r.room_number, 'Unassigned') AS room_number,
               COALESCE(r.building_or_wing, '-') AS wing,
               COALESCE(ra.check_in_status, 'Pending Allocation') AS check_in_status
        FROM participants p
        LEFT JOIN room_allocations ra ON ra.participant_id = p.id
        LEFT JOIN rooms r ON r.id = ra.room_id
        WHERE p.accommodation_required = TRUE OR ra.id IS NOT NULL
        ORDER BY LOWER(p.full_name) ASC
      `);
      return {
        title: 'Accommodation Report',
        columns: [
          { key: 'registration_id', label: 'Reg ID' },
          { key: 'full_name', label: 'Full Name' },
          { key: 'gender', label: 'Gender' },
          { key: 'state', label: 'State' },
          { key: 'mobile', label: 'Mobile' },
          { key: 'room_number', label: 'Room No' },
          { key: 'wing', label: 'Wing/Building' },
          { key: 'check_in_status', label: 'Check-In Status' },
        ],
        rows: res.rows,
      };
    }

    case 'certificate-eligibility': {
      const res = await query(`
        SELECT p.registration_id, p.full_name, p.state, p.district, p.overall_status,
               COUNT(*) FILTER (WHERE a.status IN ('Present', 'Late'))::int AS days_attended,
               CASE
                 WHEN p.overall_status = 'Approved' AND COUNT(*) FILTER (WHERE a.status IN ('Present', 'Late')) >= 2
                 THEN 'Eligible'
                 ELSE 'Not Eligible'
               END AS certificate_status
        FROM participants p
        LEFT JOIN attendance a ON a.participant_id = p.id
        GROUP BY p.id
        ORDER BY LOWER(p.full_name) ASC
      `);
      return {
        title: 'Certificate Eligibility Report',
        columns: [
          { key: 'registration_id', label: 'Reg ID' },
          { key: 'full_name', label: 'Full Name' },
          { key: 'state', label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'overall_status', label: 'Registration Status' },
          { key: 'days_attended', label: 'Days Attended' },
          { key: 'certificate_status', label: 'Eligibility' },
        ],
        rows: res.rows,
      };
    }

    default: {
      const err = new Error('Unknown report type');
      err.statusCode = 404;
      throw err;
    }
  }
}

router.get('/', (_req, res) => {
  res.json({ reports: REPORT_CATALOG });
});

router.get('/:reportId', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'json').toLowerCase();
    const report = await buildReportData(req.params.reportId);

    if (format === 'json') {
      return res.json(report);
    }

    await recordAuditLog({
      actorUserPk: req.user.id,
      actorUserId: req.user.userId,
      actorRole: req.user.role,
      action: 'REPORT_EXPORTED',
      remarks: `Exported ${report.title} (${format.toUpperCase()})`,
      ipAddress: req.ip,
    });

    if (format === 'csv') {
      const header = report.columns.map((c) => `"${c.label}"`).join(',');
      const lines = report.rows.map((r) =>
        report.columns
          .map((c) => {
            const val = r[c.key] === null || r[c.key] === undefined ? '' : String(r[c.key]);
            return `"${val.replace(/"/g, '""')}"`;
          })
          .join(',')
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="brys-${req.params.reportId}.csv"`
      );
      return res.send([header, ...lines].join('\n'));
    }

    if (format === 'xlsx' || format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Report');
      sheet.columns = report.columns.map((c) => ({
        header: c.label,
        key: c.key,
        width: 22,
      }));
      report.rows.forEach((r) => sheet.addRow(r));
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="brys-${req.params.reportId}.xlsx"`
      );
      await workbook.xlsx.write(res);
      return res.end();
    }

    if (format === 'pdf') {
      const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="brys-${req.params.reportId}.pdf"`
      );
      doc.pipe(res);

      doc.fontSize(15).fillColor('#10213A').text('BRYS / RYPS CONTROL CENTRE — OFFICIAL REPORT', { align: 'left' });
      doc.fontSize(11).fillColor('#334155').text(`${report.title} | Bhartiya Rashtriya Yuva Sansad Winter Session (27–29 Dec 2026)`);
      doc.fontSize(9).fillColor('#64748B').text(`Generated: ${new Date().toISOString()} | Records: ${report.rows.length}`);
      doc.moveDown(0.8);

      const colWidth = Math.floor((doc.page.width - 72) / report.columns.length);
      let y = doc.y;

      const drawHeader = () => {
        doc.rect(36, y, doc.page.width - 72, 20).fill('#10213A');
        doc.fillColor('#FFFFFF').fontSize(8);
        report.columns.forEach((col, i) => {
          doc.text(col.label, 40 + i * colWidth, y + 6, {
            width: colWidth - 6,
            ellipsis: true,
          });
        });
        y += 22;
      };

      drawHeader();

      report.rows.forEach((row, idx) => {
        if (y > doc.page.height - 50) {
          doc.addPage();
          y = 36;
          drawHeader();
        }
        if (idx % 2 === 0) {
          doc.rect(36, y, doc.page.width - 72, 18).fill('#F8FAFC');
        }
        doc.fillColor('#0F172A').fontSize(8);
        report.columns.forEach((col, i) => {
          const val =
            row[col.key] === null || row[col.key] === undefined
              ? '-'
              : String(row[col.key]);
          doc.text(val, 40 + i * colWidth, y + 4, {
            width: colWidth - 6,
            ellipsis: true,
          });
        });
        y += 18;
      });

      doc.end();
      return;
    }

    res.status(400).json({ error: 'Unsupported export format. Use json, csv, xlsx, or pdf.' });
  } catch (err) {
    next(err);
  }
});

export default router;
