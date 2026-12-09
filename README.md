# ResQNet — Emergency Coordination Platform (Portfolio Project)

**A full-stack web application that models how citizens, an Emergency Operations Centre (EOC), rescue teams, hospitals and shelters coordinate around emergency incidents.**

> **Disclaimer.** ResQNet is an educational, portfolio-level software engineering project. It is **not** a certified or operational emergency service, it is not connected to any real dispatch system, and all demo organisations and phone numbers are fictional. In a real emergency, contact official emergency services (for example `112`) immediately.

---

## Contents

1. [Project identity](#1-project-identity)
2. [Features by role](#2-features-by-role)
3. [Technology stack](#3-technology-stack)
4. [Architecture](#4-architecture)
5. [Core engineering decisions](#5-core-engineering-decisions)
6. [Database design](#6-database-design)
7. [API](#7-api)
8. [Security](#8-security)
9. [Project structure](#9-project-structure)
10. [Local installation and execution](#10-local-installation-and-execution)
11. [Testing and quality assurance](#11-testing-and-quality-assurance)
12. [Performance metrics](#12-performance-metrics)
13. [Deployment](#13-deployment)
14. [Current project status](#14-current-project-status)
15. [Engineering highlights](#15-engineering-highlights)
16. [Future improvements](#16-future-improvements)

---

## 1. Project identity

| | |
|---|---|
| **Name** | ResQNet |
| **Purpose** | Demonstrate a correct, secure and explainable design for multi-role emergency coordination: reporting, triage, verification, dispatch, facility capacity and public alerts. |
| **Problem** | During a disaster, reports arrive from many people, of uneven quality, often duplicated, while responders and facilities have limited capacity. A coordination tool must keep one consistent state under concurrency, never lose an emergency, never leak reporters' personal data, and keep working when optional services (AI, network) fail. |
| **Intended users** | Students, reviewers and interviewers evaluating the engineering; the modelled roles are citizens, EOC operators/admins, rescue teams, hospital and shelter staff. |
| **Status** | Portfolio project. See [Current project status](#14-current-project-status) for what was and was not verified. |

---

## 2. Features by role

### Public (no account)
- **Active alerts** (`/alerts`) loaded from `GET /api/v1/alerts/active`, updated live over Socket.IO. A failed request shows an explicit error ("Unable to load alerts. Check official channels or call 112."), never an empty "no alerts" state.
- Static **preparedness**, **accessibility** and **privacy** pages.

### Citizen
- **Report an incident or SOS** with a map location picker (GPS, map pin or address), optional urgency (an SOS is never below `high`), optional category, and up to 3 PNG/JPEG photos (stored in GridFS).
- **Exactly-once submission:** each report carries an `Idempotency-Key`; retries after network errors return the original report instead of creating a duplicate.
- **Track own reports** (status, trust state, assigned team name, timeline).
- **Corroborate nearby incidents** (confirm/dispute) when eligible: not the reporter, account older than 24 h, incident open and less than 24 h old, and within 10 km if a GPS position is attached (votes without GPS count half). Other incidents are shown only as a privacy projection (category, severity, status, coordinates rounded to about 110 m).
- **Facility finder** and a **safety-guidance assistant** (rule-based advice plus nearest operational shelters).

### EOC operator / admin
- **Dashboard** with server-side summary counts and an incident queue.
- **Incident command:** acknowledge, reject, resolve, reopen, restore; severity and category overrides with an audited reason; authority confirmation/rejection; duplicate review (merge / unmerge / dismiss suggestion).
- **Dispatch:** assign, reassign and unassign rescue teams (with the team's current workload shown).
- **Organisation verification queue** (approve/reject uploaded documents), responder directory, and **public broadcasts** (create/dismiss alerts).
- **Query assistant** that turns phrases like "critical flood unassigned" into structured filters.

### Rescue team (verified organisation)
- **Assigned** and **claimable** incident lists; **self-claim** (configurable) limited to `MAX_ACTIVE_ASSIGNMENTS` (default 3) active incidents.
- Start work, resolve with a resolution code, confirm authenticity on scene, reporter contact visible only to the assigned team.

### Hospital and shelter staff (verified organisation)
- **Capacity console:** +/- adjustments (atomic), absolute occupancy and total capacity edits (optimistic concurrency), open/close facility. Unsaved form values are not overwritten by live updates; a conflict notice offers "Use latest" / "Keep mine".

### Limitations (not implemented)
- Volunteer/NGO roles exist in the data model but have no dedicated workspace and cannot register publicly.
- No admin web UI (an admin CLI exists: `npm run admin`), no MFA, no e-mail verification, no offline queueing of reports, no native mobile app.

---

## 3. Technology stack

Versions are those resolved in the committed lockfiles and verified during QA.

| Technology | Version | Responsibility | Why it is used |
|---|---|---|---|
| Node.js | 22 LTS (`^22.22.2 \|\| >=24.15.0`) | Runtime for API, tooling | Required by helmet 9, Mongoose 9, Vite 7, Vitest 5 and jsdom 31; same version in CI and Docker |
| Express | 4.22 | HTTP server | Mature, minimal, well understood |
| Mongoose / MongoDB | 9.13 (driver 7.9) / MongoDB 7 or later (replica set recommended) | Persistence, conditional updates, transactions, GridFS, geospatial queries | Document model fits incidents; atomic single-document updates. Upgraded from 8.24 during QA to clear driver advisories |
| Socket.IO | 4.8 | Real-time events | Rooms map cleanly to authorization scopes |
| Zod | 4.6 | Request and configuration validation | Strict schemas, readable errors |
| jsonwebtoken / bcryptjs | 9.0 / 2.4 | Access tokens / password hashing | Standard, dependency-light |
| helmet, cors, express-rate-limit, cookie-parser | 9.0 / 2.8 / 7.5 / 1.4 | Security headers, CORS allow-list, rate limiting, refresh cookie | Small, focused middleware |
| multer | 2.5 | Multipart uploads (memory storage with limits) | Bounded uploads before GridFS write |
| pino, pino-http | 10.4 / 11.0 | Structured JSON logs with redaction | Request IDs in every log line |
| React | 18.3 | UI | Component model, ecosystem |
| Vite | 7.3 (`@vitejs/plugin-react` 5.2) | Dev server and build | Fast, code splitting. Upgraded from 5.4 during QA to clear dev-server advisories |
| React Router | 7.18 (`react-router-dom`) | Routing | Upgraded from 6.x during QA to fix published advisories |
| TanStack Query | 5.108 | Server-state cache | Cache patching from thin real-time events |
| Axios | 1.22 | HTTP client | Interceptors for refresh rotation |
| Tailwind CSS | 3.4 | Styling | Utility classes, design tokens |
| Leaflet / react-leaflet | 1.9 / 4.2 | Maps | Open-source maps with OpenStreetMap tiles |
| Gemini API (optional) | configurable model | Optional AI triage suggestions | Off by default (`AI_PROVIDER=rules`) |
| Vitest, Supertest, mongodb-memory-server | 5.1 (backend and frontend), 7.3, 12.0 | Unit, HTTP integration and DB integration tests | Real MongoDB replica set in tests |
| Testing Library, MSW, jsdom | 16.3, 2.7, 31.2 | Frontend component tests | Behaviour-level tests with mocked network |
| ESLint, knip | 9.39, 6.55 | Linting, layer rules, unused code | Architecture rules enforced in CI |
| Docker, GitHub Actions | — | Containers, CI | See [Deployment](#13-deployment) |

---

## 4. Architecture

ResQNet is a **modular monolith**: one Express API (REST + Socket.IO), one MongoDB database, one React SPA. There are no microservices, queues or caches.

```mermaid
flowchart LR
  subgraph Browser["React SPA (Vite)"]
    UI[features/* pages] --> Q[TanStack Query cache]
    Q --> AX[lib/apiClient\nAxios + refresh lock]
    RT[features/realtime\nuseRealtimeSync] --> Q
    SC[lib/socketClient] --> RT
  end
  AX -- "HTTPS /api/v1" --> HTTP
  SC -- "WebSocket (rooms)" --> IO
  subgraph API["Express API (Node 22)"]
    HTTP[http/\nroutes · zod schemas · controllers · presenters] --> APP[application/\nuse-case services]
    APP --> DOM[domain/\npure rules]
    APP --> AD[adapters/\npersistence · realtime · ai · storage]
    IO[adapters/realtime\nsocketServer + eventPublisher]
    AD --> IO
  end
  AD --> DB[(MongoDB\nreplica set + GridFS)]
  AD -. optional .-> GEM[Gemini API]
```

### Backend layers and dependency direction (`backend/src/`)

| Folder | Responsibility | May import |
|---|---|---|
| `http/` | Routes, Zod request schemas, thin controllers, role-aware **presenters**, middleware (request ID, authentication, permissions, validation, rate limiting, error handler) | `application`, `domain`, `shared` |
| `application/` | Use cases (`incidentService`, `voteService`, `facilityService`, `sessionService`, `authService`, `verificationService`, `fileService`, `alertService`, `aiEnrichmentService`, `assistantService`, …). Each returns `{ result, events }`. | `domain`, `adapters`, `shared` |
| `domain/` | Pure rules: state machine, severity, trust, duplicates, permissions, password and capacity policies. No Express, Mongoose or Socket.IO imports (enforced by ESLint). | `shared` |
| `adapters/` | Mongoose models and `incidentRepository`, GridFS storage, rule and Gemini classifiers, Socket.IO server and event publisher | `domain`, `shared` |
| `config/`, `shared/` | Validated environment, logger, database connection; error classes, IDs, geo helpers | — |

### Request lifecycle (example: a rescue team claims an incident)

`POST /api/v1/incidents/:id/claim` → request ID → IP rate limit → JSON parser (bounded) → `authenticate` (JWT verified, session still active) → `requirePermission('incident.claim')` → Zod validation → controller → `incidentService.claim()` (state machine check + transactional workload check + conditional update) → presenter for the caller's view → JSON response → `eventPublisher.publish(events)` to the authorised rooms.

### Real-time event flow
Services return events; only `adapters/realtime/eventPublisher.js` emits. Each event goes only to the rooms allowed to see it (`role:eoc`, `user:<id>`, `session:<sid>`, `responders`, `facility-staff`, `public`) and carries a **thin envelope** (`type`, `eventId`, `id`, `revision`, small non-sensitive `summary`). Clients de-duplicate by `eventId`, ignore stale revisions, patch list caches and refetch details over REST (which applies the presenters). On reconnect the client refetches active queries; polling runs only while disconnected.

### AI integration flow
Incident creation always uses the deterministic **rule classifier** (keyword scoring with negation handling). If `AI_PROVIDER=gemini` is configured, an **asynchronous**, bounded enrichment queue (timeout, one retry, concurrency limit, daily budget, startup recovery sweep) may later **raise** the suggested severity or fill a missing suggested category. AI can never lower urgency, verify, transition, assign or merge incidents.

---

## 5. Core engineering decisions

**Incident state machine** (`domain/incident/stateMachine.js`). Fourteen transitions (T1–T14) are data rows with allowed roles and preconditions (reason, resolution, assigned team, unassigned). A missing row returns `409 ILLEGAL_TRANSITION`; a row that excludes the caller's role returns `403 FORBIDDEN_ACTION`. The same function produces `allowedActions` in API responses, so the UI only shows buttons the server will accept.

| From | To | How | Who |
|---|---|---|---|
| reported | acknowledged | transition (T1) | EOC/admin |
| reported, acknowledged | dispatched | assign (T2) / claim (T3) | EOC / approved rescue team |
| dispatched, in_progress | same status, new team | reassign (T4, reason) | EOC |
| dispatched | acknowledged | unassign (T5, reason) | EOC |
| dispatched | in_progress | transition (T6) | assigned team / EOC |
| in_progress, dispatched | resolved | transition with resolution code (T7, T8) | assigned team / EOC |
| reported, acknowledged | rejected | transition or authority decision (T9, reason) | EOC |
| reported, acknowledged | merged | merge (T10, reason) | EOC |
| resolved | in_progress / acknowledged | reopen (T11 / T13, reason) | EOC |
| rejected | reported | restore (T12, reason) | EOC |
| merged | reported | unmerge (T14, reason) | EOC |

**Severity policy.** Severity is stored as separate sources: reporter urgency, SOS floor (`high`), classifier/AI suggestion and EOC override (with reason). Effective severity = override, otherwise the highest of the others. Automation can therefore raise but never lower urgency.

**Trust scoring.** `score = 100 × (0.10·P + 0.15·R + 0.25·C + 0.35·A + 0.15·K)` with P = claimed proximity of the reporter, R = reporter reputation, C = crowd signal `0.5 + 0.5·(LB_confirm − LB_dispute)`, A = authority decision (confirmed 1, pending 0.5, rejected 0), K = classifier confidence mapped to 0.3–0.7. States: *suspicious* (authority rejected, score ≤ 35, or ≥ 3 full-weight disputers with LB ≥ 0.5), *verified* (authority confirmed, or ≥ 3 full-weight confirmers with LB ≥ 0.5 and score ≥ 60), *highly trusted* (confirmed and ≥ 80), otherwise *unverified*. Without authority confirmation the score cannot exceed 78 (independently recomputed during QA), and "verified" additionally requires at least three independent full-weight confirmations, so a reporter cannot self-verify (a report with only reporter-controlled signals scores 55, unverified).

**Wilson lower confidence bound.** The crowd signal uses the lower end of the 95 % Wilson interval (z = 1.96) instead of a raw ratio, so 1 confirm out of 1 counts as 0.21, not 100 %; 4/4 gives 0.51.

**Idempotency.** `POST /incidents` requires a UUID v4 `Idempotency-Key`. A unique partial index on `{reportedBy, idempotencyKey}` turns concurrent duplicates into a replay (`200`, header `Idempotent-Replayed: true`) of the first incident (`201`).

**Optimistic concurrency.** Incidents and facilities carry an integer `revision`. Writes are `findOneAndUpdate` calls whose filter repeats the precondition (`status`, `revision`, `assignedTeam: null`, …); a lost race returns `409 STALE_REVISION` / `ALREADY_ASSIGNED` instead of overwriting.

**Atomic assignments and merges.** A claim succeeds only if the incident is still unassigned (conditional update). The per-team limit spans several documents, so the count and the claim run in a **MongoDB transaction that first increments the team's own `claimSeq` field**; two concurrent claims by the same team conflict on that document and are retried one after the other. A merge uses the same pattern: the source update and a `mergeSeq` lock write on the target run in one transaction, so crossed merges (A→B and B→A) can never both commit. On a standalone MongoDB without transactions both fall back to the non-transactional path (best effort, logged). EOC assignment is a deliberate dispatch decision and is not capped (the team's workload is shown to the operator).

**Database indexes.** Query-driven: geospatial (`location` 2dsphere), queue (`status, createdAt`), "mine" (`reportedBy, createdAt`), team lists (`assignedTeam, status, updatedAt`, partial), escalated (partial), idempotency (unique partial), merged links (partial), plus unique e-mail, one-vote-per-user and one-facility-per-manager indexes and a TTL index on sessions.

**Session refresh rotation.** Access JWT (HS256, 15 min, issuer/audience pinned) is kept in memory; the refresh token is an HttpOnly cookie `rq_rt = sid.secret` limited to `/api/v1/auth`. The server stores only `sha256(secret)`, rotates it on every refresh, allows a 20-second grace window for two tabs (`409 REFRESH_RACE`), and treats any later reuse as theft (session revoked, sockets disconnected). Every request re-checks that the session is still active.

**Role-based permissions.** One pure module (`domain/identity/permissions.js`) answers `can(actor, action, resource)` and `incidentViewFor(actor, incident)` (`eoc`, `responder`, `owner`, `public` or none → 404).

**Data presenters.** Responses are built field by field per view (`http/presenters/*`). The public view has no title, description or reporter and rounds coordinates; reporter contact is visible only to the assigned team and the EOC. Presenter output is validated against the OpenAPI schemas in a unit test.

**Socket.IO room isolation.** Room membership is computed at an authenticated handshake; anonymous sockets join only `public` (alerts, facility occupancy). Tokens expiring or sessions being revoked disconnect the socket.

**AI provider abstraction.** `adapters/ai/classifier.js` exposes the rule classifier and, when configured, a Gemini adapter (API key sent in a header, prompt-injection delimiters, PII minimisation, output schema validation, timeout).

---

## 6. Database design

| Collection | Main content | Key constraints |
|---|---|---|
| `users` | name, e-mail, bcrypt hash (`select: false`), role, account status, organisation, verification sub-document with history, `claimSeq` (lock counter) | unique e-mail |
| `sessions` | `_id = sid`, user, token hash, previous hash, rotation time, status, sliding/absolute expiry | TTL on `expiresAt` |
| `incidents` | type, title, description, category/severity with assessment sources, status, `revision`, GeoJSON location, reporter location (private), reporter, assigned team, assignment, duplicate suggestion/link, crowd summary, authority decision, trust, AI analysis, resource plan, attachments, resolution, idempotency key, timeline (last 200 entries), `mergeSeq` (lock counter) | 8 query-driven indexes (see above) |
| `incident_votes` | incident, voter, confirm/dispute, weight 0.5/1, claimed distance (collection name is explicit in the model; before QA the app wrote to `incidentvotes` — migration `013` moves those votes) | unique `{incident, voter}` |
| `facilities` | type, name, location, `capacityTotal`, `capacityUsed`, status, statusMode, `revision`, manager | unique partial `managedBy`, 2dsphere |
| `alerts` | message, severity, issuer, active, expiry, idempotency key | unique partial `{issuedBy, idempotencyKey}` |
| `uploads.files` / `uploads.chunks` | GridFS files with metadata owner, purpose, linkedTo, sha256 | private; streamed only after authorization |
| `migrations` | applied migration IDs and lock document | — |

```mermaid
erDiagram
  USER ||--o{ SESSION : has
  USER ||--o{ INCIDENT : reports
  USER ||--o{ INCIDENT : "is assigned (rescue team)"
  USER ||--o{ INCIDENT_VOTE : casts
  INCIDENT ||--o{ INCIDENT_VOTE : receives
  INCIDENT |o--o{ INCIDENT : "duplicateOf (merged into)"
  USER |o--o| FACILITY : manages
  USER ||--o{ ALERT : issues
  INCIDENT ||--o{ UPLOAD : "attachments (GridFS)"
  USER |o--o| UPLOAD : "verification document"
```

**Migrations** live in `backend/scripts/migrations` (`000`–`013`) and run with `npm run migrate` (`--dry-run`, `migrate:status`). They are idempotent, recorded in `migrations`, protected by a lock document, and each has a `verify()` step. There are no automatic down-migrations; rollback is "restore the pre-migration backup" (see `DEPLOYMENT.md`). In **production** the API refuses to start until every migration is applied, because production runs with `autoIndex=false` and the unique indexes come from migration `011`.

**Integrity rules enforced in code:** server-owned fields (severity, trust, status, assignment, revision, reporter) are never accepted from clients (strict Zod schemas); facility occupancy is bounded atomically; votes are unique per user; uploads can be linked to exactly one record.

---

## 7. API

- **Version / base path:** `/api/v1` (a legacy `/api/*` compatibility layer with the old envelope still exists and is rate limited).
- **Specification:** [`docs/api/openapi.yaml`](docs/api/openapi.yaml) (OpenAPI 3.1, 46 operations; lint config `docs/api/redocly.yaml`).
- **Endpoint groups:** `health` (live/ready), `auth` (register, login, refresh, logout, logout-all, me, sessions), `incidents` (create, list by scope, summary, detail, transitions, claim, assignment, votes, authority decisions, severity/category overrides, duplicate candidates, dismiss, merge, unmerge), `teams`, `facilities` (public list, list, mine, create, update, occupancy), `verification` (submit document, queue, detail, document, decision), `uploads` and `files`, `alerts` (active, create, dismiss), `ai/classify`, `assistant/messages`.
- **Authentication:** `Authorization: Bearer <accessToken>`; refresh/logout use the `rq_rt` cookie and require an allow-listed `Origin`. Public endpoints: health, login/register/refresh, `GET /alerts/active`, `GET /facilities/public`.
- **Success format:** `{ "data": ..., "meta": { "requestId", ... } }`.
- **Error format:** `{ "error": { "code", "message", "requestId", "details?" } }` with stable codes (e.g. `VALIDATION_FAILED`, `TOKEN_EXPIRED`, `FORBIDDEN_ACTION`, `ILLEGAL_TRANSITION`, `STALE_REVISION`, `ALREADY_ASSIGNED`, `ASSIGNMENT_LIMIT_REACHED`, `CAPACITY_EXCEEDED`, `DATABASE_UNAVAILABLE`). No stack traces are returned.
- **Pagination:** cursor based (`limit` 1–100, opaque `cursor`, `meta.nextCursor`, `meta.hasMore`). Incident lists use named scopes: `mine`, `nearby` (optional `bbox` up to 0.5°), `assigned`, `claimable`, `handover`, `all`.
- **Idempotency:** required `Idempotency-Key` (UUID v4) on `POST /incidents`, optional on `POST /alerts`.

---

## 8. Security

| Protection | Implementation |
|---|---|
| Password hashing | bcrypt cost 12 (older hashes upgraded on login); 10–72 byte passwords, common-password list, must not contain e-mail/name; equal-time comparison for unknown e-mails |
| Sessions | Server-side sessions, refresh rotation with reuse detection, per-device logout and logout-all, max 20 sessions |
| RBAC | Central `permissions.js`; organisation roles must be verified by the EOC |
| Object-level permissions | `incidentViewFor` decides visibility per incident; invisible incidents return 404; list scopes are fixed per role and a `status` filter can only narrow them |
| Property-level permissions | Presenters (allow-lists) per view; contract-tested against OpenAPI |
| Validation | Zod `.strict()` schemas for params, query, body and headers; Express "simple" query parser (no `?a[$ne]=` objects); control characters rejected |
| Rate limiting | IP limiter on all `/api` routes (300 requests / 15 min), credential limiters, per-account login back-off, per-user limits for reports, votes, uploads, AI and assistant; `TRUST_PROXY` must be configured explicitly (no spoofable `X-Forwarded-For`) |
| CORS | Explicit `CORS_ORIGINS` allow-list (required in production, `*` rejected) |
| CSRF | Access tokens are not cookies; the only cookie endpoints (refresh/logout) require an allow-listed `Origin` header and the cookie is `SameSite=Lax` (or `None; Secure` when explicitly configured for cross-site hosting) |
| Secure file access | Magic-byte type detection (PNG/JPEG/PDF), size and count limits, storage quota, files streamed only to the owner, the EOC or the assigned team, `nosniff`, sandbox CSP, no public URLs |
| Sensitive data | Logger redaction, no PII in socket events, reporter location never returned, demo credentials gated to explicit demo builds (bundle check in CI), production start refused if privileged demo accounts exist |

Remaining risks are listed in [Current project status](#14-current-project-status).

---

## 9. Project structure

```
ResQNet/
├── backend/
│   ├── src/
│   │   ├── app.js / server.js      # Express app factory / process lifecycle (graceful shutdown)
│   │   ├── config/                 # env.js (zod), cors, logger (pino), database
│   │   ├── domain/                 # incident/, identity/, facility/, assistant/ — pure rules
│   │   ├── application/            # use-case services per module
│   │   ├── adapters/               # persistence/ (models, incidentRepository), realtime/, ai/, storage/
│   │   ├── http/                   # routes/v1, routes/legacy, controllers, schemas, presenters, middleware
│   │   ├── shared/                 # errors, ids, geo
│   │   └── seed/                   # guarded demo dataset (fictional)
│   ├── scripts/                    # migrate.js, migrations/000–013, admin.js
│   ├── tests/                      # unit/, integration/, concurrency/, helpers/, fixtures/
│   ├── .env.example  Dockerfile  eslint.config.js  knip.json  vitest.config.js
├── frontend/
│   ├── src/
│   │   ├── app/                    # routes (lazy), providers, RequireRole
│   │   ├── features/               # auth, reporting, incidents, dashboard, rescue, facilities,
│   │   │                           # verification, alerts, citizen, assistant, realtime, public
│   │   ├── shared/                 # components (QueryState, ErrorBoundary, LiveRegion, ReasonDialog…), hooks
│   │   ├── lib/                    # apiClient, queryClient, socketClient, errorHandling
│   │   ├── layouts/ pages/ components/   # role layouts, public pages, UI kit
│   │   └── test/                   # Vitest + Testing Library + MSW tests
│   ├── public/sw.js                # optional offline map tile cache
│   ├── .env.example  Dockerfile  Dockerfile.prod  vite.config.js  tailwind.config.js
├── docs/api/                       # openapi.yaml, redocly.yaml
├── .github/                        # CI workflow, Dependabot
├── docker-compose.yml              # local dev stack (unauthenticated Mongo bound to 127.0.0.1)
├── docker-compose.prod.yml         # hardened self-hosting
├── DEPLOYMENT.md  .nvmrc  .gitignore
└── README.md  "documentation + a report.docx"   # QA test report
```

---

## 10. Local installation and execution

### Requirements
- **Node.js 22 LTS** (≥ 22.22.2) and npm 10. `.nvmrc` pins major 22 (`nvm use`).
- **MongoDB** reachable from the backend. Recommended: a replica set (MongoDB Atlas free tier, `docker compose up mongo`, or local `mongod --replSet rs0 --dbpath <dir>` followed once by `mongosh --eval "rs.initiate()"`). A plain standalone `mongod` also works for development; only the race-proof claim limit and merge lock need a replica set.
- The backend **refuses to start** without `MONGO_URI` or when MongoDB is unreachable, and prints what to fix.

### Backend
```bash
cd backend
cp .env.example .env        # then edit MONGO_URI (and, for anything beyond local use, the secrets)
npm install
npm run migrate             # applies migrations 000–013 (idempotent; required before production start)
npm run dev                 # nodemon src/server.js → http://localhost:5000
```
Check: `http://localhost:5000/api/v1/health/live` (process) and `/api/v1/health/ready` (database connected).

Optional demo data (development only; refuses production unless `DEMO_MODE=true`):
```bash
npm run seed:dry-run
npm run seed                # users like citizen@demo.resqnet.app; password: DEMO_SEED_PASSWORD or the default in src/seed/demoData.js
                            # (the default demo password is shorter than the 10-byte registration policy; set DEMO_SEED_PASSWORD for shared demos)
```

### Frontend
```bash
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:5000/api/v1
npm install
npm run dev                 # Vite → http://localhost:5173
```

### Configuration reference
| Variable | Default | Notes |
|---|---|---|
| `PORT` | `5000` | Backend port |
| `MONGO_URI` | — | **Required** |
| `CORS_ORIGINS` | `http://localhost:5173` in development | Comma-separated allow-list; required in production |
| `JWT_ACCESS_SECRET` | development fallback | Required, ≥ 32 bytes in production |
| `IP_HASH_SALT` | development fallback | Required, ≥ 16 chars in production |
| `TRUST_PROXY` | `false` | Number of proxy hops (e.g. `1` on Render) |
| `COOKIE_SECURE` / `CROSS_SITE_COOKIES` | `false` / `false` | Secure is forced in production; set cross-site for different frontend/backend sites |
| `AI_PROVIDER` | `rules` | `gemini` also needs `GEMINI_API_KEY` and `GEMINI_MODEL` |
| `RESCUE_SELF_CLAIM`, `MAX_ACTIVE_ASSIGNMENTS` | `true`, `3` | Dispatch policy |
| `DEMO_MODE` | `false` | Only for an explicit public demo |
| `VITE_API_URL` (frontend) | `http://localhost:5000/api/v1` | API base; the Socket.IO origin is derived from it |
| `VITE_DEMO_MODE`, `VITE_DEMO_PASSWORD` (frontend) | unset | Demo login panel only in demo builds |

### Troubleshooting
- *"MONGO_URI is not set"* / *"Could not connect to MongoDB"* — start MongoDB or fix `MONGO_URI` in `backend/.env`.
- Browser shows CORS errors — the frontend origin must be listed in `CORS_ORIGINS` (add `http://localhost:4173` to use `vite preview`).
- `429 Too many authentication attempts` while testing — the credential limiter allows 20 login/register attempts per IP per 15 minutes outside `NODE_ENV=test`; restart the API to reset the in-memory counters.
- Logged out after every reload across different domains — set `CROSS_SITE_COOKIES=true` and serve the API over HTTPS.
- `npm test` in `backend` downloads a MongoDB binary (`mongodb-memory-server`) on first run; it needs access to `fastdl.mongodb.org`.

---

## 11. Testing and quality assurance

| Suite | Command | Scope |
|---|---|---|
| Backend lint | `cd backend && npm run lint` | ESLint incl. layer rules |
| Backend unit | `npm run test:unit` | Domain rules (state machine, severity, trust maths, duplicates, permissions matrix), presenters + OpenAPI contract, classifier corpus, QA regressions |
| Backend HTTP (no DB) | `npx vitest run tests/integration/httpWithoutDatabase.test.js` | Real Express pipeline: headers, CORS, JSON errors, token handling, 503 when DB is down, injection rejection, Origin checks, routing |
| Backend DB integration + concurrency | `npm run test:int` | Real MongoDB replica set via mongodb-memory-server: auth/sessions, incidents and workflows, facilities/alerts/files/realtime, concurrency (parallel claims, votes, idempotency, merges, capacity) |
| Frontend lint / tests / build | `cd frontend && npm run lint && npm test && npm run build && npm run check:bundle` | Components, error states, real-time cache logic; bundle and demo-credential check |
| API contract | `npx @redocly/cli lint --config docs/api/redocly.yaml docs/api/openapi.yaml` | OpenAPI validity |

**Results of the final QA run (16 December 2026, Node 22.23.5, npm 10.9, Ubuntu 24.04, MongoDB 8.3 test binary and `mongo:7` in Docker):**

| Check | Result |
|---|---|
| Backend lint | Pass (0 errors, 0 warnings) |
| Backend unit tests | **86 / 86 passed** |
| Backend HTTP tests without database | **17 / 17 passed** |
| Backend DB-backed integration + concurrency tests (5 files, real replica set) | **32 / 32 passed** |
| Backend total (`npm test`) | **135 / 135 passed**, three consecutive runs |
| Frontend lint | Pass (0 errors, 0 warnings) |
| Frontend tests | **12 / 12 passed** |
| Frontend production build + bundle check | Pass (44 JS files, no demo credentials in the bundle) |
| OpenAPI lint (Redocly) | Pass, 0 warnings |
| Migrations on a disposable legacy-shaped database (first run, repeat run, integrity checks) | **17 / 17 checks passed** |
| Browser journeys against the dev servers with MongoDB (Puppeteer, Chrome 158) | **10 / 10 passed**; repeated against the Docker Compose stack: **10 / 10 passed** |
| Accessibility scan (axe-core 4, WCAG 2 A/AA, 19 pages across all roles) | **0 violations** (99 found before fixes) |
| `npm audit --omit=dev` backend / frontend | **0 / 0 vulnerabilities** |
| `npm audit` including dev tools | frontend 0; backend 2 moderate (`minimatch` inside `nodemon`, development file watcher only — no fixed version compatible with nodemon yet) |
| Docker images (backend, frontend dev, frontend prod) | Built; dev compose stack healthy; production images started read-only with capabilities dropped |

The full defect list, reproduction steps and evidence are in **`documentation + a report.docx`**.

---

## 12. Performance metrics

Measured on the QA machine (Intel Xeon 2.1 GHz, 2 vCPU, 7 GB RAM, Ubuntu 24.04, Node 22.23.5). API and MongoDB (8.3, single-node replica set, local disk) share the same two cores, so treat the numbers as **relative, single-machine figures**, not capacity guarantees.

**API with a database** — disposable database with 300 citizens, 20 rescue teams, 50 shelters and 5 000 incidents; in-process server with test rate limits; 10 concurrent keep-alive clients:

| Endpoint | Requests | p50 | p95 | p99 | Throughput |
|---|---|---|---|---|---|
| `GET /incidents?scope=nearby` (citizen, bbox) | 1 000 | 42.3 ms | 66.2 ms | 85.1 ms | 226 req/s |
| `GET /incidents?scope=all` (EOC, first page) | 1 000 | 31.9 ms | 40.2 ms | 68.6 ms | 307 req/s |
| `GET /incidents?scope=claimable` (rescue team) | 1 000 | 47.9 ms | 70.4 ms | 94.7 ms | 206 req/s |
| `GET /incidents/summary` (EOC) | 500 | 80.4 ms | 118.3 ms | 130.8 ms | 129 req/s |
| `POST /incidents` (distinct users) | 300 | 93.2 ms | 127.0 ms | 136.5 ms | 104 req/s |
| `PUT /incidents/:id/assignment` (EOC) | 200 | 63.2 ms | 76.8 ms | 86.9 ms | 158 req/s |
| `PUT /facilities/:id/occupancy` (delta +1) | 1 000 | 29.5 ms | 41.8 ms | 46.7 ms | 327 req/s |
| `GET /alerts/active` (anonymous) | 1 000 | 7.1 ms | 11.6 ms | 18.5 ms | 1 289 req/s |
| `GET /auth/me` | 1 000 | 15.7 ms | 21.0 ms | 26.1 ms | 614 req/s |
| `POST /auth/login` (4 concurrent) | 100 | 1 277 ms | 1 391 ms | 1 550 ms | 3 req/s |

All responses were 2xx. Login is CPU-bound by design: one bcrypt cost-12 comparison with `bcryptjs` (pure JavaScript) takes ~310 ms on this CPU and runs on the main thread, so concurrent logins queue behind each other (see status).

**Without a database** (earlier QA run, same machine): `GET /health/live` p50 6.0 / p95 10.9 / p99 17.6 ms at ~3 070 req/s (20 concurrent); rule classifier p50 0.006 ms; `derive()` p50 0.0004 ms. Backend RSS after the DB benchmark: ~152 MB.

**Real-time:** an EOC broadcast appeared on an already open anonymous `/alerts` page 19–111 ms after the click (four runs) (HTTP + Socket.IO + render, measured in the browser journeys).

**Frontend:** `vite build` (Vite 7) initial chunk `index-*.js` 324 kB raw / 110 kB gzip; map chunk 156 kB / 46 kB gzip, loaded only on the report page. Lighthouse 12 (mobile emulation with simulated throttling, `vite preview` + API with database): `/` performance 92, accessibility 100, best practices 96, LCP 3.0 s, CLS 0, TBT 70 ms; `/alerts` 92 / 100 / 96, LCP 2.8 s, CLS 0; `/login` 94 / 100 / 96. The best-practices deduction is the anonymous session probe (`POST /auth/refresh` → 401) logged by the browser.

Not measured: multi-instance deployment, socket fan-out to many clients, Atlas network latency.

---

## 13. Deployment

See `DEPLOYMENT.md` for step-by-step instructions. Summary:

- **Frontend:** static build (`npm run build` → `dist/`) on Vercel or any static host with an SPA fallback to `index.html`; set `VITE_API_URL`.
- **Backend:** Docker image (`backend/Dockerfile`, Node 22 Alpine, non-root, healthcheck on `/api/v1/health/ready`) or a Node web service (Render). Set `NODE_ENV=production`, `MONGO_URI`, `CORS_ORIGINS`, `JWT_ACCESS_SECRET`, `IP_HASH_SALT`, `TRUST_PROXY`, and `CROSS_SITE_COOKIES=true` if frontend and backend are on different sites.
- **MongoDB Atlas:** any replica set (the free tier is one). Run `npm run migrate` against it before starting production; the server refuses to start otherwise.
- **Health checks:** `/api/v1/health/live` (process) and `/api/v1/health/ready` (database connected, not draining). SIGTERM drains in-flight requests for up to 10 s.
- **Docker Compose:** `docker-compose.yml` (local dev, single-node replica set initialised by its healthcheck, unauthenticated MongoDB bound to localhost) and `docker-compose.prod.yml` (read-only, non-root, capabilities dropped).
- **Verified in QA:** all three images built; `docker compose up` (dev) reached healthy MongoDB/API, migrations and seed ran in the container and the 10 browser journeys passed against it; the production backend image refused to start on an un-migrated database and with demo accounts present, and started healthy (read-only, `cap_drop: ALL`, non-root) after `docker compose -f docker-compose.prod.yml run --rm backend node scripts/migrate.js`; the production frontend then served `/` and deep links with its security headers; the production frontend image needed a `/tmp` tmpfs (fixed in `docker-compose.prod.yml`). The QA sandbox needed its proxy CA injected into a throw-away copy of the Dockerfiles to download packages; the shipped Dockerfiles are unchanged. No deployment to a hosting provider was performed.

---

## 14. Current project status

**What works (verified in this QA run):** every backend and frontend test suite, including the 32 tests against a real MongoDB replica set; migrations on fresh, legacy-shaped and already-migrated databases; the main journeys of every role in a real browser (report with GPS and idempotency key, EOC confirmation and acknowledgement, organisation verification, rescue claim → in progress → resolved, workload limit message, nearby voting and withdrawal, shelter occupancy, live public broadcasts, role guard, logout); the Docker Compose dev stack; production start-up guards; zero production dependency advisories.

**What was fixed (main items; 35 defects in total, all listed with evidence in the report):**
- Votes were written to `incidentvotes` while migration `003` and the documentation used `incident_votes`, so migrated legacy votes were invisible to the app (model name fixed; migration `013` moves existing votes and recomputes crowd summaries).
- Crossed merges (A→B and B→A at the same time) could leave both incidents merged into each other — reproduced in 1–3 of 30 rounds; now impossible (transactional target lock).
- A rescue team could exceed `MAX_ACTIVE_ASSIGNMENTS` by claiming different incidents concurrently (per-team serialised transaction).
- Public `GET /api/v1/alerts/active` answered **401 to anonymous visitors** because routers mounted at `/` applied authentication to every later route.
- Concurrent votes could overwrite each other's crowd summary; retries with the same `Idempotency-Key` consumed the report quota and could be answered 429 instead of replaying the original incident.
- Absolute facility occupancy updates were rejected; `scope=nearby&status=…` could list rejected/merged incidents to citizens; claimable pagination repeated or skipped items; the classifier ignored negation ("No fire, only smoke from cooking").
- Voters never received `myVote`/`canVote`; the citizen "nearby" list was not nearby; database-not-connected errors returned 500 instead of 503; GridFS stream errors could crash the process; an upload could be linked twice; a racing verification submission consumed its upload.
- Startup without MongoDB now fails with a clear message; production refuses to start with unapplied migrations.
- Mongoose 8 → 9 and Vite 5 → 7 / Vitest 2 → 5 upgrades (advisories); React Router 6 → 7; Node version alignment across engines, CI and Docker; production frontend container failed read-only; OpenAPI drift; fictional demo data; dark operations screens had near-white text on white cards and unlabeled selects (99 axe violations → 0).

**Remaining limitations:**
- Not a certified emergency system; no real-world operational testing. Gemini enrichment was only tested with mocks (no API key).
- Login uses `bcryptjs` cost 12 on the main thread (~310 ms CPU per attempt on the QA machine); a burst of logins delays other requests. Native `bcrypt` or a worker pool would remove this.
- The IP rate limit (300 requests / 15 min per IP on all `/api` routes) can be tight for many users behind one NAT; it is a configuration constant in `rateLimiters.js`.
- Each anonymous page load makes one `POST /auth/refresh` that returns 401 when there is no session, and after logout the page being left refetches its lists once (401) before redirecting to login (logged by browsers; harmless).
- Migration `010` clamps legacy facilities with `capacityUsed > capacityTotal` to full capacity and does not keep the original value.
- EOC assignment is not capped by `MAX_ACTIVE_ASSIGNMENTS` (deliberate dispatch decision); reassigning an `in_progress` incident keeps `in_progress` (state machine T4 as designed).
- Dev-only advisory: `minimatch` inside `nodemon`. Google Fonts are still loaded from a CDN. `@testing-library/user-event` is installed but unused.
- No deployment to a hosting provider was performed; one API instance only (in-memory rate limits, no Socket.IO adapter).

**Readiness:** ready for local development, portfolio deployment (Vercel/Render/Atlas or Docker Compose) and interview demonstration; **not suitable for real emergency use**.

---

## 15. Engineering highlights

- A data-driven **state machine** shared by the API and the UI (`allowedActions`), so lifecycle rules live in one tested place.
- **Concurrency by design:** conditional updates with revisions, unique indexes for idempotency and votes, and a transaction pattern ("lock row" on the team or target document) where an invariant spans documents — each backed by a parallel-request test.
- **Evidence-based trust** with Wilson lower bounds and evidence thresholds that a reporter cannot game alone.
- **Privacy by construction:** presenters and socket rooms derived from one permission module; thin real-time events.
- **Honest failure handling:** 503 (not 401) when the database is down, explicit alert error states, AI that is optional, bounded and advisory.
- **Contract discipline:** OpenAPI 3.1 linted in CI and checked against real presenter output in tests.

---

## 16. Future improvements

1. Turn the Puppeteer journeys used in QA into a committed Playwright suite run in CI against a seeded MongoDB service container.
2. Move password hashing off the main thread (native `bcrypt` or a worker pool) and make the IP rate limit configurable per environment.
3. Skip the anonymous refresh probe when no session marker exists, to avoid the 401 on every public page load.
4. Self-host fonts; replace `nodemon` with `node --watch` to drop the dev-only advisory.
5. Load testing (k6/autocannon) against a staging Atlas cluster; Redis Socket.IO adapter and shared rate-limit store if more than one API instance is ever needed.
6. Optional MFA for EOC accounts and e-mail verification for registration.
