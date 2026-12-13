-- ============================================================================
-- BRYS CONTROL CENTRE — Consolidated Supabase PostgreSQL Schema
-- Event: Bhartiya Rashtriya Yuva Sansad Winter Session (27–29 December 2026)
-- Roles: SUPER_ADMIN, DELEGATE_AFFAIRS_TEAM
-- Desks: Desk 01 (DESK-01), Desk 02 (DESK-02), Desk 03 (DESK-03)
-- Registration IDs: BRYS2026-0001, BRYS2026-0002, ...
-- Document Types: PASSPORT_PHOTO, AADHAAR_DOC, SUPPORTING_DOC
-- Paste and run this file directly in the Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Sequence for atomic, unique BRYS Registration IDs (BRYS2026-0001)
CREATE SEQUENCE IF NOT EXISTS registration_id_seq START 1 INCREMENT 1;

-- Track applied migrations if backend migrate.js runs against this database
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename VARCHAR(255) PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Application Settings
CREATE TABLE IF NOT EXISTS public.app_settings (
  key VARCHAR(80) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Registration Desks (Desk 01, Desk 02, Desk 03)
CREATE TABLE IF NOT EXISTS public.desks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(100) NOT NULL,
  location VARCHAR(150),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Staff & Team Accounts (Two roles only: SUPER_ADMIN, DELEGATE_AFFAIRS_TEAM)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id VARCHAR(64) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(200),
  mobile VARCHAR(20),
  password_hash TEXT NOT NULL,
  role VARCHAR(32) NOT NULL CHECK (
    role IN ('SUPER_ADMIN', 'DELEGATE_AFFAIRS_TEAM')
  ),
  assigned_desk_id UUID REFERENCES public.desks(id) ON DELETE SET NULL,
  can_view_sensitive_docs BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);
CREATE INDEX IF NOT EXISTS idx_users_desk ON public.users(assigned_desk_id);

-- Refresh Sessions for token rotation & inactivity auto-logout
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_pk UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL,
  user_agent TEXT,
  ip_address VARCHAR(64),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_pk ON public.user_sessions(user_pk);
CREATE INDEX IF NOT EXISTS idx_sessions_refresh_hash ON public.user_sessions(refresh_token_hash);

-- Participants (BRYS2026-XXXX)
CREATE TABLE IF NOT EXISTS public.participants (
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
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_participants_full_name ON public.participants(LOWER(full_name));
CREATE INDEX IF NOT EXISTS idx_participants_reg_id ON public.participants(registration_id);
CREATE INDEX IF NOT EXISTS idx_participants_mobile ON public.participants(mobile);
CREATE INDEX IF NOT EXISTS idx_participants_state_district ON public.participants(state, district);
CREATE INDEX IF NOT EXISTS idx_participants_statuses
  ON public.participants(identity_status, payment_status, overall_status);

-- Private Document Metadata (Uploaded by SUPER_ADMIN only; stored in private Supabase bucket)
CREATE TABLE IF NOT EXISTS public.participant_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  doc_type VARCHAR(32) NOT NULL CHECK (
    doc_type IN ('PASSPORT_PHOTO', 'AADHAAR_DOC', 'SUPPORTING_DOC')
  ),
  storage_provider VARCHAR(32) NOT NULL DEFAULT 'supabase',
  bucket_name VARCHAR(100) NOT NULL,
  object_path TEXT NOT NULL,
  original_filename VARCHAR(255),
  mime_type VARCHAR(100) NOT NULL,
  file_size INTEGER NOT NULL,
  sha256_checksum VARCHAR(64),
  uploaded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_participant_active_doc_type
  ON public.participant_documents(participant_id, doc_type)
  WHERE is_deleted = FALSE;

-- Photo, Aadhaar & Identity Verification Checkpoints + Remarks
CREATE TABLE IF NOT EXISTS public.verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL UNIQUE REFERENCES public.participants(id) ON DELETE CASCADE,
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
  identity_verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  identity_verified_at TIMESTAMPTZ,
  payment_screenshot_inspected BOOLEAN NOT NULL DEFAULT FALSE,
  transaction_details_checked BOOLEAN NOT NULL DEFAULT FALSE,
  transaction_reference VARCHAR(120),
  payment_amount NUMERIC(10, 2),
  payment_status VARCHAR(32) NOT NULL DEFAULT 'Pending' CHECK (
    payment_status IN ('Pending', 'Verified', 'Mismatch', 'Rejected', 'Requires Review')
  ),
  payment_remarks TEXT,
  payment_verified_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  payment_verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Three-Day Attendance Records (27, 28, 29 Dec 2026)
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  event_day INTEGER NOT NULL CHECK (event_day IN (1, 2, 3)),
  event_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'Present' CHECK (
    status IN ('Present', 'Absent', 'Late', 'Excused')
  ),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  marked_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  desk_id UUID REFERENCES public.desks(id) ON DELETE SET NULL,
  client_sync_id VARCHAR(64),
  remarks TEXT,
  correction_reason TEXT,
  corrected_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  corrected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (participant_id, event_day)
);

CREATE INDEX IF NOT EXISTS idx_attendance_day_status ON public.attendance(event_day, status);
CREATE INDEX IF NOT EXISTS idx_attendance_marked_at ON public.attendance(marked_at DESC);

-- Attendance Correction History (Super Admin corrections with reason)
CREATE TABLE IF NOT EXISTS public.attendance_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id UUID NOT NULL REFERENCES public.attendance(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  event_day INTEGER NOT NULL,
  previous_status VARCHAR(24),
  new_status VARCHAR(24) NOT NULL,
  reason TEXT NOT NULL,
  changed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Accommodation Rooms & Room Allotments
CREATE TABLE IF NOT EXISTS public.rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_number VARCHAR(40) UNIQUE NOT NULL,
  building_or_wing VARCHAR(100),
  gender_restriction VARCHAR(32) NOT NULL DEFAULT 'Any',
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.room_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL UNIQUE REFERENCES public.participants(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.rooms(id) ON DELETE RESTRICT,
  check_in_status VARCHAR(32) NOT NULL DEFAULT 'Allocated' CHECK (
    check_in_status IN ('Allocated', 'Checked In', 'Checked Out')
  ),
  checked_in_at TIMESTAMPTZ,
  checked_out_at TIMESTAMPTZ,
  allocated_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  remarks TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_room_allocations_room_id ON public.room_allocations(room_id);

-- Meal Distribution Tracking
CREATE TABLE IF NOT EXISTS public.meal_distributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  event_day INTEGER NOT NULL CHECK (event_day IN (1, 2, 3)),
  meal_type VARCHAR(24) NOT NULL CHECK (meal_type IN ('Breakfast', 'Lunch', 'Dinner')),
  served_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  served_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  UNIQUE (participant_id, event_day, meal_type)
);

-- Audit log table retained for compatibility with the deployed schema.
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_pk UUID REFERENCES public.users(id) ON DELETE SET NULL,
  actor_user_id VARCHAR(64),
  actor_role VARCHAR(32),
  action VARCHAR(80) NOT NULL,
  participant_id UUID REFERENCES public.participants(id) ON DELETE SET NULL,
  participant_reg_id VARCHAR(32),
  desk_id UUID REFERENCES public.desks(id) ON DELETE SET NULL,
  remarks TEXT,
  metadata JSONB,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_participant ON public.audit_logs(participant_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs(action);

-- ============================================================================
-- Seed Default Desks (Desk 01, Desk 02, Desk 03) & Default App Settings
-- ============================================================================

INSERT INTO public.desks (code, name, location, is_active) VALUES
  ('DESK-01', 'Desk 01', 'Main Entrance Gate A', TRUE),
  ('DESK-02', 'Desk 02', 'Main Entrance Gate B', TRUE),
  ('DESK-03', 'Desk 03', 'Delegate Wing Lobby', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.app_settings (key, value) VALUES
  ('session_inactivity_minutes', '{"minutes": 30}'::jsonb),
  ('login_security', '{"maxAttempts": 5, "lockoutMinutes": 15}'::jsonb),
  ('aadhaar_retention_days', '{"days": 30, "policyNote": "Aadhaar documents and encrypted numbers are retained strictly for identity verification during the event and purged within the configured retention window per UIDAI & DPDP compliance."}'::jsonb),
  ('event_config', '{"eventName": "Bhartiya Rashtriya Yuva Sansad Winter Session", "venue": "Parliament Annexe / Convention Centre, New Delhi", "dates": [{"day": 1, "date": "2026-12-27", "label": "Day 1 – 27 December 2026"}, {"day": 2, "date": "2026-12-28", "label": "Day 2 – 28 December 2026"}, {"day": 3, "date": "2026-12-29", "label": "Day 3 – 29 December 2026"}]}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Record migrations as applied if schema.sql was used directly in Supabase
INSERT INTO public.schema_migrations (filename) VALUES
  ('001_initial_schema.sql'),
  ('002_brys_refinements.sql'),
  ('003_two_roles_only.sql'),
  ('004_three_desks_only.sql'),
  ('005_drop_audit_logs_bloat.sql'),
  ('006_supabase_rls.sql')
ON CONFLICT (filename) DO NOTHING;

-- ============================================================================
-- Supabase Security: Lock Down Public Data API & Provision Private Bucket
-- ============================================================================

ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.desks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participant_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_distributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
  END IF;

  -- Create the private bucket when this schema is run inside Supabase.
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('ryps-private-documents', 'ryps-private-documents', FALSE)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END;
$$;
