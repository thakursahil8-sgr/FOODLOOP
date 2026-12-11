# FoodLoop – Smart Food Waste Reduction & Redistribution Platform

FoodLoop connects partner restaurants, verified NGOs, and neighborhood volunteers so surplus food reaches people who need it before it spoils.

## Tech Stack

- **Frontend:** React + Vite + Tailwind CSS
- **Backend:** Node.js + Express
- **Database, Auth & Storage:** Supabase (PostgreSQL + RLS + Supabase Auth + Supabase Storage)

---

## Project Structure

```text
Mealbridge/
├── .env.example                          # Frontend env template (public keys only)
├── .gitignore
├── index.html
├── package.json
├── vite.config.js
├── public/
│   └── images/                           # Hero produce cutouts & partner bistro image
├── src/
│   ├── App.jsx
│   ├── index.css
│   ├── main.jsx
│   ├── lib/
│   │   └── supabaseClient.js             # Browser-safe Supabase client (anon key only)
│   ├── data/
│   │   └── mockDashboardData.js          # Landing page dashboard preview data
│   └── components/                       # Existing landing UI & dashboard preview
├── server/
│   ├── .env.example                      # Backend env template (includes service role placeholder)
│   ├── package.json
│   └── src/
│       ├── app.js                        # Express app, CORS, JSON parser, error middleware
│       ├── index.js                      # Server entry point
│       ├── config/
│       │   ├── env.js                    # Environment loader & validation
│       │   └── supabase.js               # Server-side admin & user-scoped Supabase clients
│       ├── controllers/
│       │   └── healthController.js       # GET /api/health controller
│       ├── middleware/
│       │   ├── errorHandler.js           # 404 & global error handling
│       │   └── requestLogger.js          # Request timing logger
│       ├── routes/
│       │   ├── index.js                  # Root /api router
│       │   └── healthRoutes.js           # /api/health route
│       └── services/
│           └── healthService.js          # Honest server & Supabase config/DB readiness check
└── supabase/
    ├── SECURITY_TEST_PLAN.md             # Verification test cases for schema, RLS, RPC, and storage
    ├── migrations/                       # Original v1 migrations (preserved for comparison)
    │   ├── 001_initial_schema.sql
    │   ├── 002_indexes.sql
    │   ├── 003_rls_policies.sql
    │   └── 004_reservation_and_storage.sql
    └── migrations_v2/                    # Corrected, hardened migrations (USE THESE)
        ├── 001_schema.sql                # Schema, audit timestamps, JSONB, ownership & role triggers
        ├── 002_indexes.sql               # Indexes + single-NGO reservation partial unique index
        ├── 003_rls_and_permissions.sql   # Non-recursive helpers, state-machine guards, grants & RLS
        └── 004_reservation_and_storage.sql # Atomic reserve_food_donation RPC & private Storage RLS
```

---

## Setup Instructions

### 1. Execute Corrected Supabase SQL Migrations (`migrations_v2`)

> **Important:** Use `supabase/migrations_v2/` (not `supabase/migrations/`, which is kept only for comparison).

Open your Supabase project's **SQL Editor** and execute these files **in exact order**:

1. `supabase/migrations_v2/001_schema.sql`
2. `supabase/migrations_v2/002_indexes.sql`
3. `supabase/migrations_v2/003_rls_and_permissions.sql`
4. `supabase/migrations_v2/004_reservation_and_storage.sql`

After executing, run through the verification checks in `supabase/SECURITY_TEST_PLAN.md`.

### 2. Configure Environment Variables

**Frontend (root `.env`):**
```bash
cp .env.example .env
```
Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_BASE_URL`.

**Backend (`server/.env`):**
```bash
cp server/.env.example server/.env
```
Set `PORT`, `CORS_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

> **Security Note:** Never place `SUPABASE_SERVICE_ROLE_KEY` in root `.env` or any `VITE_*` variable.

### 3. Install Dependencies & Run Locally

**Frontend:**
```bash
npm install
npm run dev
```

**Backend API:**
```bash
cd server
npm install
npm run dev
```

Verify the backend health endpoint:
```text
GET http://localhost:5000/api/health
```
