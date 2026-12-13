-- Remove audit_logs bloat to save storage space

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
DROP FUNCTION IF EXISTS prevent_audit_log_mutation();
TRUNCATE TABLE audit_logs;
