# ResQNet Production & Operations Deployment Guide

> **Operational Notice:** ResQNet is a software engineering portfolio and simulation system. It must not be deployed or presented as a certified public emergency dispatch service.

This guide documents all production configuration requirements, hosting topologies (Render + Vercel + MongoDB Atlas and self-hosted Docker Compose), database migration procedures, security guardrails, and operational runbooks derived directly from the codebase.

---

## 1. Reference Production Topology

```text
Browser (HTTPS / WSS)
  ├──▶ Static SPA Host (Vercel or Nginx container)
  │      └─ Built Vite assets (`dist/`), code-split routes, Service Worker (`sw.js`)
  └──▶ Backend API Container (Render Web Service or Docker `node:22-alpine`)
         ├─ Non-root `resqnet` user, `/api/v1/health/ready` & `/api/v1/health/live`
         ├─ Connects via TLS + SCRAM-SHA to MongoDB Atlas Replica Set (`rs0`)
         └─ Optional outbound HTTPS call to Google Gemini classification API (disabled by default)
```

---

## 2. Environment Configuration

All backend variables are validated synchronously on boot via Zod in `backend/src/config/env.js`. Invalid or missing required production variables terminate startup immediately with descriptive configuration diagnostics.

### Backend Environment (`backend/.env` or Host Secret Store)

#### Required in `NODE_ENV=production`

| Variable | Type / Constraint | Example / Notes |
|---|---|---|
| `NODE_ENV` | `'production'` | Enables strict secret/CORS checks, enforces `COOKIE_SECURE=true`, redacts error stacks |
| `MONGO_URI` | Non-empty URI | MongoDB Atlas SRV/replica-set connection string with least-privilege DB user |
| `CORS_ORIGINS` | Comma-separated origins | Explicit allowlist (e.g. `https://resqnet.vercel.app`). Wildcard `*` is rejected at boot |
| `JWT_ACCESS_SECRET` | String, `>= 32` UTF-8 bytes | Cryptographically random signing key for short-lived access JWTs |
| `IP_HASH_SALT` | String, `>= 16` chars | Cryptographically random salt for privacy-preserving rate-limit key hashing |

#### Networking, Proxy & Cookie Settings

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `5000` | HTTP + Socket.IO listen port (`1–65535`); Render sets `PORT` automatically |
| `TRUST_PROXY` | `'false'` | Set to `'1'` behind Render/Nginx single reverse proxy (or exact hop count / CIDR) so `req.ip` and rate limiters cannot be spoofed via `X-Forwarded-For` |
| `COOKIE_SECURE` | `false` (forced `true` in `production`) | Requires HTTPS for `HttpOnly` refresh cookies |
| `CROSS_SITE_COOKIES` | `false` | Set `true` (`SameSite=None; Secure`) when frontend (e.g., `vercel.app`) and backend (`onrender.com`) run on distinct domains |
| `JWT_ACCESS_EXPIRES` | `'15m'` | Short access token lifetime |

#### Feature Flags, Safety Controls & Logging

| Variable | Default | Bounds / Notes |
|---|---|---|
| `DEMO_MODE` | `false` | Must remain `false` in real/production environments. When `false`, the backend refuses to start if active seeded demo accounts exist in the database |
| `RESCUE_SELF_CLAIM` | `true` | Enables or disables rescue team self-claim (`POST /api/v1/incidents/:id/claim`) without code redeployment |
| `MAX_ACTIVE_ASSIGNMENTS` | `3` | `1–20`; maximum concurrent active incidents assignable to one rescue team |
| `DUPLICATE_WINDOW_HOURS` | `6` | `1–72`; lookback window for advisory duplicate incident detection |
| `REALTIME_PUBLIC_ALERTS` | `true` | Controls public real-time broadcast emission on `alert:changed` |
| `STORAGE_MAX_BYTES` | `314572800` (300 MiB) | Total GridFS storage cap across `uploads.files` |
| `LOG_LEVEL` | `'info'` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `EXPOSE_ERROR_DEBUG` | `false` | Must remain `false` outside local debugging |

#### Classification Provider Configuration (Optional External Enrichment)

| Variable | Default | Notes |
|---|---|---|
| `AI_PROVIDER` | `'rules'` | `'rules'` runs the deterministic local classifier with zero external network calls. Setting `'gemini'` requires both `GEMINI_API_KEY` and `GEMINI_MODEL` at boot |
| `GEMINI_API_KEY` | `''` | Sent only via the `x-goog-api-key` HTTP header (never appended to URLs) |
| `GEMINI_MODEL` | `''` | Target Gemini model identifier (boot fails fast if unset when `AI_PROVIDER=gemini`) |
| `AI_TIMEOUT_MS` | `4000` | `500–30000`; per-request timeout guard (`AbortSignal.timeout`) |
| `AI_MAX_CONCURRENCY` | `2` | `1–20`; bulkhead semaphore for external calls |
| `AI_DAILY_LIMIT` | `500` | `0–100000`; daily quota ceiling before automatic fallback to local rules |

### Frontend Build-Time Environment (`frontend/.env` / Vercel Env)

| Variable | Production Requirement | Notes |
|---|---|---|
| `VITE_API_URL` | Required (`https://<api-host>/api/v1`) | Base REST v1 URL; origin is also derived for Socket.IO connections |
| `VITE_DEMO_MODE` | Unset or `false` | Never set `true` in production; embeds quick-fill demo UI controls only when explicitly `'true'` |
| `VITE_DEMO_PASSWORD` | Unset | Only paired with `VITE_DEMO_MODE=true` for intentional evaluation demos |

Verify production bundles before release:
```bash
cd frontend
npm run build
npm run check:bundle
```
`check:bundle` exits non-zero if demo credentials appear inside compiled `dist/assets/*.js` files.

---

## 3. Cloud Deployment Workflow (Render + Vercel + MongoDB Atlas)

### Step 1: Provision MongoDB Atlas (Replica Set Required)
Conditional concurrency checks and Mongoose indexes assume replica-set semantics:
1. Create an Atlas cluster (M0 or higher — Atlas runs a replica set by default).
2. Create a database user scoped strictly to `readWrite` on the `resqnet` database (never an Atlas organization admin key).
3. Restrict Network Access to Render egress IPs (or least-permissive VPC/IP allowlist).
4. Record the `mongodb+srv://...` connection URI as `MONGO_URI`.

### Step 2: Run Database Migrations Before Code Cutover
From an authorized workstation or CI/CD release step pointing at the target `MONGO_URI`:
```bash
cd backend
npm ci
npm run migrate -- --dry-run   # Review pending migrations
npm run migrate                # Execute pending migrations with distributed lock
npm run migrate:status         # Verify all migrations show as applied
```

### Step 3: Deploy Backend (`backend/Dockerfile` on Render)
- **Root Directory:** `backend`
- **Runtime:** Docker (`backend/Dockerfile`) — multi-stage `node:22-alpine` running as non-root user `resqnet`, exposing port `5000`.
- **Health Check Path:** `/api/v1/health/ready`
- **Environment Variables:** Configure all required variables from Section 2, including:
  - `NODE_ENV=production`
  - `TRUST_PROXY=1`
  - `CROSS_SITE_COOKIES=true` (when hosted on a separate domain from Vercel)
  - `CORS_ORIGINS=https://<your-frontend-domain>`
- **Initial EOC Account Provisioning:**
  Promote an existing registered user via the administrative CLI rather than running demo seeds:
  ```bash
  cd backend
  npm run admin -- set-role operator@example.org eoc
  ```

### Step 4: Deploy Frontend (`frontend/` on Vercel)
- **Root Directory:** `frontend`
- **Install Command:** `npm ci`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Environment Variables:** `VITE_API_URL=https://<your-render-service>.onrender.com/api/v1`
- **SPA Routing:** Ensure rewrites fall back non-file routes to `/index.html` cleanly.
- After deployment, add the live Vercel origin (no trailing slash) to `CORS_ORIGINS` on Render and redeploy/restart the backend if needed.

---

## 4. Docker Self-Hosting

### Local Development Compose (`docker-compose.yml`)
Starts a single-node `mongo:7` replica set (`--replSet rs0`, bound strictly to `127.0.0.1:27017`), the Node backend (port `5000`), and the Vite frontend server (port `5173`):
```bash
cp backend/.env.example backend/.env
docker compose up --build
```
The `mongo` service's healthcheck initiates the single-node replica set (`rs0`) automatically on first start, and the backend container is given `MONGO_URI=mongodb://mongo:27017/resqnet?replicaSet=rs0`. MongoDB in this development compose file runs without authentication (a replica set with authentication needs a shared keyFile) and is bound to `127.0.0.1` only; never reuse it for production. The Docker setup could not be built or started in the QA environment (no access to Docker Hub), so treat it as unverified.

### Hardened Production Compose (`docker-compose.prod.yml`)
Builds both production containers (`backend/Dockerfile` and `frontend/Dockerfile.prod` running `nginxinc/nginx-unprivileged:alpine` on port `8080` with `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` headers):
- Containers run as non-root users
- Read-only root filesystems (`read_only: true`) with narrow `tmpfs` mounts (`/tmp`, `/var/cache/nginx`, `/var/run`)
- All Linux kernel capabilities dropped (`cap_drop: [ALL]`)

```bash
VITE_API_URL=https://api.example.org/api/v1 docker compose -f docker-compose.prod.yml up --build -d
```
Ensure `MONGO_URI` inside `backend/.env` points to your external TLS/replica-set database before starting `docker-compose.prod.yml`, and run `docker compose -f docker-compose.prod.yml run --rm backend node scripts/migrate.js` first: in production the API refuses to start until every migration has been applied.

---

## 5. Database Migrations, Contract Cleanup & Rollback Strategy

Migrations live in `backend/scripts/migrations/` (`000`–`013`) and are executed idempotently by `backend/scripts/migrate.js`:
- **Concurrency Locking:** `migrate.js` acquires an exclusive `_id: "lock"` document in the `migrations` collection (30-minute stale lock recovery) so concurrent container boots do not run duplicate migrations.
- **Expand/Index Migrations (`000`–`011`):** Non-destructive backfills (`revision`, timeline normalisation, `IncidentVote` extraction, derived severity/trust fields, GridFS document migration, and index synchronization via `011-indexes-sync.js`). Safe to re-run against running traffic during zero-downtime rollouts.
- **Vote collection name (`013-incident-votes-collection-name.js`):** builds before this release stored live votes in the pluralised `incidentvotes` collection. `013` moves them into `incident_votes` (newest vote per incident and voter wins), recomputes `crowdSummary` for affected incidents and drops `incidentvotes`. Trust scores refresh on the next vote or decision for each incident. Back up first, like any data migration; an older application build deployed after `013` would read and write `incidentvotes` again, so roll back with the backup, not the code alone.
- **Destructive Contract Cleanup (`012-contract-remove-deprecated-fields.js`):** Permanently unsets deprecated top-level legacy fields (`crowdVotes`, `imageUrl`, `refreshTokenHash`, `verificationDocument`, `location`, `safetyStatus`).
  - **Rule:** Take a full `mongodump` or Atlas snapshot immediately beforehand and execute `012` only after confirming zero remaining legacy `/api/*` client traffic.

### Rollback Procedure
1. **Application Rollback:** Redeploy the previous container/Git commit via Render/Vercel. Wait for `/api/v1/health/ready` to report `200 OK`.
2. **Feature-Flag Degradation:** Toggle operational kill switches (`RESCUE_SELF_CLAIM=false`, `REALTIME_PUBLIC_ALERTS=false`, or `AI_PROVIDER=rules`) via environment variables if an isolated feature misbehaves.
3. **Database Recovery:** Because migrations `000`–`011` are backwards-compatible expand steps, minor application rollbacks generally require no schema downgrade. If recovery after destructive data/index edits is needed, restore from the pre-migration Atlas snapshot or `mongodump` archive.

---

## 6. Health Probes, Graceful Shutdown & Operations Runbook

### Probes
- **Liveness (`GET /api/v1/health/live`):** Returns HTTP `200` while the Node event loop is responsive without touching MongoDB.
- **Readiness (`GET /api/v1/health/ready`):** Returns HTTP `200` only when initialization succeeded, Mongoose `readyState === 1`, and the server is not draining; otherwise returns HTTP `503 SERVICE_NOT_READY`.

### Graceful Shutdown (`backend/src/server.js`)
On `SIGTERM` or `SIGINT`:
1. Marks server state as draining so `/api/v1/health/ready` immediately returns `503`.
2. Closes incoming HTTP and Socket.IO connections while draining in-flight requests cleanly (up to a 10-second hard shutdown timeout).
3. Closes the MongoDB connection pool before exiting cleanly (`0`).
Unhandled promise rejections trigger graceful shutdown and non-zero exit so container orchestrators restart the worker cleanly.

### CI/CD Verification (`.github/workflows/ci.yml`)
Every push and pull request executes three parallel CI jobs:
- **`backend`:** ESLint architectural boundary check, `node --check` syntax scan, unit/contract tests (`npm run test:unit`), full integration + concurrency suite against `mongodb-memory-server` (`npm run test:int`), and production `npm audit`.
- **`frontend`:** ESLint, Vitest + MSW tests, Vite production build, bundle secret scan (`check-bundle.mjs`), `knip --production`, and production `npm audit`.
- **`contract`:** Redocly validation of `docs/api/openapi.yaml`.

### Operational Troubleshooting
- **Browser cookies missing on `/auth/refresh`:** Confirm `CROSS_SITE_COOKIES=true`, HTTPS on both origins, and an exact origin entry (including `https://`, without trailing `/`) in `CORS_ORIGINS`.
- **Startup refuses boot due to demo guard:** Confirm `DEMO_MODE=false` is NOT paired with seeded privileged demo accounts (`eoc@demo.resqnet.app`) in your database, or clean demo accounts before production launch.
- **429 rate-limit false positives behind proxy:** Set `TRUST_PROXY=1` (matching Render's proxy hop count) so client IP hashes reflect real client addresses rather than the load balancer IP.
- **Integration suite exits with `3221225781` on Windows:** Install the 64-bit Microsoft Visual C++ 2015–2022 Redistributable (`vcruntime140_1.dll`) required by `mongodb-memory-server`.
