-- RYPS CONTROL CENTRE - Initial PostgreSQL Schema
-- Event: Bhartiya Rashtriya Yuva Sansad Winter Session (27-29 December 2026)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Sequence for atomic, non-duplicable Registration IDs: RYPS2026-0001
CREATE SEQUENCE IF NOT EXISTS registration_id_seq START 1 INCREMENT 1;

-- Application Settings
CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(80) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Registration Desks
CREATE TABLE IF NOT EXISTS desks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  location VARCHAR(150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Internal Staff & Volunteer Users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR(64) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(200),
  mobile VARCHAR(20),
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (
    role IN (
      'SUPER_ADMIN',
      'ADMIN',
      'VERIFICATION_TEAM',
      'REGISTRATION_VOLUNTEER',
      'HOSPITALITY_TEAM'
    )
  ),
  assigned_desk_id UUID REFERENCES desks(id) ON DELETE SET NULL,
  can_view_sensitive_docs BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_desk ON users(assigned_desk_id);

-- Refresh Sessions for token rotation & inactivity timeout
CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_pk UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,
  user_agent TEXT,
  ip_address VARCHAR(64),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_pk ON user_sessions(user_pk);
CREATE INDEX IF NOT EXISTS idx_sessions_refresh_hash ON user_sessions(refresh_token_hash);

-- Participants
CREATE TABLE IF NOT EXISTS participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id VARCHAR(32) UNIQUE NOT NULL,
  qr_token VARCHAR(64) UNIQUE NOT NULL,
  full_name VARCHAR(200) NOT NULL,
  date_of_birth DATE,
  gender VARCHAR(32) CHECK (gender IN ('Male', 'Female', 'Other', 'Prefer not to say')),
  mobile VARCHAR(20) NOT NULL,
  email VARCHAR(200),
  state VARCHAR(100) NOT NULL,
  district VARCHAR(120) NOT NULL,
  full_address TEXT,
  emergency_contact VARCHAR(20),
  aadhaar_last4 VARCHAR(4),
  aadhaar_encrypted TEXT,
  aadhaar_hash VARCHAR(64),
  aadhaar_collected_consent BOOLEAN NOT NULL DEFAULT FALSE,
  food_preference VARCHAR(40) NOT NULL DEFAULT 'Vegetarian' CHECK (
    food_preference IN ('Vegetarian', 'Non-Vegetarian', 'Vegan', 'Jain', 'Other')
  ),
  special_food_request TEXT,
  accommodation_required BOOLEAN NOT NULL DEFAULT FALSE,
  reporting_date DATE,
  reporting_time VARCHAR(20),
  registration_category VARCHAR(80) NOT NULL DEFAULT 'Delegate',
  special_requirements TEXT,
  admin_remarks TEXT,
  arrival_info TEXT,
  identity_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (
    identity_status IN ('Pending', 'Verified', 'Mismatch', 'Rejected', 'Requires Review')
  ),
  payment_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (
    payment_status IN ('Pending', 'Verified', 'Mismatch', 'Rejected', 'Requires Review')
  ),
  overall_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (
    overall_status IN ('Pending', 'Approved', 'Rejected', 'Requires Review')
  ),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_participants_full_name ON participants(LOWER(full_name));
CREATE INDEX IF NOT EXISTS idx_participants_reg_id ON participants(registration_id);
CREATE INDEX IF NOT EXISTS idx_participants_mobile ON participants(mobile);
CREATE INDEX IF NOT EXISTS idx_participants_state_district ON participants(state, district);
CREATE INDEX IF NOT EXISTS idx_participants_statuses ON participants(identity_status, payment_status, overall_status);
CREATE INDEX IF NOT EXISTS idx_participants_qr_token ON participants(qr_token);

-- Private Document Metadata
CREATE TABLE IF NOT EXISTS participant_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  doc_type VARCHAR(32) NOT NULL CHECK (
    doc_type IN ('PASSPORT_PHOTO', 'AADHAAR_DOC', 'PAYMENT_SCREENSHOT')
  ),
  storage_provider VARCHAR(32) NOT NULL DEFAULT 'supabase',
  bucket_name VARCHAR(100) NOT NULL,
  object_path TEXT NOT NULL,
  original_filename VARCHAR(255),
  mime_type VARCHAR(100) NOT NULL,
  file_size INTEGER NOT NULL,
  sha256_checksum VARCHAR(64),
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_participant_active_doc_type
  ON participant_documents(participant_id, doc_type)
  WHERE is_deleted = FALSE;

-- Verification Checkpoints
CREATE TABLE IF NOT EXISTS verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  name_matched BOOLEAN NOT NULL DEFAULT FALSE,
  photo_matched BOOLEAN NOT NULL DEFAULT FALSE,
  dob_matched BOOLEAN NOT NULL DEFAULT FALSE,
  aadhaar_visually_inspected BOOLEAN NOT NULL DEFAULT FALSE,
  secure_qr_status VARCHAR(40) NOT NULL DEFAULT 'Not Checked' CHECK (
    secure_qr_status IN ('Not Checked', 'Valid Offline Signature', 'Invalid Signature', 'Not Applicable')
  ),
  secure_qr_notes TEXT,
  identity_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (
    identity_status IN ('Pending', 'Verified', 'Mismatch', 'Rejected', 'Requires Review')
  ),
  identity_remarks TEXT,
  identity_verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  identity_verified_at TIMESTAMPTZ,
  payment_screenshot_inspected BOOLEAN NOT NULL DEFAULT FALSE,
  transaction_details_checked BOOLEAN NOT NULL DEFAULT FALSE,
  transaction_reference VARCHAR(120),
  payment_amount NUMERIC(10, 2),
  payment_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (
    payment_status IN ('Pending', 'Verified', 'Mismatch', 'Rejected', 'Requires Review')
  ),
  payment_remarks TEXT,
  payment_verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
  payment_verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Three-Day Attendance Records (27, 28, 29 Dec 2026)
CREATE TABLE IF NOT EXISTS attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  event_day INTEGER NOT NULL CHECK (event_day IN (1, 2, 3)),
  event_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Present' CHECK (
    status IN ('Present', 'Absent', 'Late', 'Excused')
  ),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  marked_by UUID REFERENCES users(id) ON DELETE SET NULL,
  desk_id UUID REFERENCES desks(id) ON DELETE SET NULL,
  client_sync_id VARCHAR(64),
  remarks TEXT,
  correction_reason TEXT,
  corrected_by UUID REFERENCES users(id) ON DELETE SET NULL,
  corrected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (participant_id, event_day)
);

CREATE INDEX IF NOT EXISTS idx_attendance_day_status ON attendance(event_day, status);
CREATE INDEX IF NOT EXISTS idx_attendance_marked_at ON attendance(marked_at DESC);

-- Immutable Attendance Correction History
CREATE TABLE IF NOT EXISTS attendance_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES attendance(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  event_day INTEGER NOT NULL,
  previous_status VARCHAR(24),
  new_status VARCHAR(24) NOT NULL,
  reason TEXT NOT NULL,
  changed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Hospitality: Rooms & Allocations
CREATE TABLE IF NOT EXISTS rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_number VARCHAR(40) UNIQUE NOT NULL,
  building_or_wing VARCHAR(100),
  gender_restriction VARCHAR(32) NOT NULL DEFAULT 'Any',
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  check_in_status VARCHAR(32) NOT NULL DEFAULT 'Allocated' CHECK (
    check_in_status IN ('Allocated', 'Checked In', 'Checked Out')
  ),
  checked_in_at TIMESTAMPTZ,
  checked_out_at TIMESTAMPTZ,
  allocated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  remarks TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_room_allocations_room_id ON room_allocations(room_id);

-- Meal Distribution Tracking
CREATE TABLE IF NOT EXISTS meal_distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  event_day INTEGER NOT NULL CHECK (event_day IN (1, 2, 3)),
  meal_type VARCHAR(24) NOT NULL CHECK (meal_type IN ('Breakfast', 'Lunch', 'Dinner')),
  served_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  served_by UUID REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (participant_id, event_day, meal_type)
);

-- Immutable Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_pk UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_user_id VARCHAR(64),
  actor_role VARCHAR(32),
  action VARCHAR(80) NOT NULL,
  participant_id UUID REFERENCES participants(id) ON DELETE SET NULL,
  participant_reg_id VARCHAR(32),
  desk_id UUID REFERENCES desks(id) ON DELETE SET NULL,
  remarks TEXT,
  metadata JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_participant ON audit_logs(participant_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

-- Enforce immutability on audit_logs at the database level
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();
