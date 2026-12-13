import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { PERMISSIONS, requireRoles } from '../middleware/rbac.js';
import { maskAadhaar, signDocumentToken } from '../utils/crypto.js';
import { recordAuditLog } from '../services/audit.js';
import { broadcastEvent } from '../services/realtime.js';
import { identityVerificationSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

function computeOverallStatus(identityStatus) {
  if (identityStatus === 'Rejected') return 'Rejected';
  if (identityStatus === 'Verified') return 'Approved';
  if (identityStatus === 'Mismatch' || identityStatus === 'Requires Review') {
    return 'Requires Review';
  }
  return 'Pending';
}

router.get(
  '/queue',
  requireRoles(PERMISSIONS.VERIFICATION_MANAGE),
  async (req, res, next) => {
    try {
      const { status = '' } = req.query;
      const conditions = [];
      const params = [];

      if (status) {
        params.push(status);
        conditions.push(`p.identity_status = $${params.length}`);
      } else {
        conditions.push(`p.identity_status IN ('Pending', 'Mismatch', 'Requires Review')`);
      }

      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rowsRes = await query(
        `SELECT p.id, p.registration_id, p.full_name, p.date_of_birth, p.gender,
                p.mobile, p.state, p.district, p.aadhaar_last4,
                p.identity_status, p.overall_status,
                v.name_matched, v.photo_matched, v.dob_matched, v.aadhaar_visually_inspected,
                v.identity_remarks, v.identity_verified_at,
                (SELECT pd.id FROM participant_documents pd WHERE pd.participant_id = p.id AND pd.doc_type = 'PASSPORT_PHOTO' AND pd.is_deleted = FALSE LIMIT 1) AS photo_doc_id,
                (SELECT pd.id FROM participant_documents pd WHERE pd.participant_id = p.id AND pd.doc_type = 'AADHAAR_DOC' AND pd.is_deleted = FALSE LIMIT 1) AS aadhaar_doc_id,
                (SELECT pd.id FROM participant_documents pd WHERE pd.participant_id = p.id AND pd.doc_type = 'SUPPORTING_DOC' AND pd.is_deleted = FALSE LIMIT 1) AS supporting_doc_id
         FROM participants p
         LEFT JOIN verifications v ON v.participant_id = p.id
         ${where}
         ORDER BY LOWER(p.full_name) ASC`,
        params
      );

      const items = rowsRes.rows.map((r) => ({
        ...r,
        aadhaar_masked: maskAadhaar(r.aadhaar_last4),
        photoUrl: r.photo_doc_id
          ? `/api/documents/${r.photo_doc_id}/view?token=${encodeURIComponent(
              signDocumentToken({ docId: r.photo_doc_id, userId: req.user.id, canDownload: false })
            )}`
          : null,
        aadhaarDocUrl: r.aadhaar_doc_id
          ? `/api/documents/${r.aadhaar_doc_id}/view?token=${encodeURIComponent(
              signDocumentToken({ docId: r.aadhaar_doc_id, userId: req.user.id, canDownload: false })
            )}`
          : null,
        supportingDocUrl: r.supporting_doc_id
          ? `/api/documents/${r.supporting_doc_id}/view?token=${encodeURIComponent(
              signDocumentToken({ docId: r.supporting_doc_id, userId: req.user.id, canDownload: false })
            )}`
          : null,
      }));

      res.json({
        items,
        uidaiComplianceNotice:
          'Visual inspection of an uploaded Aadhaar image checks document consistency only and does NOT establish cryptographic authenticity. Unauthorised Aadhaar CIDR lookups or OTP checks are prohibited.',
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/:participantId/identity',
  requireRoles(PERMISSIONS.VERIFICATION_MANAGE),
  async (req, res, next) => {
    try {
      const data = identityVerificationSchema.parse(req.body);

      const updated = await withTransaction(async (client) => {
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

        await client.query(
          `INSERT INTO verifications (
            participant_id, name_matched, photo_matched, dob_matched, aadhaar_visually_inspected,
            identity_status, identity_remarks, identity_verified_by, identity_verified_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),NOW())
          ON CONFLICT (participant_id) DO UPDATE SET
            name_matched = EXCLUDED.name_matched,
            photo_matched = EXCLUDED.photo_matched,
            dob_matched = EXCLUDED.dob_matched,
            aadhaar_visually_inspected = EXCLUDED.aadhaar_visually_inspected,
            identity_status = EXCLUDED.identity_status,
            identity_remarks = EXCLUDED.identity_remarks,
            identity_verified_by = EXCLUDED.identity_verified_by,
            identity_verified_at = NOW(),
            updated_at = NOW()`,
          [
            participant.id,
            Boolean(data.nameMatched),
            Boolean(data.photoMatched),
            Boolean(data.dobMatched),
            Boolean(data.aadhaarVisuallyInspected),
            data.identityStatus,
            data.identityRemarks || null,
            req.user.id,
          ]
        );

        const nextOverall = computeOverallStatus(data.identityStatus);

        await client.query(
          `UPDATE participants
           SET identity_status = $1, overall_status = $2, updated_at = NOW()
           WHERE id = $3`,
          [data.identityStatus, nextOverall, participant.id]
        );

        return { participant, overallStatus: nextOverall };
      });

      await recordAuditLog({
        actorUserPk: req.user.id,
        actorUserId: req.user.userId,
        actorRole: req.user.role,
        action: 'IDENTITY_VERIFICATION_UPDATED',
        participantId: updated.participant.id,
        participantRegId: updated.participant.registration_id,
        remarks: `Identity/Photo/Aadhaar marked ${data.identityStatus}${data.identityRemarks ? `: ${data.identityRemarks}` : ''}`,
        ipAddress: req.ip,
      });

      broadcastEvent('verification:updated', {
        participantId: updated.participant.id,
        identityStatus: data.identityStatus,
        overallStatus: updated.overallStatus,
      });

      res.json({
        ok: true,
        identityStatus: data.identityStatus,
        overallStatus: updated.overallStatus,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
