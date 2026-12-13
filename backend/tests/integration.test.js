import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { PGlite } from '@electric-sql/pglite';
import { resetPoolForTest, query } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedDefaults } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

let app;
let superAdminAgent;
let delegateTeamAgent;

let createdParticipantId;
let createdRegId;
let createdMaleParticipantId;
let desk01Id;
let desk02Id;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.USE_EMBEDDED_PG = 'true';
  await runMigrations();
  await seedDefaults();
  app = createApp();
});

afterAll(async () => {
  await resetPoolForTest();
});

describe('BRYS Control Centre Two-Role Integration Suite', () => {
  it('enables row-level security for application tables', async () => {
    const result = await query(
      `SELECT relname
       FROM pg_class
       WHERE relnamespace = 'public'::regnamespace
         AND relrowsecurity = TRUE`
    );

    const protectedTables = new Set(result.rows.map((row) => row.relname));
    for (const table of [
      'app_settings',
      'desks',
      'users',
      'user_sessions',
      'participants',
      'participant_documents',
      'verifications',
      'attendance',
      'attendance_history',
      'rooms',
      'room_allocations',
      'meal_distributions',
      'audit_logs',
      'schema_migrations',
    ]) {
      expect(protectedTables.has(table)).toBe(true);
    }
  });

  it('requires initial setup when 0 users exist and creates Super Admin securely', async () => {
    const statusRes = await request(app).get('/api/auth/setup-status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.needsInitialSetup).toBe(true);

    const setupRes = await request(app)
      .post('/api/auth/setup-initial-admin')
      .send({
        userId: 'ryps.admin',
        fullName: 'Chief Administrator',
        email: 'admin@brys.test',
        password: 'StrongTestPassword!2026',
      });
    expect(setupRes.status).toBe(201);
    expect(setupRes.body.user.role).toBe('SUPER_ADMIN');
  });

  it('blocks unauthenticated access and enforces login attempt lockout', async () => {
    const unauth = await request(app).get('/api/participants');
    expect(unauth.status).toBe(401);

    for (let i = 0; i < 5; i++) {
      const bad = await request(app).post('/api/auth/login').send({
        userId: 'ryps.admin',
        password: 'WrongPassword',
      });
      expect([401, 423]).toContain(bad.status);
    }

    const lockedRes = await request(app).post('/api/auth/login').send({
      userId: 'ryps.admin',
      password: 'StrongTestPassword!2026',
    });
    expect(lockedRes.status).toBe(423);

    await query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE user_id = 'ryps.admin'`
    );

    superAdminAgent = request.agent(app);
    const loginRes = await superAdminAgent.post('/api/auth/login').send({
      userId: 'ryps.admin',
      password: 'StrongTestPassword!2026',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('SUPER_ADMIN');

    const refreshRes = await superAdminAgent.post('/api/auth/refresh');
    expect(refreshRes.status).toBe(200);
  }, 15000);

  it('allows only SUPER_ADMIN and DELEGATE_AFFAIRS_TEAM roles and provisions only Desk 01, 02, 03', async () => {
    const desksRes = await superAdminAgent.get('/api/desks');
    expect(desksRes.status).toBe(200);
    expect(desksRes.body.desks.map((d) => d.code).sort()).toEqual([
      'DESK-01',
      'DESK-02',
      'DESK-03',
    ]);
    desk01Id = desksRes.body.desks.find((d) => d.code === 'DESK-01').id;
    desk02Id = desksRes.body.desks.find((d) => d.code === 'DESK-02').id;

    // Legacy roles must be rejected
    await superAdminAgent
      .post('/api/users')
      .send({
        userId: 'legacy.user',
        fullName: 'Legacy User',
        password: 'Password!2026',
        role: 'REGISTRATION_VOLUNTEER',
      })
      .expect(400);

    // Valid DELEGATE_AFFAIRS_TEAM account
    const createTeamRes = await superAdminAgent.post('/api/users').send({
      userId: 'delegate.team01',
      fullName: 'Delegate Affairs Officer',
      password: 'DelegatePass!2026',
      role: 'DELEGATE_AFFAIRS_TEAM',
      assignedDeskId: desk01Id,
    });
    expect(createTeamRes.status).toBe(201);
    expect(createTeamRes.body.user.role).toBe('DELEGATE_AFFAIRS_TEAM');

    delegateTeamAgent = request.agent(app);
    await delegateTeamAgent
      .post('/api/auth/login')
      .send({ userId: 'delegate.team01', password: 'DelegatePass!2026' })
      .expect(200);
  });

  it('allows only SUPER_ADMIN to upload documents and create participants with BRYS2026-XXXX IDs', async () => {
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );

    const res1 = await superAdminAgent
      .post('/api/participants')
      .field('fullName', 'Zoya Khan')
      .field('dateOfBirth', '2003-05-14')
      .field('gender', 'Female')
      .field('mobile', '9876543210')
      .field('email', 'zoya@example.com')
      .field('state', 'Maharashtra')
      .field('district', 'Pune')
      .field('aadhaarNumber', '123456789012')
      .field('aadhaarCollectedConsent', 'true')
      .field('accommodationRequired', 'true')
      .attach('passportPhoto', tinyPng, 'photo.png')
      .attach('aadhaarDoc', tinyPng, 'aadhaar.png')
      .attach('supportingDoc', tinyPng, 'support.png');

    expect(res1.status).toBe(201);
    expect(res1.body.participant.registration_id).toBe('BRYS2026-0001');
    createdParticipantId = res1.body.participant.id;
    createdRegId = res1.body.participant.registration_id;

    // Super Admin CAN upload documents via dedicated endpoint
    const adminUpload = await superAdminAgent
      .post(`/api/participants/${createdParticipantId}/documents`)
      .field('docType', 'SUPPORTING_DOC')
      .attach('file', tinyPng, 'updated-support.png');
    expect(adminUpload.status).toBe(201);

    const photoUpload = await superAdminAgent
      .post(`/api/participants/${createdParticipantId}/documents`)
      .field('docType', 'PASSPORT_PHOTO')
      .attach('file', tinyPng, 'updated-photo.png');
    expect(photoUpload.status).toBe(201);

    // Delegate Affairs Team CANNOT upload documents (403)
    const staffUpload = await delegateTeamAgent
      .post(`/api/participants/${createdParticipantId}/documents`)
      .field('docType', 'SUPPORTING_DOC')
      .attach('file', tinyPng, 'staff-upload.png');
    expect(staffUpload.status).toBe(403);

    // Delegate Affairs Team CANNOT create or delete participants (403)
    await delegateTeamAgent
      .post('/api/participants')
      .field('fullName', 'Blocked Create')
      .field('mobile', '9800000000')
      .field('state', 'Delhi')
      .field('district', 'New Delhi')
      .expect(403);
    await delegateTeamAgent
      .delete(`/api/participants/${createdParticipantId}`)
      .expect(403);

    // Delegate Affairs Team CAN view Photo & Aadhaar docs to verify
    const teamProf = await delegateTeamAgent.get(`/api/participants/${createdParticipantId}`);
    expect(teamProf.status).toBe(200);
    expect(teamProf.body.documents.some((d) => d.docType === 'PASSPORT_PHOTO')).toBe(true);
    expect(teamProf.body.documents.some((d) => d.docType === 'AADHAAR_DOC')).toBe(true);
    expect(
      teamProf.body.documents.find((d) => d.docType === 'PASSPORT_PHOTO').originalFilename
    ).toBe('updated-photo.png');
  });

  it('allows Delegate Affairs Team to verify photo & Aadhaar, mark attendance, and allot rooms', async () => {
    // Verify Photo & Aadhaar + remarks
    const idRes = await delegateTeamAgent
      .post(`/api/verification/${createdParticipantId}/identity`)
      .send({
        nameMatched: true,
        photoMatched: true,
        dobMatched: true,
        aadhaarVisuallyInspected: true,
        identityStatus: 'Verified',
        identityRemarks: 'Photo and Aadhaar verified at Delegate Affairs desk',
      });
    expect(idRes.status).toBe(200);
    expect(idRes.body.overallStatus).toBe('Approved');

    // Mark Day 1 attendance
    const mark1 = await delegateTeamAgent.post('/api/attendance/mark').send({
      participantId: createdParticipantId,
      eventDay: 1,
      status: 'Present',
      deskId: desk01Id,
      remarks: 'Checked in smoothly',
    });
    expect(mark1.status).toBe(201);

    // Duplicate mark blocked with 409
    await superAdminAgent
      .post('/api/attendance/mark')
      .send({
        participantId: createdParticipantId,
        eventDay: 1,
        status: 'Present',
        deskId: desk02Id,
      })
      .expect(409);

    // Delegate Affairs Team cannot correct attendance (Super Admin only)
    await delegateTeamAgent
      .patch(`/api/attendance/${createdParticipantId}/day/1/correct`)
      .send({ status: 'Late', reason: 'Attempted correction by non-super-admin' })
      .expect(403);

    // Super Admin creates room; Delegate Affairs Team allots it
    const roomRes = await superAdminAgent.post('/api/hospitality/rooms').send({
      roomNumber: 'H-101',
      buildingOrWing: 'Yamuna Hostel',
      genderRestriction: 'Female',
      capacity: 1,
    });
    expect(roomRes.status).toBe(201);

    const maleParticipantRes = await superAdminAgent
      .post('/api/participants')
      .field('fullName', 'Arjun Sharma')
      .field('gender', 'Male')
      .field('mobile', '9876543211')
      .field('state', 'Delhi')
      .field('district', 'New Delhi')
      .field('accommodationRequired', 'true');
    expect(maleParticipantRes.status).toBe(201);
    createdMaleParticipantId = maleParticipantRes.body.participant.id;

    await delegateTeamAgent
      .post('/api/hospitality/allocate')
      .send({
        participantId: createdMaleParticipantId,
        roomId: roomRes.body.room.id,
        checkInStatus: 'Allocated',
      })
      .expect(409);

    await delegateTeamAgent
      .post('/api/hospitality/allocate')
      .send({
        participantId: createdParticipantId,
        roomId: roomRes.body.room.id,
        checkInStatus: 'Checked In',
        remarks: 'Allotted on arrival',
      })
      .expect(200);

    const maleRoomRes = await superAdminAgent.post('/api/hospitality/rooms').send({
      roomNumber: 'H-102',
      buildingOrWing: 'Yamuna Hostel',
      genderRestriction: 'Male',
      capacity: 1,
    });
    expect(maleRoomRes.status).toBe(201);

    await delegateTeamAgent
      .post('/api/hospitality/allocate')
      .send({
        participantId: createdParticipantId,
        roomId: maleRoomRes.body.room.id,
        checkInStatus: 'Allocated',
      })
      .expect(409);

    await delegateTeamAgent
      .post('/api/hospitality/allocate')
      .send({
        participantId: createdMaleParticipantId,
        roomId: maleRoomRes.body.room.id,
        checkInStatus: 'Allocated',
      })
      .expect(200);

    await superAdminAgent
      .patch(`/api/participants/${createdMaleParticipantId}`)
      .field('fullName', 'Arjun Sharma')
      .field('gender', 'Female')
      .field('mobile', '9876543211')
      .field('state', 'Delhi')
      .field('district', 'New Delhi')
      .field('accommodationRequired', 'true')
      .expect(409);

    await delegateTeamAgent
      .patch(`/api/hospitality/allocations/${createdParticipantId}/status`)
      .send({ checkInStatus: 'Checked Out' })
      .expect(200);

    // Delegate Affairs Team sets participant arrival date, time & arrival info
    const arrivalRes = await delegateTeamAgent
      .patch(`/api/participants/${createdParticipantId}/arrival`)
      .send({
        reportingDate: '2026-12-27',
        reportingTime: '08:45',
        arrivalInfo: 'Arrived via Rajdhani Express at Gate A',
        accommodationRequired: true,
      });
    expect(arrivalRes.status).toBe(200);
    expect(arrivalRes.body.participant.reporting_time).toBe('08:45');
  });

  it('restricts reports and users to Super Admin and confirms logs route is removed', async () => {
    await delegateTeamAgent.get('/api/users').expect(403);
    await superAdminAgent.get('/api/audit-logs').expect(404);
    await delegateTeamAgent.get('/api/reports/complete-participants?format=json').expect(403);

    const rep = await superAdminAgent.get('/api/reports/complete-participants?format=json');
    expect(rep.status).toBe(200);
    expect(rep.body.rows.some((r) => r.registration_id === createdRegId)).toBe(true);

    const prof = await superAdminAgent.get(`/api/participants/${createdParticipantId}`);
    expect(prof.body.activityHistory).toBeUndefined();
  });

  it('executes consolidated root schema.sql cleanly on a fresh PostgreSQL instance', async () => {
    const schemaPath = path.resolve(process.cwd(), '../schema.sql');
    const rawSql = fs
      .readFileSync(schemaPath, 'utf8')
      .replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/gi, '');
    const freshDb = new PGlite();
    await freshDb.waitReady;
    await freshDb.exec(rawSql);

    const desks = await freshDb.query('SELECT code FROM desks ORDER BY code');
    expect(desks.rows.map((r) => r.code)).toEqual(['DESK-01', 'DESK-02', 'DESK-03']);

    const tableNames = await freshDb.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
    );
    const createdTables = new Set(tableNames.rows.map((row) => row.table_name));
    for (const table of [
      'app_settings',
      'desks',
      'users',
      'user_sessions',
      'participants',
      'participant_documents',
      'verifications',
      'attendance',
      'attendance_history',
      'rooms',
      'room_allocations',
      'meal_distributions',
      'audit_logs',
      'schema_migrations',
    ]) {
      expect(createdTables.has(table)).toBe(true);
    }

    const participantColumns = await freshDb.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'participants'`
    );
    const createdParticipantColumns = new Set(
      participantColumns.rows.map((row) => row.column_name)
    );
    for (const column of [
      'full_address',
      'emergency_contact',
      'food_preference',
      'special_food_request',
      'payment_status',
    ]) {
      expect(createdParticipantColumns.has(column)).toBe(true);
    }

    const protectedTables = await freshDb.query(
      `SELECT relname FROM pg_class
       WHERE relnamespace = 'public'::regnamespace AND relrowsecurity = TRUE`
    );
    const protectedTableNames = new Set(protectedTables.rows.map((row) => row.relname));
    for (const table of [
      'app_settings',
      'desks',
      'users',
      'user_sessions',
      'participants',
      'participant_documents',
      'verifications',
      'attendance',
      'attendance_history',
      'rooms',
      'room_allocations',
      'meal_distributions',
      'audit_logs',
      'schema_migrations',
    ]) {
      expect(protectedTableNames.has(table)).toBe(true);
    }

    const migratedColumns = await query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public'`
    );
    const consolidatedColumns = await freshDb.query(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public'`
    );
    const migrationSchema = migratedColumns.rows
      .map((row) => `${row.table_name}.${row.column_name}`)
      .sort();
    const consolidatedSchema = consolidatedColumns.rows
      .map((row) => `${row.table_name}.${row.column_name}`)
      .sort();
    expect(consolidatedSchema).toEqual(migrationSchema);

    // Verify 2-role constraint in schema.sql
    await expect(
      freshDb.query(
        `INSERT INTO users (user_id, full_name, password_hash, role) VALUES ('u1', 'Test', 'hash', 'ADMIN')`
      )
    ).rejects.toThrow();

    await freshDb.close();
  });
});
