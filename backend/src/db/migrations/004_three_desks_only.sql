-- Keep only Desk 01, Desk 02, and Desk 03

UPDATE users
SET assigned_desk_id = NULL
WHERE assigned_desk_id IN (
  SELECT id FROM desks WHERE code NOT IN ('DESK-01', 'DESK-02', 'DESK-03')
);

UPDATE attendance
SET desk_id = NULL
WHERE desk_id IN (
  SELECT id FROM desks WHERE code NOT IN ('DESK-01', 'DESK-02', 'DESK-03')
);

DELETE FROM desks
WHERE code NOT IN ('DESK-01', 'DESK-02', 'DESK-03')
  AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.desk_id = desks.id);

UPDATE desks
SET is_active = FALSE
WHERE code NOT IN ('DESK-01', 'DESK-02', 'DESK-03');
