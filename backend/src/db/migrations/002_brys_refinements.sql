-- BRYS Refinements: allow SUPPORTING_DOC in participant_documents and remove PAYMENT_SCREENSHOT requirement

ALTER TABLE participant_documents
  DROP CONSTRAINT IF EXISTS participant_documents_doc_type_check;

ALTER TABLE participant_documents
  ADD CONSTRAINT participant_documents_doc_type_check
  CHECK (doc_type IN ('PASSPORT_PHOTO', 'AADHAAR_DOC', 'SUPPORTING_DOC'));
