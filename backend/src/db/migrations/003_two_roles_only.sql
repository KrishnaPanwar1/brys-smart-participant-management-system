-- Restrict user roles strictly to SUPER_ADMIN and DELEGATE_AFFAIRS_TEAM

UPDATE users
SET role = 'DELEGATE_AFFAIRS_TEAM'
WHERE role <> 'SUPER_ADMIN';

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE users
  ADD CONSTRAINT users_role_check
  CHECK (role IN ('SUPER_ADMIN', 'DELEGATE_AFFAIRS_TEAM'));
