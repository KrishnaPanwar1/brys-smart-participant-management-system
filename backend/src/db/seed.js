import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { query } from './pool.js';
import { runMigrations } from './migrate.js';
import { env } from '../config/env.js';

const DEFAULT_SETTINGS = [
  {
    key: 'session_inactivity_minutes',
    value: { minutes: 30 },
  },
  {
    key: 'login_security',
    value: { maxAttempts: 5, lockoutMinutes: 15 },
  },
  {
    key: 'aadhaar_retention_days',
    value: { days: 30, policyNote: 'Aadhaar documents and encrypted numbers are retained strictly for identity verification during the event and purged within the configured retention window per UIDAI & DPDP compliance.' },
  },
  {
    key: 'event_config',
    value: {
      eventName: 'Bhartiya Rashtriya Yuva Sansad Winter Session',
      venue: 'Parliament Annexe / Convention Centre, New Delhi',
      dates: [
        { day: 1, date: '2026-12-27', label: 'Day 1 – 27 December 2026' },
        { day: 2, date: '2026-12-28', label: 'Day 2 – 28 December 2026' },
        { day: 3, date: '2026-12-29', label: 'Day 3 – 29 December 2026' },
      ],
    },
  },
];

const DEFAULT_DESKS = [
  { code: 'DESK-01', name: 'Desk 01', location: 'Main Entrance Gate A' },
  { code: 'DESK-02', name: 'Desk 02', location: 'Main Entrance Gate B' },
  { code: 'DESK-03', name: 'Desk 03', location: 'Delegate Wing Lobby' },
];

export async function seedDefaults({ adminPasswordOverride } = {}) {
  for (const setting of DEFAULT_SETTINGS) {
    await query(
      `INSERT INTO app_settings (key, value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO NOTHING`,
      [setting.key, JSON.stringify(setting.value)]
    );
  }

  for (const desk of DEFAULT_DESKS) {
    await query(
      `INSERT INTO desks (code, name, location, is_active)
       VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (code) DO NOTHING`,
      [desk.code, desk.name, desk.location]
    );
  }

  const existingUsers = await query('SELECT COUNT(*)::int AS count FROM users');
  if (existingUsers.rows[0].count === 0) {
    const passwordToUse = adminPasswordOverride || env.initialAdminPassword;
    if (!passwordToUse) {
      console.warn(
        'No users exist and INITIAL_ADMIN_PASSWORD is not set. Use the /api/auth/setup-initial-admin bootstrap endpoint or set INITIAL_ADMIN_PASSWORD to create the first Super Admin.'
      );
      return { seededAdmin: false };
    }

    const passwordHash = await bcrypt.hash(passwordToUse, 12);
    await query(
      `INSERT INTO users (user_id, full_name, role, password_hash, can_view_sensitive_docs, is_active)
       VALUES ($1, $2, 'SUPER_ADMIN', $3, TRUE, TRUE)`,
      [env.initialAdminUserId, env.initialAdminName, passwordHash]
    );
    return { seededAdmin: true, userId: env.initialAdminUserId };
  }

  return { seededAdmin: false };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => seedDefaults())
    .then((res) => {
      console.log('Seed completed:', res);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
