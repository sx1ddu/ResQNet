# ResQNet — Emergency Response & Operations Coordination Platform

> **Disclaimer:** ResQNet is an educational software engineering and portfolio platform designed to model emergency coordination workflows. It is **not** a certified or operational emergency service. In any real emergency, always contact official emergency services immediately (such as `112`, `911`, or local authorities).

**ResQNet** is a full-stack emergency incident reporting, triage, dispatch, and facility coordination platform built on the MERN stack (**MongoDB, Express.js, React, Node.js**) with **Socket.IO** real-time synchronisation, **GridFS** binary media storage, and **Leaflet** geospatial mapping. It unifies citizens, Emergency Operations Center (EOC) operators, field rescue teams, and medical/shelter facility managers around a single strongly consistent operational state machine.

---

## Table of Contents

1. [Core Capabilities & User Workflows](#1-core-capabilities--user-workflows)
2. [System Architecture](#2-system-architecture)
3. [Incident Lifecycle, Severity & Trust Scoring](#3-incident-lifecycle-severity--trust-scoring)
4. [Security, Authentication & Data Privacy](#4-security-authentication--data-privacy)
5. [Real-Time Synchronisation & Offline Resilience](#5-real-time-synchronisation--offline-resilience)
6. [API Overview & Contract](#6-api-overview--contract)
7. [Repository Structure](#7-repository-structure)
8. [Local Development Setup](#8-local-development-setup)
9. [Automated Testing, Linting & Quality Checks](#9-automated-testing-linting--quality-checks)
10. [Administration, Seeding & Database Migrations](#10-administration-seeding--database-migrations)

---

## 1. Core Capabilities & User Workflows

ResQNet enforces strict role-based workspaces across five primary user groups:

### Public & Anonymous Visitors (`/`, `/alerts`, `/preparedness`, `/accessibility`, `/privacy`)
- **Public Emergency Broadcasts (`/alerts`):** Anonymous access to active public alerts (`GET /api/v1/alerts/active`) with live updates and explicit error/retry states so network failures are never misrepresented as an all-clear.
- **Preparedness, Accessibility & Privacy Guides:** Static operational guidance, accessibility reference (`/help/accessibility`), and platform privacy guarantees.

### Citizens (`/citizen`, `/citizen/report`, `/citizen/facilities`, `/profile`)
- **Incident & One-Tap SOS Reporting:** Submit categorized emergencies (`medical`, `fire`, `structural`, `flood`, `earthquake`, `other`) or critical SOS reports using an interactive geospatial `LocationPicker` (decoupled from device GPS fallback coordinates), urgency selector, affected-headcount entry, and photo evidence uploads (stored in MongoDB GridFS).
- **Idempotent Submissions:** Automatic `Idempotency-Key` request headers prevent duplicate incidents on unstable mobile networks or double submissions.
- **Citizen Dashboard & Tracking:** Track personal reports in real time, monitor responder dispatch status, and inspect nearby operational hospitals and relief shelters (`/citizen/facilities`).
- **Crowd Verification:** Eligible nearby citizens (account age ≥ 24 hours, within 10 km, non-reporter) can corroborate or flag active incidents (`confirm` / `reject` / `unsure`).
- **Safety Guidance Assistant:** Interactive citizen assistant providing category-specific immediate safety instructions while collecting emergency information.

### Emergency Operations Center — EOC & Admin (`/eoc`, `/eoc/incidents/:id`, `/eoc/verification`, `/eoc/directory`, `/eoc/broadcasts`)
- **Operations Console & Live Triage Queue:** View prioritised active incidents alongside multi-facet operational metrics (`/api/v1/incidents/summary` excluding rejected and merged noise), trust score breakdowns, and automated category/severity recommendations.
- **Incident Command Workspace:** Execute auditable state transitions (`verify`, `assign`, `escalate`, `resolve`, `reject`, `close`, `reopen`), override effective severity or category with mandatory reasons, review duplicate candidates, merge confirmed duplicates safely, and reverse mistakes via `unmerge`.
- **Rescue Dispatch & Fleet Coordination:** Assign available rescue teams to verified or open incidents (`PUT /api/v1/incidents/:id/assignment`), inspect active team workloads, or reassign responders.
- **Natural-Language Operational Query Assistant:** Translates natural-language operator queries (for example, `"show highly trusted flood incidents"` or `"not verified sos unassigned"`) into structured filter queries.
- **Organisation Verification Queue & Responder Directory:** Inspect responder/facility proof documents stored privately in GridFS, approve or reject pending registrations, and browse operational responders.
- **Emergency Broadcasts:** Publish severity-tagged public advisories and dismiss active broadcasts.

### Field Rescue Teams (`/rescue`, `/rescue/incidents/:id`)
- **Dispatch & Claim Queue:** View assigned incidents and optionally self-claim verified open incidents (governed by `RESCUE_SELF_CLAIM` and `MAX_ACTIVE_ASSIGNMENTS`).
- **Mission Execution:** Advance incident states through field execution milestones (`dispatched` → `en_route` → `on_scene` → `resolved` or `escalated`) with conflict-safe revision checks and coordinate navigation links.

### Medical & Shelter Facilities (`/hospital`, `/shelter`)
- **Facility Capacity Console:** Manage hospital beds and shelter capacity (`available`, `occupied`, `capacity`, open/closed operational status) using atomic delta adjustments (`+1`/`-1`) or explicit capacity updates.
- **Draft Protection:** Local edits remain isolated from incoming real-time cache refreshes so live socket broadcasts never overwrite an operator's unsaved form values.

---

## 2. System Architecture

### Backend — Layered Modular Monolith (`backend/src/`)
The backend uses Express.js, Mongoose 8, and Socket.IO 4 structured into four strictly enforced dependency layers verified statically via ESLint (`backend/eslint.config.js`):

```
http/ (Controllers, Routes, Zod Schemas, Middleware, Presenters)
  └──▶ application/ (Use-Case Services & Orchestration)
         ├──▶ domain/ (Pure Business Rules — zero Express/Mongoose/Socket imports)
         └──▶ adapters/ (Mongoose Repositories, GridFS, Classifier Engines, Socket.IO)
```

1. **`domain/`:** Framework-independent rules for incident state transitions, severity floors, Wilson trust math, duplicate scoring, permission checks, password validation, facility capacity invariants, and query parsing.
2. **`application/`:** Stateless use-case services returning `{ result, events }` tuples (`incidentService`, `voteService`, `duplicateAdvisor`, `sessionService`, `authService`, `verificationService`, `facilityService`, `alertService`, `fileService`, `enrichmentService`, `assistantService`).
3. **`adapters/`:** Persistence models (`User`, `Session`, `Incident`, `IncidentVote`, `Facility`, `Alert`) and conditional-update repositories (`incidentRepository`), MongoDB `uploads` GridFS bucket, pluggable classification providers (`ruleClassifier` v2 + optional opt-in external Gemini HTTP adapter), and room-isolated Socket.IO server (`rooms`, `eventPublisher`).
4. **`http/`:** Request-ID propagation (`X-Request-Id`), Zod `.strict()` schema validation (`validate.js` writing exclusively to `req.valid`), centralised `AppError` handling (`mapDomainError`, `errorHandler`), role-specific response presenters, `/api/v1/*` routes, and backwards-compatible `/api/*` adapters.

### Frontend — Feature-Based SPA (`frontend/src/`)
Built with React 18, Vite 5, Tailwind CSS, TanStack Query 5, React Router 6, and Leaflet:
- **Centralized Networking (`lib/apiClient.js`, `lib/queryClient.js`, `lib/socketClient.js`):** Single Axios instance with single-flight refresh locking (`navigator.locks` with `BroadcastChannel` fallback), TanStack Query server-state caching, and a singleton Socket.IO connection with reconnect resynchronisation.
- **Route-Level Code Splitting (`app/routes.jsx`):** Every page component is loaded via `React.lazy()` and wrapped in an `ErrorBoundary`, ensuring lean initial bundle delivery (`check-bundle.mjs`).
- **Shared Accessibility & UI Primitives (`shared/components/`):** `QueryState` (distinguishing loading, empty, and error states), `LiveRegion` (`aria-live` announcements), accessible modal `ReasonDialog`, and blob-fetching `AuthenticatedImage`.

---

## 3. Incident Lifecycle, Severity & Trust Scoring

### Incident State Machine (`domain/incident/stateMachine.js`)
Every status change passes through a centralised transition table (`T1–T14`) enforcing allowed source/target states, caller roles, assignee requirements, mandatory reason strings, and optimistic concurrency (`revision` match):

- **Core States:** `unverified`, `verified`, `assigned`, `dispatched`, `en_route`, `on_scene`, `escalated`, `resolved`, `rejected`, `merged`, `closed`
- **Backend-Computed UI Affordances:** Presenters return `allowedActions[]` on every incident response so client views render only permitted transitions for the authenticated user and current revision.
- **Concurrency Safety:** Claims, assignments, occupancy updates, and state transitions execute atomic conditional MongoDB `findOneAndUpdate` queries combining `_id`, `revision`, and invariant predicates (e.g., `assignedTeamId: null`), returning HTTP `409 Conflict` when another actor wins a race.

### Severity Policy (`domain/incident/severityPolicy.js`)
- Separates reporter urgency, SOS floor (`high`), non-authoritative automated triage suggestion (raise-only; cannot downgrade below reporter urgency or the SOS floor), and EOC overrides.
- Derives `effectiveSeverity` deterministically from those inputs.

### Five-Signal Trust Score (`domain/incident/trustPolicy.js`)
- Computes incident reliability (`0–100`) exclusively on the server across five signals:
  1. **Proximity** (`25` pts)
  2. **Reporter Reputation** (`20` pts)
  3. **Crowd Corroboration** (`25` pts via Wilson lower confidence bound over weighted votes in `IncidentVote`)
  4. **Authority Decision** (`15` pts, decoupled from incident lifecycle status)
  5. **Automated Classifier Confidence** (`15` pts)
- Enforces an uncorroborated ceiling of **70** unless independent crowd confirmation or authority verification is present.
- Derived fields (`isEscalated`, `effectiveSeverity`, `crowdSummary`, `trust`) are computed deterministically on write rather than trusting client payload properties.

### Advisory Duplicate Detection (`domain/incident/duplicatePolicy.js`)
- Evaluates spatial proximity, category match, and temporal overlap (`DUPLICATE_WINDOW_HOURS`) while excluding `rejected` and `merged` records.
- Suggestions are strictly advisory (`status: 'pending' | 'dismissed' | 'accepted'`); an EOC operator explicitly inspects, merges, or reverses (`unmerge`) incidents without risking silent data loss.

### Automated Incident Triage & Query Assistant
- By default, `ruleClassifier` performs deterministic local text classification using word-boundary tokenization, negation propagation (e.g., excluding `"no fire or smoke"`), bigram scoring, and headcount extraction.
- Optional asynchronous classification via Google Gemini can be enabled strictly as a non-authoritative advisory signal with strict request timeouts, concurrency limits, daily quotas, control-character stripping, prompt XML escaping, and PII redaction (`minimiseForExternalAi`).

---

## 4. Security, Authentication & Data Privacy

- **Multi-Session Refresh Rotation:** Login issues a short-lived signed JWT access token (`15m` default) alongside an opaque `HttpOnly` refresh cookie whose SHA-256 hash is tracked per device in the `sessions` collection. Refresh requests validate the `Origin` header, rotate the token with a 15-second concurrency grace window, and revoke the entire session token family if token replay is detected outside the grace window.
- **Account Protection & Passwords:** Passwords enforce a 10–72 byte UTF-8 length bound and are checked against a denylist of compromised passwords (`common-passwords.txt`), hashed with bcrypt (cost 12), and protected against timing-based account enumeration during login.
- **Public Registration Scope:** Public signup permits `citizen`, `rescue_team`, `hospital`, and `shelter` accounts (`rescue_team`, `hospital`, and `shelter` require EOC document verification); higher-privilege roles (`eoc`, `admin`) can only be assigned via database administration scripts.
- **Object & Property-Level Authorization:** Incident and facility endpoints project documents through role-aware presenters (`toPublic`, `toCitizen`, `toRescue`, `toEoc`, `toPublicFacility`), hiding reporter PII and internal notes from unauthorized readers and rounding public coordinates to 3 decimal places.
- **Injection, Rate Limiting & File Safety:**
  - Strict Zod schemas validate all body, query, and parameter objects (`whitelist` only; controllers cannot access raw `req.body`, `req.query`, or `req.params`).
  - Proxy-aware rate limiting (`TRUST_PROXY`), CORS exact-origin validation (wildcards blocked), and Helmet security headers.
  - GridFS uploads inspect file magic bytes (`PNG`, `JPEG`, `PDF`), enforce a 5 MB per-file cap and 300 MB global quota, restrict document downloads by ownership/EOC role, and serve files with `X-Content-Type-Options: nosniff`.
- **Clean Error Boundaries:** Infrastructure/database failures return `503 SERVICE_UNAVAILABLE` rather than triggering misleading `401` client logouts; production responses never leak stack traces or internal database messages.

---

## 5. Real-Time Synchronisation & Offline Resilience

- **Authenticated Rooms (`adapters/realtime/rooms.js`):** Socket connections authenticate on handshake, verify origin allowlists, join role-authorized rooms (`eoc`, `team:<id>`, `user:<id>`, `public`), enforce connection limits, and schedule clean disconnect/re-authentication checks on token expiry.
- **Thin Events & Cache Patching:** Events (`incident:changed`, `alert:changed`, `facility:changed`) carry minimal DTOs and revision numbers. Clients compare incoming revisions against cached TanStack Query entries to drop stale updates, invalidate selectively, pause polling while healthy, and run catch-up resyncs upon reconnection.
- **Service Worker (`frontend/public/sw.js`):** Enforces CORS tile requests and maintains a bounded 1,500-entry LRU offline map tile cache.

---

## 6. API Overview & Contract

The versioned REST API is served under **`/api/v1`** and documented in OpenAPI 3.1 at [docs/api/openapi.yaml](docs/api/openapi.yaml):

| Group | Base Path | Key Endpoints |
|---|---|---|
| **Health** | `/api/v1/health` | `GET /live`, `GET /ready` |
| **Auth & Sessions** | `/api/v1/auth` | `POST /register`, `/login`, `/refresh`, `/logout`, `/logout-all`, `GET /me`, `GET /sessions`, `DELETE /sessions/:sid` |
| **Incidents** | `/api/v1/incidents` | `GET /`, `GET /summary`, `GET /:id`, `POST /` (with `Idempotency-Key`) |
| **Incident Commands** | `/api/v1/incidents/:id` | `POST /transitions`, `POST /claim`, `PUT/DELETE /assignment`, `PUT/DELETE /votes/me`, `POST /authority-decisions`, `POST /severity-override`, `POST /category-override` |
| **Duplicates** | `/api/v1/incidents/:id` | `GET /duplicate-candidates`, `POST /duplicate-suggestion/dismiss`, `POST /merge`, `POST /unmerge` |
| **Teams** | `/api/v1/teams` | `GET /` (EOC team workload & availability lookup) |
| **Facilities** | `/api/v1/facilities` | `GET /public`, `GET /`, `GET /mine`, `POST /`, `PATCH /:id`, `PATCH /:id/occupancy` |
| **Verification** | `/api/v1` | `POST /me/verification-document`, `GET /verification/submissions`, `GET /verification/submissions/:userId/document`, `POST /verification/submissions/:userId/decision` |
| **Files & Alerts** | `/api/v1` | `POST /uploads`, `GET /files/:fileId`, `GET /alerts/active`, `GET/POST /alerts`, `PATCH /alerts/:id/dismiss` |
| **Classification & Assistant** | `/api/v1` | `POST /ai/classify`, `POST /assistant/messages` |

Legacy `/api/*` endpoints remain mapped in [backend/src/http/routes/legacy/index.js](backend/src/http/routes/legacy/index.js) through the same application services and presenters.

---

## 7. Repository Structure

```text
ResQNet-v1/
├── .github/
│   ├── workflows/ci.yml              # CI pipeline (backend lint/unit/int/audit, frontend lint/test/build/knip, OpenAPI lint)
│   └── dependabot.yml
├── backend/
│   ├── Dockerfile                    # Multi-stage non-root Node 20 container
│   ├── eslint.config.js              # Layering & req.* boundary lint rules
│   ├── scripts/
│   │   ├── migrate.js                # Migration runner with DB lock & --dry-run / --status
│   │   ├── admin.js                  # CLI for suspend / unsuspend / set-role
│   │   └── migrations/000..012-*.js  # Ordered schema, index, GridFS & contract migrations
│   ├── src/
│   │   ├── config/                   # Zod env loader, CORS, Pino logger, DB readiness
│   │   ├── shared/                   # Errors, geo helpers, ID utilities
│   │   ├── domain/                   # Pure business rules (incident, identity, facility, assistant)
│   │   ├── application/              # Use-case services & coordination
│   │   ├── adapters/                 # Mongoose models/repos, GridFS, classifiers, Socket.IO
│   │   ├── http/                     # Controllers, middleware, presenters, v1 & legacy routes, Zod schemas
│   │   ├── seed/                     # Idempotent demo dataset & guarded seeder
│   │   ├── app.js
│   │   └── server.js                 # Process handlers & graceful SIGTERM/SIGINT drain
│   └── tests/                        # Unit, OpenAPI contract, integration & concurrency tests
├── frontend/
│   ├── Dockerfile.prod               # Unprivileged nginx static SPA container (port 8080)
│   ├── scripts/check-bundle.mjs      # Verifies build chunks & absence of embedded demo credentials
│   ├── public/sw.js                  # Service worker with bounded CORS map tile cache
│   └── src/
│       ├── app/                      # AppProviders, RequireRole, lazy route table
│       ├── lib/                      # Axios client, QueryClient, Socket client, error classes
│       ├── shared/                   # Constants, hooks (useForm, useGeolocation, useIdempotencyKey), UI primitives
│       ├── features/                 # Domain modules (alerts, assistant, auth, citizen, dashboard, facilities, incidents, public, realtime, reporting, rescue, verification)
│       ├── layouts/                  # Role-specific shells
│       └── test/                     # Vitest + React Testing Library + MSW tests
├── docs/
│   └── api/                          # OpenAPI 3.1 contract specification & Redocly lint config
├── docker-compose.yml                # Local MongoDB 7 replica set + backend + Vite dev stack
├── docker-compose.prod.yml           # Self-hosted hardened production stack
├── DEPLOYMENT.md                     # Production deployment, environment, migration & operations guide
└── README.md
```

---

## 8. Local Development Setup

### Prerequisites
- **Node.js** `>= 18` (tested on Node 20 LTS) and **npm**
- **MongoDB Replica Set** (MongoDB Atlas cluster or local Docker `mongo:7 --replSet rs0`, required for conditional write semantics and integration tests)
- Optional: **Docker & Docker Compose** for one-command containerized local execution

### Option A: Docker Compose (Recommended for Quick Local Stack)
```bash
cp backend/.env.example backend/.env
# Update secrets in backend/.env if needed, then start MongoDB (rs0), backend API, and frontend dev server:
docker compose up --build
```
The frontend runs at `http://localhost:5173` and the backend API runs at `http://localhost:5000`.

### Option B: Manual Node Process Startup

#### 1. Backend
```bash
cd backend
cp .env.example .env
# Edit .env: set MONGO_URI, CORS_ORIGINS, JWT_ACCESS_SECRET (>= 32 bytes), IP_HASH_SALT (>= 16 chars)
npm install
npm run migrate
npm run dev
```

#### 2. Optional Demo Dataset (Non-Production Only)
To populate sample citizen, EOC, rescue, hospital, shelter accounts, incidents, facilities, votes, and alerts:
```bash
cd backend
npm run seed:dry-run    # Preview records without writing to MongoDB
npm run seed            # Requires non-production or DEMO_MODE=true
```
For local demo UI testing only, set `DEMO_MODE=true` in `backend/.env` and `VITE_DEMO_MODE=true` + `VITE_DEMO_PASSWORD=<password>` in `frontend/.env`.

#### 3. Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

---

## 9. Automated Testing, Linting & Quality Checks

### Backend Checks
```bash
cd backend
npm run lint          # ESLint (architecture boundaries & syntax)
npm run test:unit     # Domain, severity, trust, presenter, permission, & OpenAPI contract tests
npm run test:int      # Supertest HTTP, Socket.IO, security, & parallel concurrency tests (requires MongoDB binary/VC++ redistributable on Windows)
npm audit --omit=dev --audit-level=high
```

### Frontend Checks
```bash
cd frontend
npm run lint          # ESLint + React hooks + named import verification
npm test              # Vitest + React Testing Library + MSW workflow/cache/error-state suite
npm run build         # Production Vite bundle with code splitting
npm run check:bundle  # Verifies bundle output & scans against leaked demo credentials
npx knip --production # Dead-code / unused export verification
```

### OpenAPI Specification Lint
```bash
npx @redocly/cli@1 lint --config docs/api/redocly.yaml docs/api/openapi.yaml
```

---

## 10. Administration, Seeding & Database Migrations

- **Schema & Index Migrations (`backend/scripts/migrate.js`):**
  - `npm run migrate -- --dry-run` — Preview pending migrations (`000`–`012`) without altering the database.
  - `npm run migrate` — Acquire exclusive distributed lock (`migrations` collection) and execute unapplied migrations + post-run `verify()` assertions.
  - `npm run migrate:status` — List applied vs pending migrations.
- **Operator Account CLI (`backend/scripts/admin.js`):**
  - `npm run admin -- suspend <email>` — Suspend an account and revoke all active sessions immediately.
  - `npm run admin -- unsuspend <email>` — Re-activate a suspended account.
  - `npm run admin -- set-role <email> <role>` — Promote or reassign privileged accounts (`citizen`, `rescue_team`, `hospital`, `shelter`, `eoc`, `admin`, etc.).
- **Deployment Operations:** Refer to [DEPLOYMENT.md](DEPLOYMENT.md) for production environment variables, Render/Vercel configuration, container hardening, migration cutover (`012`), backups, health probes, and incident recovery procedures.
