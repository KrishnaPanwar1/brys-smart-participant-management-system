# RYPS CONTROL CENTRE
### Participant Verification, Registration & Attendance Management System
**Event:** Bhartiya Rashtriya Yuva Sansad Winter Session (27–29 December 2026)

A full-stack internal administration, verification, registration desk, three-day attendance, hospitality, ID card generation, and reporting platform built for the RYPS Organising Committee.

---

## Architecture & Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, Lucide React, React Router, `html5-qrcode`, `qrcode`, `jsPDF`
- **Backend:** Node.js, Express.js, Zod validation, `bcryptjs`, JWT + rotating HTTP-only refresh token cookies, Server-Sent Events (SSE) for real-time multi-device sync, `exceljs`, `pdfkit`, `multer`
- **Database:** PostgreSQL (`pg` Pool + SQL migrations in [001_initial_schema.sql](backend/src/db/migrations/001_initial_schema.sql))
- **Document Storage:** Supabase Storage private buckets (`@supabase/supabase-js` signed time-limited URLs), with an encrypted/private local directory fallback for offline local development

---

## Project Structure

```
├── backend/
│   ├── .env.example
│   ├── src/
│   │   ├── config/env.js
│   │   ├── db/
│   │   │   ├── migrations/001_initial_schema.sql
│   │   │   ├── migrate.js
│   │   │   ├── pool.js
│   │   │   └── seed.js
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   ├── errorHandler.js
│   │   │   └── rbac.js
│   │   ├── routes/
│   │   │   ├── attendance.routes.js
│   │   │   ├── audit.routes.js
│   │   │   ├── auth.routes.js
│   │   │   ├── dashboard.routes.js
│   │   │   ├── desks.routes.js
│   │   │   ├── documents.routes.js
│   │   │   ├── hospitality.routes.js
│   │   │   ├── idcards.routes.js
│   │   │   ├── participants.routes.js
│   │   │   ├── realtime.routes.js
│   │   │   ├── reports.routes.js
│   │   │   ├── settings.routes.js
│   │   │   └── users.routes.js
│   │   ├── services/
│   │   │   ├── audit.js
│   │   │   ├── realtime.js
│   │   │   └── storage.js
│   │   ├── utils/crypto.js
│   │   ├── validators/schemas.js
│   │   ├── app.js
│   │   └── server.js
│   └── tests/integration.test.js
├── frontend/
│   ├── index.html
│   └── src/
│       ├── api/client.js
│       ├── components/
│       ├── context/
│       └── pages/
├── scripts/dev.js
├── render.yaml
└── package.json
```

---

## Local Development Setup

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy `backend/.env.example` to `backend/.env` and configure:
- `DATABASE_URL` (PostgreSQL connection string) — or set `USE_EMBEDDED_PG=true` for local development without a separate PostgreSQL server.
- `SUPABASE_DATABASE_URL` (optional) to use Supabase Postgres; when set, it takes precedence over `DATABASE_URL`. Use the connection string from your Supabase project's Database settings.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DOCUMENT_URL_SECRET`, `AADHAAR_ENCRYPTION_KEY` (generate 64-char hex strings).
- `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_STORAGE_BUCKET` (for private document storage). Keep the secret key backend-only.

### 3. Run Database Migrations & Initial Seed
```bash
npm run migrate
npm run seed
```
> **Initial Super Admin Setup:** Never hardcode production passwords. Set `INITIAL_ADMIN_USER_ID=ryps.admin` and `INITIAL_ADMIN_PASSWORD=<strong-password>` before running `npm run seed`, **OR** open the login page on first boot when no users exist to provision the initial Super Admin securely through the setup form.

### 4. Start Development Servers
```bash
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`

### 5. Run Automated Integration Tests
```bash
npm test
```

---

## Supabase Database and Private Storage Setup

1. In Supabase, open **Storage → New bucket** and create a **Private** bucket named `ryps-private-documents` (do **not** mark it public).
2. Keep the bucket private and do not add public read policies. The backend accesses it with `SUPABASE_SECRET_KEY` and issues time-limited signed URLs (`SIGNED_URL_TTL_SECONDS=300`) after enforcing role-based access.
3. Configure `SUPABASE_URL` and `SUPABASE_SECRET_KEY` only in the backend environment. Never expose the secret key in frontend code or commit it to Git. `SUPABASE_SERVICE_ROLE_KEY` remains supported as a legacy environment variable.
4. To use Supabase as the app database, set `SUPABASE_DATABASE_URL` to the connection string from **Connect → Session pooler** when the deployment host requires IPv4. For strict TLS verification, download the project's root certificate from **Database Settings → SSL Configuration** and set its PEM contents as `DATABASE_SSL_CA`. The app's migrations run on startup.
5. Supabase connection details are not committed. For Render, add `SUPABASE_DATABASE_URL`, `DATABASE_SSL_CA` (when required by the Supabase certificate chain), `SUPABASE_URL`, and a rotated `SUPABASE_SECRET_KEY` in the service's environment settings. The existing Render PostgreSQL database remains provisioned as a fallback; selecting Supabase does not migrate or delete its data.
6. Migration `006_supabase_rls.sql` enables row-level security and removes direct table/sequence grants from Supabase `anon` and `authenticated` roles. The backend connects through its server-side PostgreSQL credentials; the browser should not query these tables with the publishable key.

---

## Deployment on Render

A complete Infrastructure-as-Code blueprint is provided in `render.yaml`:

1. Push this repository to GitHub/GitLab.
2. In Render Dashboard, choose **New + → Blueprint** and select the repository.
3. Render provisions:
   - PostgreSQL database (`ryps-postgres`)
   - Node.js Web Service (`ryps-control-centre`) that installs backend and frontend dependencies, builds the React Vite frontend into `frontend/dist`, runs `npm run migrate --prefix backend && npm run seed --prefix backend`, and serves both API and frontend over HTTPS.
4. Set the remaining secret environment variables in Render (`INITIAL_ADMIN_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `FRONTEND_ORIGIN`).

For a Web Service created directly from the GitHub repository instead of the Blueprint, set **Root Directory** to the repository root, **Build Command** to `npm run build`, and **Start Command** to `npm run migrate --prefix backend && npm run seed --prefix backend && npm start --prefix backend`. The root build script installs both packages before running Vite.

---

## Security & UIDAI / DPDP Compliance Notes

- **Password Security:** Passwords hashed with `bcryptjs` (cost factor 12). Login rate limiting + configurable failed-attempt account lockout.
- **Session Management:** JWT access tokens + rotating refresh tokens stored in `HttpOnly`, `SameSite=Lax`, `Secure` cookies, plus configurable server-enforced inactivity auto-logout.
- **Aadhaar Protection:** Aadhaar numbers are encrypted at rest with AES-256-GCM, displayed masked (`XXXX-XXXX-1234`) by default, hidden from Hospitality & unpermitted Volunteers, never included in QR codes or standard exports, and securely purgeable post-event via **Settings → Aadhaar Data Retention & Secure Purge**.
- **Verification Integrity:** Visual inspection of uploaded Aadhaar images checks legibility and consistency only and is explicitly labelled as non-cryptographic; optional UIDAI Secure QR/Offline XML inspection is supported without unauthorised CIDR lookups or OTP calls.
- **Immutable Audit Logs:** Database trigger `trg_audit_logs_immutable` prevents `UPDATE` or `DELETE` operations on `audit_logs`.
