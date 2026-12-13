import { Router } from 'express';
import multer from 'multer';
import ExcelJS from 'exceljs';
import { Readable } from 'stream';
import { query, withTransaction } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import {
  PERMISSIONS,
  ROLES,
  canDownloadDocument,
  canViewDocument,
  requireRoles,
} from '../middleware/rbac.js';
import {
  decryptAadhaar,
  encryptAadhaar,
  generateOpaqueToken,
  maskAadhaar,
  sha256,
  signDocumentToken,
} from '../utils/crypto.js';
import {
  deletePrivateDocument,
  uploadPrivateDocument,
} from '../services/storage.js';
import { recordAuditLog } from '../services/audit.js';
import { broadcastEvent } from '../services/realtime.js';
import { arrivalUpdateSchema, participantSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP, or PDF files are allowed'));
    }
  },
});

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function calculateAge(dob) {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const ref = new Date('2026-12-27');
  let age = ref.getFullYear() - birth.getFullYear();
  const m = ref.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && ref.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

function buildDocUrl(docId, user, docType) {
  const canDownload = canDownloadDocument(user, docType);
  const token = signDocumentToken({
    docId,
    userId: user.id,
    canDownload,
  });
  return `/api/documents/${docId}/view?token=${encodeURIComponent(token)}`;
}

async function generateRegistrationId(client) {
  const seqRes = await client.query(
    `SELECT nextval('registration_id_seq')::int AS seq`
  );
  const num = seqRes.rows[0].seq;
  return `BRYS2026-${String(num).padStart(4, '0')}`;
}

async function saveSingleUploadedDoc(
  client,
  participantId,
  registrationId,
  file,
  docType,
  userId
) {
  if (!file) return null;

  const ext =
    file.mimetype === 'application/pdf'
      ? 'pdf'
      : file.mimetype === 'image/png'
        ? 'png'
        : file.mimetype === 'image/webp'
          ? 'webp'
          : 'jpg';
  const objectPath = `participants/${registrationId}/${docType.toLowerCase()}-${Date.now()}.${ext}`;

  const prevDocs = await client.query(
    `UPDATE participant_documents
     SET is_deleted = TRUE, deleted_at = NOW()
     WHERE participant_id = $1 AND doc_type = $2 AND is_deleted = FALSE
     RETURNING storage_provider, bucket_name, object_path`,
    [participantId, docType]
  );

  const stored = await uploadPrivateDocument({
    objectPath,
    buffer: file.buffer,
    mimeType: file.mimetype,
  });

  const ins = await client.query(
    `INSERT INTO participant_documents (
      participant_id, doc_type, storage_provider, bucket_name, object_path,
      original_filename, mime_type, file_size, sha256_checksum, uploaded_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING id, doc_type, original_filename, mime_type, file_size, created_at`,
    [
      participantId,
      docType,
      stored.provider,
      stored.bucket,
      stored.objectPath,
      file.originalname,
      file.mimetype,
      file.size,
      sha256(file.buffer),
      userId,
    ]
  );

  for (const old of prevDocs.rows) {
    await deletePrivateDocument({
      provider: old.storage_provider,
      bucket: old.bucket_name,
      objectPath: old.object_path,
    }).catch(() => {});
  }

  return ins.rows[0];
}

async function saveUploadedDocs(client, participantId, registrationId, files, userId) {
  const mapping = [
    { field: 'passportPhoto', docType: 'PASSPORT_PHOTO' },
    { field: 'aadhaarDoc', docType: 'AADHAAR_DOC' },
    { field: 'supportingDoc', docType: 'SUPPORTING_DOC' },
  ];

  for (const { field, docType } of mapping) {
    const file = files?.[field]?.[0];
    if (!file) continue;
    await saveSingleUploadedDoc(
      client,
      participantId,
      registrationId,
      file,
      docType,
      userId
    );
  }
}

router.get(
  '/filters',
  requireRoles(PERMISSIONS.PARTICIPANTS_VIEW),
  async (_req, res, next) => {
    try {
      const [states, districts, categories] = await Promise.all([
        query('SELECT DISTINCT state FROM participants ORDER BY state ASC'),
        query('SELECT DISTINCT district FROM participants ORDER BY district ASC'),
        query(
          'SELECT DISTINCT registration_category FROM participants ORDER BY registration_category ASC'
        ),
      ]);
      res.json({
        states: states.rows.map((r) => r.state),
        districts: districts.rows.map((r) => r.district),
        categories: categories.rows.map((r) => r.registration_category),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/emergency-list',
  requireRoles(PERMISSIONS.PARTICIPANTS_VIEW),
  async (req, res, next) => {
    try {
      const rowsRes = await query(
        `SELECT registration_id, full_name, state, district, mobile,
                overall_status, accommodation_required
         FROM participants
         ORDER BY LOWER(full_name) ASC`
      );
      const headers = [
        'Registration ID',
        'Full Name',
        'State',
        'District',
        'Mobile',
        'Overall Status',
        'Accommodation Required',
      ];
      const csvLines = [
        headers.join(','),
        ...rowsRes.rows.map((r) =>
          [
            r.registration_id,
            r.full_name,
            r.state,
            r.district,
            r.mobile,
            r.overall_status,
            r.accommodation_required ? 'Yes' : 'No',
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(',')
        ),
      ];

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'EMERGENCY_LIST_DOWNLOADED',
        remarks: `Downloaded minimal emergency list (${rowsRes.rows.length} participants)`,
        ipAddress: req.ip,
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="brys-2026-emergency-participant-list.csv"'
      );
      res.send(csvLines.join('\n'));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/export',
  requireRoles(PERMISSIONS.REPORTS_VIEW_EXPORT),
  async (req, res, next) => {
    try {
      const rowsRes = await query(
        `SELECT p.registration_id, p.full_name, p.date_of_birth, p.gender, p.mobile, p.email,
                p.state, p.district, p.registration_category, p.identity_status,
                p.overall_status, p.accommodation_required,
                p.reporting_date, p.reporting_time,
                MAX(CASE WHEN a.event_day = 1 THEN a.status END) AS day1_status,
                MAX(CASE WHEN a.event_day = 2 THEN a.status END) AS day2_status,
                MAX(CASE WHEN a.event_day = 3 THEN a.status END) AS day3_status
         FROM participants p
         LEFT JOIN attendance a ON a.participant_id = p.id
         GROUP BY p.id
         ORDER BY LOWER(p.full_name) ASC`
      );

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Participants');
      sheet.columns = [
        { header: 'Registration ID', key: 'registration_id', width: 18 },
        { header: 'Full Name', key: 'full_name', width: 26 },
        { header: 'Gender', key: 'gender', width: 12 },
        { header: 'Mobile', key: 'mobile', width: 16 },
        { header: 'Email', key: 'email', width: 26 },
        { header: 'State', key: 'state', width: 18 },
        { header: 'District', key: 'district', width: 18 },
        { header: 'Category', key: 'registration_category', width: 16 },
        { header: 'Verification Status', key: 'identity_status', width: 18 },
        { header: 'Overall Status', key: 'overall_status', width: 16 },
        { header: 'Accommodation', key: 'accommodation', width: 14 },
        { header: 'Day 1 (27 Dec)', key: 'day1_status', width: 15 },
        { header: 'Day 2 (28 Dec)', key: 'day2_status', width: 15 },
        { header: 'Day 3 (29 Dec)', key: 'day3_status', width: 15 },
      ];

      rowsRes.rows.forEach((r) => {
        sheet.addRow({
          ...r,
          accommodation: r.accommodation_required ? 'Yes' : 'No',
          day1_status: r.day1_status || 'Absent',
          day2_status: r.day2_status || 'Absent',
          day3_status: r.day3_status || 'Absent',
        });
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'PARTICIPANTS_EXCEL_EXPORTED',
        remarks: `Exported ${rowsRes.rows.length} participant records`,
        ipAddress: req.ip,
      });

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="brys-2026-participants.xlsx"'
      );
      await workbook.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/import',
  requireRoles(PERMISSIONS.PARTICIPANTS_CREATE_EDIT),
  importUpload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Excel or CSV file is required' });
      }

      const workbook = new ExcelJS.Workbook();
      const lowerName = (req.file.originalname || '').toLowerCase();
      if (lowerName.endsWith('.csv')) {
        await workbook.csv.read(Readable.from(req.file.buffer));
      } else {
        await workbook.xlsx.load(req.file.buffer);
      }

      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return res.status(400).json({ error: 'No worksheet found in uploaded file' });
      }

      const headerRow = sheet.getRow(1);
      const colMap = {};
      headerRow.eachCell((cell, colNum) => {
        const key = String(cell.value || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');
        colMap[key] = colNum;
      });

      const getVal = (row, ...aliases) => {
        for (const a of aliases) {
          const idx = colMap[a];
          if (idx) {
            const v = row.getCell(idx).value;
            if (v && typeof v === 'object' && v.text) return String(v.text).trim();
            if (v !== null && v !== undefined) return String(v).trim();
          }
        }
        return '';
      };

      const rowsToInsert = [];
      const errors = [];

      sheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const fullName = getVal(row, 'fullname', 'name');
        const mobile = getVal(row, 'mobile', 'mobilenumber', 'phone');
        const state = getVal(row, 'state');
        const district = getVal(row, 'district');
        if (!fullName && !mobile) return;

        const parsed = participantSchema.safeParse({
          fullName,
          dateOfBirth: getVal(row, 'dateofbirth', 'dob'),
          gender: getVal(row, 'gender') || 'Male',
          mobile,
          email: getVal(row, 'email', 'emailaddress'),
          state,
          district,
          accommodationRequired: ['yes', 'true', '1'].includes(
            getVal(row, 'accommodationrequired', 'accommodation').toLowerCase()
          ),
          registrationCategory:
            getVal(row, 'registrationcategory', 'category') || 'Delegate',
          specialRequirements: getVal(row, 'specialrequirements'),
        });

        if (!parsed.success) {
          errors.push({
            row: rowNumber,
            error: parsed.error.errors.map((e) => e.message).join(', '),
          });
        } else {
          rowsToInsert.push(parsed.data);
        }
      });

      if (rowsToInsert.length === 0) {
        return res.status(400).json({
          error: 'No valid participant rows found',
          rowErrors: errors,
        });
      }

      const created = await withTransaction(async (client) => {
        const results = [];
        for (const data of rowsToInsert) {
          const regId = await generateRegistrationId(client);
          const refToken = generateOpaqueToken(16);
          const pRes = await client.query(
            `INSERT INTO participants (
              registration_id, qr_token, full_name, date_of_birth, gender, mobile, email,
              state, district, accommodation_required, registration_category, special_requirements, created_by
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
            RETURNING id, registration_id, full_name`,
            [
              regId,
              refToken,
              data.fullName,
              data.dateOfBirth || null,
              data.gender,
              data.mobile,
              data.email || null,
              data.state,
              data.district,
              data.accommodationRequired,
              data.registrationCategory,
              data.specialRequirements || null,
              req.user.id,
            ]
          );
          await client.query(
            `INSERT INTO verifications (participant_id) VALUES ($1)`,
            [pRes.rows[0].id]
          );
          results.push(pRes.rows[0]);
        }
        return results;
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'BULK_PARTICIPANTS_IMPORTED',
        remarks: `Imported ${created.length} participants (${errors.length} skipped)`,
        ipAddress: req.ip,
      });

      broadcastEvent('participants:changed', { count: created.length });

      res.status(201).json({
        importedCount: created.length,
        skippedCount: errors.length,
        rowErrors: errors,
        participants: created,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/',
  requireRoles(PERMISSIONS.PARTICIPANTS_VIEW),
  async (req, res, next) => {
    try {
      const {
        q = '',
        state = '',
        district = '',
        gender = '',
        identityStatus = '',
        overallStatus = '',
        attendanceDay = '',
        attendanceStatus = '',
        sort = 'name_asc',
        page = '1',
        limit = '25',
      } = req.query;

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 25));
      const offset = (pageNum - 1) * limitNum;

      const conditions = [];
      const params = [];

      if (q.trim()) {
        params.push(`%${q.trim()}%`);
        const idx = params.length;
        conditions.push(
          `(p.full_name ILIKE $${idx} OR p.registration_id ILIKE $${idx} OR p.mobile ILIKE $${idx} OR COALESCE(p.email, '') ILIKE $${idx})`
        );
      }
      if (state) {
        params.push(state);
        conditions.push(`p.state = $${params.length}`);
      }
      if (district) {
        params.push(district);
        conditions.push(`p.district = $${params.length}`);
      }
      if (gender) {
        params.push(gender);
        conditions.push(`p.gender = $${params.length}`);
      }
      if (identityStatus) {
        params.push(identityStatus);
        conditions.push(`p.identity_status = $${params.length}`);
      }
      if (overallStatus) {
        params.push(overallStatus);
        conditions.push(`p.overall_status = $${params.length}`);
      }
      if (attendanceDay && attendanceStatus) {
        const dayNum = parseInt(attendanceDay, 10);
        if ([1, 2, 3].includes(dayNum)) {
          params.push(dayNum);
          const dayIdx = params.length;
          if (attendanceStatus === 'Absent') {
            conditions.push(
              `NOT EXISTS (SELECT 1 FROM attendance a WHERE a.participant_id = p.id AND a.event_day = $${dayIdx} AND a.status IN ('Present', 'Late', 'Excused'))`
            );
          } else {
            params.push(attendanceStatus);
            const stIdx = params.length;
            conditions.push(
              `EXISTS (SELECT 1 FROM attendance a WHERE a.participant_id = p.id AND a.event_day = $${dayIdx} AND a.status = $${stIdx})`
            );
          }
        }
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const orderClause =
        sort === 'name_desc'
          ? 'ORDER BY LOWER(p.full_name) DESC, p.registration_id DESC'
          : 'ORDER BY LOWER(p.full_name) ASC, p.registration_id ASC';

      const countRes = await query(
        `SELECT COUNT(*)::int AS total FROM participants p ${whereClause}`,
        params
      );
      const total = countRes.rows[0].total;

      params.push(limitNum, offset);
      const rowsRes = await query(
        `SELECT p.id, p.registration_id, p.full_name, p.date_of_birth, p.gender,
                p.mobile, p.email, p.state, p.district, p.registration_category,
                p.identity_status, p.overall_status,
                p.accommodation_required, p.created_at,
                ra.room_id, ra.check_in_status, r.room_number,
                (SELECT pd.id FROM participant_documents pd
                 WHERE pd.participant_id = p.id AND pd.doc_type = 'PASSPORT_PHOTO' AND pd.is_deleted = FALSE
                 LIMIT 1) AS photo_doc_id,
                (SELECT a1.status FROM attendance a1 WHERE a1.participant_id = p.id AND a1.event_day = 1 LIMIT 1) AS day1_status,
                (SELECT a2.status FROM attendance a2 WHERE a2.participant_id = p.id AND a2.event_day = 2 LIMIT 1) AS day2_status,
                (SELECT a3.status FROM attendance a3 WHERE a3.participant_id = p.id AND a3.event_day = 3 LIMIT 1) AS day3_status
         FROM participants p
         LEFT JOIN room_allocations ra ON ra.participant_id = p.id
         LEFT JOIN rooms r ON r.id = ra.room_id
         ${whereClause}
         ${orderClause}
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params
      );

      const items = rowsRes.rows.map((r) => ({
        id: r.id,
        registration_id: r.registration_id,
        full_name: r.full_name,
        age: calculateAge(r.date_of_birth),
        gender: r.gender,
        mobile: r.mobile,
        email: r.email,
        state: r.state,
        district: r.district,
        registration_category: r.registration_category,
        identity_status: r.identity_status,
        overall_status: r.overall_status,
        accommodation_required: r.accommodation_required,
        room_number: r.room_number || null,
        check_in_status: r.check_in_status || null,
        passportPhotoUrl: r.photo_doc_id
          ? buildDocUrl(r.photo_doc_id, req.user, 'PASSPORT_PHOTO')
          : null,
        attendanceSummary: {
          day1: r.day1_status || 'Absent',
          day2: r.day2_status || 'Absent',
          day3: r.day3_status || 'Absent',
        },
        created_at: r.created_at,
      }));

      res.json({
        items,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total,
          totalPages: Math.max(1, Math.ceil(total / limitNum)),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/:id',
  requireRoles(PERMISSIONS.PARTICIPANTS_VIEW),
  async (req, res, next) => {
    try {
      const pRes = await query('SELECT * FROM participants WHERE id = $1', [
        req.params.id,
      ]);
      const p = pRes.rows[0];
      if (!p) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      const [docsRes, verRes, attRes, attHistRes, roomRes] =
        await Promise.all([
          query(
            `SELECT id, doc_type, original_filename, mime_type, file_size, created_at
             FROM participant_documents
             WHERE participant_id = $1 AND is_deleted = FALSE`,
            [p.id]
          ),
          query(
            `SELECT v.*, iu.full_name AS identity_verified_by_name
             FROM verifications v
             LEFT JOIN users iu ON iu.id = v.identity_verified_by
             WHERE v.participant_id = $1`,
            [p.id]
          ),
          query(
            `SELECT a.*, d.name AS desk_name, d.code AS desk_code,
                    u.full_name AS volunteer_name, u.user_id AS volunteer_user_id,
                    cu.full_name AS corrected_by_name
             FROM attendance a
             LEFT JOIN desks d ON d.id = a.desk_id
             LEFT JOIN users u ON u.id = a.marked_by
             LEFT JOIN users cu ON cu.id = a.corrected_by
             WHERE a.participant_id = $1
             ORDER BY a.event_day ASC`,
            [p.id]
          ),
          query(
            `SELECT ah.*, u.full_name AS changed_by_name
             FROM attendance_history ah
             LEFT JOIN users u ON u.id = ah.changed_by
             WHERE ah.participant_id = $1
             ORDER BY ah.changed_at DESC`,
            [p.id]
          ),
          query(
            `SELECT ra.*, r.room_number, r.building_or_wing, r.capacity
             FROM room_allocations ra
             JOIN rooms r ON r.id = ra.room_id
             WHERE ra.participant_id = $1`,
            [p.id]
          ),
        ]);

      const documents = docsRes.rows
        .filter((d) => canViewDocument(req.user, d.doc_type))
        .map((d) => ({
          id: d.id,
          docType: d.doc_type,
          originalFilename: d.original_filename,
          mimeType: d.mime_type,
          fileSize: d.file_size,
          createdAt: d.created_at,
          canDownload: canDownloadDocument(req.user, d.doc_type),
          url: buildDocUrl(d.id, req.user, d.doc_type),
        }));

      const isHospitalityOnly = false;
      const passportDoc = documents.find((d) => d.docType === 'PASSPORT_PHOTO');

      const sanitizedParticipant = {
        id: p.id,
        registration_id: p.registration_id,
        full_name: p.full_name,
        date_of_birth: p.date_of_birth,
        age: calculateAge(p.date_of_birth),
        gender: p.gender,
        mobile: p.mobile,
        email: p.email,
        state: p.state,
        district: p.district,
        aadhaar_masked: isHospitalityOnly ? null : maskAadhaar(p.aadhaar_last4),
        has_aadhaar_number: isHospitalityOnly ? false : Boolean(p.aadhaar_encrypted),
        aadhaar_collected_consent: p.aadhaar_collected_consent,
        accommodation_required: p.accommodation_required,
        reporting_date: p.reporting_date,
        reporting_time: p.reporting_time,
        registration_category: p.registration_category,
        special_requirements: p.special_requirements,
        admin_remarks: p.admin_remarks,
        arrival_info: p.arrival_info,
        identity_status: p.identity_status,
        overall_status: p.overall_status,
        passportPhotoUrl: passportDoc?.url || null,
        created_at: p.created_at,
        updated_at: p.updated_at,
      };

      res.json({
        participant: sanitizedParticipant,
        documents,
        verification: verRes.rows[0] || null,
        attendance: attRes.rows,
        attendanceHistory: attHistRes.rows,
        roomAllocation: roomRes.rows[0] || null,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/arrival',
  requireRoles(PERMISSIONS.HOSPITALITY_MANAGE),
  async (req, res, next) => {
    try {
      const data = arrivalUpdateSchema.parse(req.body);
      const upd = await query(
        `UPDATE participants
         SET reporting_date = COALESCE($1::date, reporting_date),
             reporting_time = COALESCE($2::varchar, reporting_time),
             arrival_info = COALESCE($3::text, arrival_info),
             accommodation_required = COALESCE($4::boolean, accommodation_required),
             updated_at = NOW()
         WHERE id = $5
         RETURNING id, registration_id, reporting_date, reporting_time, arrival_info, accommodation_required`,
        [
          data.reportingDate === '' ? null : data.reportingDate ?? null,
          data.reportingTime === '' ? null : data.reportingTime ?? null,
          data.arrivalInfo === '' ? null : data.arrivalInfo ?? null,
          data.accommodationRequired ?? null,
          req.params.id,
        ]
      );
      if (!upd.rows[0]) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      broadcastEvent('participants:changed', { id: req.params.id });
      res.json({ participant: upd.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/documents',
  requireRoles(PERMISSIONS.PARTICIPANTS_UPLOAD_DOCS),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const docType = req.body.docType;
      if (!['PASSPORT_PHOTO', 'AADHAAR_DOC', 'SUPPORTING_DOC'].includes(docType)) {
        return res.status(400).json({ error: 'Invalid docType' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'File is required' });
      }

      const pRes = await query(
        'SELECT id, registration_id, full_name FROM participants WHERE id = $1',
        [req.params.id]
      );
      const p = pRes.rows[0];
      if (!p) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      const saved = await withTransaction(async (client) => {
        return saveSingleUploadedDoc(
          client,
          p.id,
          p.registration_id,
          req.file,
          docType,
          req.user.id
        );
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'DOCUMENT_UPLOADED',
        participantId: p.id,
        participantRegId: p.registration_id,
        remarks: `Uploaded ${docType} (${req.file.originalname})`,
        ipAddress: req.ip,
      });

      broadcastEvent('participants:changed', { id: p.id });

      res.status(201).json({
        document: {
          id: saved.id,
          docType: saved.doc_type,
          originalFilename: saved.original_filename,
          mimeType: saved.mime_type,
          fileSize: saved.file_size,
          createdAt: saved.created_at,
          canDownload: canDownloadDocument(req.user, saved.doc_type),
          url: buildDocUrl(saved.id, req.user, saved.doc_type),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:id/aadhaar-reveal',
  requireRoles(ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM),
  async (req, res, next) => {
    try {
      const pRes = await query(
        'SELECT id, registration_id, aadhaar_encrypted FROM participants WHERE id = $1',
        [req.params.id]
      );
      const p = pRes.rows[0];
      if (!p) return res.status(404).json({ error: 'Participant not found' });
      if (!p.aadhaar_encrypted) {
        return res
          .status(404)
          .json({ error: 'No Aadhaar number stored for this participant' });
      }

      const aadhaarNumber = decryptAadhaar(p.aadhaar_encrypted);
      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'AADHAAR_NUMBER_REVEALED',
        participantId: p.id,
        participantRegId: p.registration_id,
        remarks: 'Authorised temporary view of Aadhaar number',
        ipAddress: req.ip,
      });

      res.json({ aadhaarNumber });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/',
  requireRoles(PERMISSIONS.PARTICIPANTS_CREATE_EDIT),
  upload.fields([
    { name: 'passportPhoto', maxCount: 1 },
    { name: 'aadhaarDoc', maxCount: 1 },
    { name: 'supportingDoc', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const bodyPayload = {
        ...req.body,
        accommodationRequired:
          req.body.accommodationRequired === true ||
          req.body.accommodationRequired === 'true',
        aadhaarCollectedConsent:
          req.body.aadhaarCollectedConsent === true ||
          req.body.aadhaarCollectedConsent === 'true',
      };
      const data = participantSchema.parse(bodyPayload);
      const aadhaarEnc = data.aadhaarNumber
        ? encryptAadhaar(data.aadhaarNumber)
        : null;

      const created = await withTransaction(async (client) => {
        const regId = await generateRegistrationId(client);
        const refToken = generateOpaqueToken(16);

        const pRes = await client.query(
          `INSERT INTO participants (
            registration_id, qr_token, full_name, date_of_birth, gender, mobile, email,
            state, district, aadhaar_last4, aadhaar_encrypted, aadhaar_hash, aadhaar_collected_consent,
            accommodation_required, reporting_date, reporting_time, registration_category,
            special_requirements, admin_remarks, arrival_info, created_by
          ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,
            $8,$9,$10,$11,$12,$13,
            $14,$15,$16,$17,
            $18,$19,$20,$21
          ) RETURNING *`,
          [
            regId,
            refToken,
            data.fullName,
            data.dateOfBirth || null,
            data.gender,
            data.mobile,
            data.email || null,
            data.state,
            data.district,
            aadhaarEnc?.last4 || null,
            aadhaarEnc?.encrypted || null,
            aadhaarEnc?.hash || null,
            Boolean(data.aadhaarCollectedConsent),
            data.accommodationRequired,
            data.reportingDate || null,
            data.reportingTime || null,
            data.registrationCategory,
            data.specialRequirements || null,
            data.adminRemarks || null,
            data.arrivalInfo || null,
            req.user.id,
          ]
        );
        const participant = pRes.rows[0];

        await client.query(
          `INSERT INTO verifications (participant_id) VALUES ($1)`,
          [participant.id]
        );

        await saveUploadedDocs(
          client,
          participant.id,
          participant.registration_id,
          req.files,
          req.user.id
        );

        return participant;
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'PARTICIPANT_CREATED',
        participantId: created.id,
        participantRegId: created.registration_id,
        remarks: `Registered ${created.full_name} (${created.registration_id})`,
        ipAddress: req.ip,
      });

      broadcastEvent('participants:changed', {
        id: created.id,
        registrationId: created.registration_id,
      });

      res.status(201).json({
        participant: {
          id: created.id,
          registration_id: created.registration_id,
          full_name: created.full_name,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id',
  requireRoles(PERMISSIONS.PARTICIPANTS_CREATE_EDIT),
  upload.fields([
    { name: 'passportPhoto', maxCount: 1 },
    { name: 'aadhaarDoc', maxCount: 1 },
    { name: 'supportingDoc', maxCount: 1 },
  ]),
  async (req, res, next) => {
    try {
      const existingRes = await query(
        'SELECT * FROM participants WHERE id = $1',
        [req.params.id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      const bodyPayload = {
        ...req.body,
        accommodationRequired:
          req.body.accommodationRequired === true ||
          req.body.accommodationRequired === 'true',
        aadhaarCollectedConsent:
          req.body.aadhaarCollectedConsent === true ||
          req.body.aadhaarCollectedConsent === 'true',
      };
      const data = participantSchema.parse(bodyPayload);
      const aadhaarEnc = data.aadhaarNumber
        ? encryptAadhaar(data.aadhaarNumber)
        : null;

      await withTransaction(async (client) => {
        if (existing.gender !== data.gender) {
          const allocationRes = await client.query(
            `SELECT r.gender_restriction
             FROM room_allocations ra
             JOIN rooms r ON r.id = ra.room_id
             WHERE ra.participant_id = $1`,
            [existing.id]
          );
          const genderRestriction = allocationRes.rows[0]?.gender_restriction;
          if (genderRestriction && genderRestriction !== 'Any' && genderRestriction !== data.gender) {
            const err = new Error(
              `Cannot change gender while assigned to a ${genderRestriction.toLowerCase()}-only room`
            );
            err.statusCode = 409;
            throw err;
          }
        }

        await client.query(
          `UPDATE participants SET
            full_name = $1,
            date_of_birth = $2,
            gender = $3,
            mobile = $4,
            email = $5,
            state = $6,
            district = $7,
            aadhaar_last4 = COALESCE($8, aadhaar_last4),
            aadhaar_encrypted = COALESCE($9, aadhaar_encrypted),
            aadhaar_hash = COALESCE($10, aadhaar_hash),
            aadhaar_collected_consent = $11,
            accommodation_required = $12,
            reporting_date = $13,
            reporting_time = $14,
            registration_category = $15,
            special_requirements = $16,
            admin_remarks = $17,
            arrival_info = $18,
            updated_at = NOW()
           WHERE id = $19`,
          [
            data.fullName,
            data.dateOfBirth || null,
            data.gender,
            data.mobile,
            data.email || null,
            data.state,
            data.district,
            aadhaarEnc?.last4 || null,
            aadhaarEnc?.encrypted || null,
            aadhaarEnc?.hash || null,
            Boolean(data.aadhaarCollectedConsent),
            data.accommodationRequired,
            data.reportingDate || null,
            data.reportingTime || null,
            data.registrationCategory,
            data.specialRequirements || null,
            data.adminRemarks || null,
            data.arrivalInfo || null,
            existing.id,
          ]
        );

        await saveUploadedDocs(
          client,
          existing.id,
          existing.registration_id,
          req.files,
          req.user.id
        );
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'PARTICIPANT_UPDATED',
        participantId: existing.id,
        participantRegId: existing.registration_id,
        remarks: `Updated profile details for ${data.fullName}`,
        ipAddress: req.ip,
      });

      broadcastEvent('participants:changed', { id: existing.id });

      res.json({ ok: true, id: existing.id });
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/:id',
  requireRoles(PERMISSIONS.PARTICIPANTS_DELETE),
  async (req, res, next) => {
    try {
      const pRes = await query(
        'SELECT id, registration_id, full_name FROM participants WHERE id = $1',
        [req.params.id]
      );
      const participant = pRes.rows[0];
      if (!participant) {
        return res.status(404).json({ error: 'Participant not found' });
      }

      const docsRes = await query(
        'SELECT storage_provider, bucket_name, object_path FROM participant_documents WHERE participant_id = $1',
        [participant.id]
      );

      for (const doc of docsRes.rows) {
        await deletePrivateDocument({
          provider: doc.storage_provider,
          bucket: doc.bucket_name,
          objectPath: doc.object_path,
        }).catch(() => {});
      }

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'PARTICIPANT_DELETED',
        participantRegId: participant.registration_id,
        remarks: `Deleted participant ${participant.full_name} (${participant.registration_id})`,
        ipAddress: req.ip,
      });

      await query('DELETE FROM participants WHERE id = $1', [participant.id]);
      broadcastEvent('participants:changed', { deletedId: participant.id });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
