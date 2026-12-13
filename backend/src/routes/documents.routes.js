import { Router } from 'express';
import { query } from '../db/pool.js';
import { verifyDocumentToken } from '../utils/crypto.js';
import { getPrivateDocumentStreamOrUrl } from '../services/storage.js';
import { recordAuditLog } from '../services/audit.js';
import { authenticate } from '../middleware/auth.js';
import { canDownloadDocument, canViewDocument } from '../middleware/rbac.js';

const router = Router();

// Signed, time-limited private URL endpoint for viewing or downloading documents
router.get('/:docId/view', async (req, res, next) => {
  try {
    const token = req.query.token;
    const download = req.query.download === '1';

    let verified = null;
    if (token) {
      verified = verifyDocumentToken(String(token));
      if (!verified || verified.docId !== req.params.docId) {
        return res.status(403).json({ error: 'Invalid or expired document URL' });
      }
      if (download && !verified.canDownload) {
        return res.status(403).json({
          error: 'Your role is not permitted to download this document',
        });
      }
    } else {
      // Fallback: require active cookie session + RBAC check
      await new Promise((resolve, reject) => {
        authenticate(req, res, (err) => (err ? reject(err) : resolve()));
      });
      if (!req.user) return;
    }

    const docRes = await query(
      `SELECT d.*, p.registration_id
       FROM participant_documents d
       JOIN participants p ON p.id = d.participant_id
       WHERE d.id = $1 AND d.is_deleted = FALSE`,
      [req.params.docId]
    );
    const doc = docRes.rows[0];
    if (!doc) {
      return res.status(404).json({ error: 'Document not found' });
    }

    if (!verified && req.user) {
      if (!canViewDocument(req.user, doc.doc_type)) {
        return res.status(403).json({ error: 'Access to this document is restricted' });
      }
      if (download && !canDownloadDocument(req.user, doc.doc_type)) {
        return res.status(403).json({ error: 'Download not permitted for your role' });
      }
    }

    const result = await getPrivateDocumentStreamOrUrl({
      provider: doc.storage_provider,
      bucket: doc.bucket_name,
      objectPath: doc.object_path,
    });

    if (!result) {
      return res.status(404).json({ error: 'Document file missing in private storage' });
    }

    if (download) {
      await recordAuditLog({
        actorUserPk: verified?.userId || req.user?.id || null,
        actorUserId: req.user?.userId || null,
        actorRole: req.user?.role || null,
        action: 'DOCUMENT_DOWNLOADED',
        participantId: doc.participant_id,
        participantRegId: doc.registration_id,
        remarks: `Downloaded ${doc.doc_type}`,
        ipAddress: req.ip,
      });
    }

    res.setHeader('Cache-Control', 'no-store, private');
    if (result.mode === 'redirect') {
      return res.redirect(result.url);
    }

    res.setHeader('Content-Type', doc.mime_type);
    const disp = download ? 'attachment' : 'inline';
    const safeName = (doc.original_filename || `${doc.doc_type.toLowerCase()}`).replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );
    res.setHeader('Content-Disposition', `${disp}; filename="${safeName}"`);
    return res.send(result.buffer);
  } catch (err) {
    next(err);
  }
});

export default router;
