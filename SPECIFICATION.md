# Integrity Console — System Specification

**Version:** 3.2.0
**Updated:** 2026-12-21
**Status:** Authoritative for this repository's internals. Cross-product
boundaries are owned by `integrity-core/docs/ecosystem/` (see
[docs/ecosystem/README.md](docs/ecosystem/README.md)).
**Repository:** `XibalbaTechSol/integrity-console`

---

## 1. Executive Summary

Integrity Console is the operator interface, auditor cockpit, and
administrative control surface for the Integrity Protocol and the Xibalba
product ecosystem. It surfaces agent execution, Autonomous Integrity Scores
(AIS), telemetry trails, policy adherence, and staking status from the
ecosystem services that own that data; the console itself is a presentation
and account layer, not a scoring engine, memory authority, or enforcement
point.

Two deployable tiers live in this repository, plus a standalone demo engine:

1. **Frontend (`console/`):** React 18, Vite 8, TypeScript, Tailwind CSS 4,
   React Router 7. The glass-cockpit dashboard for agent fleet observability,
   telemetry inspection, and human-in-the-loop controls.
2. **Backend (`backend/`):** Python 3.12, FastAPI, asyncpg, PostgreSQL
   (Supabase-hosted in the pilot). The user API — accounts, sessions,
   developer API keys, agent-ownership pointers, policy packs, a custodial
   app-wallet ledger, and demo-run history — plus, in hosted deployments,
   Oracle/Shield/Cortex-compatible read bridges over the shared Supabase
   state layer. It never calls a smart contract or chain RPC directly.
3. **Demo engine (`console/demo/`):** Python 3.12 (`uv`). Registers synthetic
   persona agents off-chain at the Oracle and emits real telemetry, OTel
   traces, and BCC intercepts for them via `integrity-sdk` (from
   `integrity-core`).

---

## 2. System Architecture

```mermaid
flowchart TD
    subgraph Browser["Operator Browser"]
        ConsoleUI["Console UI (console/)<br/>React 18 · Vite · Tailwind CSS 4"]
        Wallet["Connected browser wallet<br/>(ethers v6, Base Sepolia 84532)"]
    end

    subgraph BackendService["User API (backend/)"]
        FastAPI["FastAPI app (backend/app)<br/>port 8090"]
        Bridges["Hosted read bridges<br/>/v1/* · /api/shield/* · /cortex-api/api/*"]
        DB[("PostgreSQL<br/>(Supabase in pilot)")]
    end

    subgraph UpstreamEcosystem["Upstream Xibalba Infrastructure"]
        Oracle["Integrity Oracle<br/>(integrity-core, :8080)"]
        BCC["BCC Middleware<br/>(integrity-core, :8000)"]
        Shield["Xibalba Shield backend<br/>(:8435)"]
        Cortex["Super-Cortex<br/>(:4174)"]
    end

    ConsoleUI -->|"accounts, ownership, policy packs"| FastAPI
    ConsoleUI -->|"local: direct REST; hosted: via bridges"| Oracle
    ConsoleUI -->|"intent intercepts / health"| BCC
    ConsoleUI -->|"local: Vite /api/shield proxy; hosted: bridge"| Shield
    ConsoleUI -->|"local: Vite /cortex-api proxy; hosted: bridge"| Cortex
    ConsoleUI --- Wallet
    FastAPI --> DB
    Bridges --> DB
    FastAPI -->|"HTTP only (oracle_client.py)"| Oracle
```

Wiring is decided in `console/src/config.ts`: with a localhost user API the
browser calls each service on its own port (Shield and Cortex through the
same-origin Vite proxies in `console/vite.config.ts`, which attach their
bearer tokens server-side); with a hosted (non-localhost) `VITE_USERAPI_URL`,
the Oracle, BCC, Shield, and Cortex base URLs collapse onto the user API
origin and are served by `backend/app/oracle_routes.py`.

---

## 3. Directory Layout

```
integrity-console/
├── console/             # Operator UI frontend (React 18 / Vite 8 / TypeScript)
│   ├── src/             # Pages, components, services, chain clients, routing (App.tsx)
│   ├── public/          # Static assets
│   ├── demo/            # Demo persona engine (Python/uv)
│   ├── e2e/             # Playwright end-to-end suite (boots Vite on :5189)
│   ├── scripts/         # dev-stack.sh, wiki/bytecode sync scripts
│   ├── package.json     # Node dependencies (npm ci --legacy-peer-deps)
│   ├── vite.config.ts   # Vite config + Shield/Cortex dev proxies
│   └── README.md        # Frontend documentation
├── backend/             # User API backend (Python 3.12 / FastAPI)
│   ├── app/             # main.py (accounts), oracle_routes.py (read bridges), auth, DB
│   ├── migrations/      # Hand-written SQL migrations, applied on startup (no Alembic)
│   ├── tests/           # Pytest suite (needs Postgres on :5435 or TEST_DATABASE_URL)
│   ├── pyproject.toml   # Python dependencies managed via uv
│   └── Dockerfile       # Container definition (uvicorn on $PORT, default 8090)
├── deploy/systemd/      # Local unit: Vite preview of built console on 127.0.0.1:4173
├── docs/
│   ├── archive/         # Dated, superseded historical plans (2026-11)
│   ├── ecosystem/       # Pointer to integrity-core ecosystem authority
│   └── infra/           # Dated infrastructure records
├── docker-compose.yml   # dashboard (:5173) + userapi (:8090) + userapi Postgres (:5435)
├── README.md
├── SPECIFICATION.md     # This document
└── IMPLEMENTATION_PLAN.md
```

---

## 4. Frontend (`console/`)

- **Routes** (`console/src/App.tsx`): public `/` (landing), `/auth`, `/docs`,
  `/privacy`, `/terms`; five canonical operator surfaces under
  `MainAppLayout` — `/dashboard` (ProtocolDashboardPage), `/identity`
  (AgentIdentityHubPage), `/cortex` (CortexMemoryPage), `/shield`
  (ShieldDefensePage), `/intelligence` (AisPage) — plus `/settings` and a
  lazy-loaded `/wiki`. Legacy paths (`/agents`, `/ais`, `/memory`,
  `/security`, …) redirect onto the canonical surfaces.
- **Data fetching:** plain `fetch` service modules in `console/src/services/`
  (`oracle.ts`, `bccMiddleware.ts`, `userapi.ts`, `graphMemory.ts`,
  `shieldBackend.ts`, `agent0.ts`, …); no query-cache library. Liveness is
  polling (`health.ts`, telemetry components on 3–5s intervals); there is no
  WebSocket or SSE consumer in the current code (`oracle.ts` only exposes a
  `streamUrl` helper with no caller).
- **Chain access:** ethers v6 in-browser (`console/src/chain/`,
  `console/src/integrity/wallet/`), Base Sepolia (chain ID 84532) by default,
  deployment manifest in `console/src/deployments.baseSepolia.json`.
  ERC-8004 identity/passport views live in the identity hub and
  `console/src/components/agent0/`.
- **State:** React context (`DashboardContext`, `FleetContext`,
  `SettingsContext`); the authenticated agent scope comes from the user API's
  `/me/agents` ownership projection, with the unscoped Oracle directory behind
  `VITE_ALLOW_UNSCOPED_AGENT_DIRECTORY=true` (operator/dev only). The fleet
  view is the account-scoped Shield projection (`/api/shield/agents`), fetched
  once by `FleetContext` and shared by the identity hub, dashboard strip,
  device roster and evidence table -- no page keeps its own agent constants.
  See `console/docs/FLEET-PROJECTION.md`.
- **Tests:** Vitest unit tests (`npm test`), Playwright e2e
  (`npm run test-e2e`, validation config via `npm run test:e2e:validation`).

## 5. Backend (`backend/`)

FastAPI app `integrity-userapi` (`backend/app/main.py`), served by uvicorn on
port 8090 locally / `$PORT` in the container. Raw asyncpg with hand-written
SQL — no ORM; `backend/app/db.py` applies `backend/migrations/*.sql` in
filename order on startup, tracked in `schema_migrations`.

### 5.1 Account and ownership API (`backend/app/main.py`)

| Area | Routes |
| :--- | :--- |
| Health | `GET /health` |
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `GET /auth/oauth/providers`, `GET /auth/oauth/{provider}/authorize` (Google/GitHub via Supabase Auth), `POST /auth/supabase`, `POST /auth/logout` |
| Profile & app wallet | `GET /me`, `GET /me/wallet`, `POST /me/wallet/transfer` (custodial ledger in Postgres, not an on-chain treasury) |
| Developer API keys | `POST /api-keys`, `GET /api-keys`, `DELETE /api-keys/{key_id}` |
| Agent ownership | `GET /me/agents`, `POST /me/agents` (DID pointers; live agent data fanned out from the Oracle over HTTP) |
| Policy packs | `GET/POST /me/policy-packs`, `POST /me/policy-packs/{pack_id}/revisions`, `POST /me/policy-packs/{pack_id}/activate` |
| Demo runs | `POST /demo/run` (authenticated; records a `pending` run only — the backend does not execute the demo or shell out; an external executor reports via PATCH), `GET /demo/runs`, `PATCH /demo/runs/{run_id}` |

### 5.2 Hosted read bridges (`backend/app/oracle_routes.py`)

So the hosted console works without localhost daemons, the same process also
serves read surfaces shaped like the upstream services, backed by the shared
Supabase Postgres (Oracle tables in `public`, Shield/Cortex SQLite snapshots
in their `system_state` tables) with live-Oracle proxying where implemented
(`backend/app/oracle_client.py`):

- `GET /healthz`, `GET /v1/agents`, `GET /v1/agent/{agent_id}` and sub-reads
  (`ais`, `ais/history`, `telemetry`, `otel/*`, `usage`, `events`, `traces`,
  `compliance`, `wallet`, `baas`, `vc`, `erc8004`, `handle`, `verify`,
  `provenance`, `reconciliation`), `GET /v1/leaderboard`, `GET /v1/audit-log`,
  `POST /v1/audit/ingest`, `GET /v1/benchmarks`,
  `GET /v1/shield/unregistered-agents`, `GET /v1/xns/available/{handle}`,
  `GET /v1/xns/handle/{handle}`, `GET|PUT /v1/admin/clinical-allowlist`.
- `GET /api/shield/health`, `dashboard-summary`, `devices`,
  `agents` (live Shield proxy, tenant-pinned), `enforcement-outcomes`,
  `detection-quality`.
- `GET /cortex-api/api/status`, `stats`, `agents`,
  `agent/{agent_id}/summary`, `sessions`, `integrity-links`.

Authorization: these bridge routes are default-deny authenticated — every
route (including `/healthz` and `/api/shield/health`) requires a user-API
identity (JWT Bearer/session cookie or developer API key). The admin
surfaces (`GET|PUT /v1/admin/clinical-allowlist`, `POST /v1/audit/ingest`)
additionally require that identity to be on the deployment-configured admin
allowlist (`ADMIN_USER_EMAILS` / `ADMIN_USER_IDS`); there is still no
role-based access control, so this allowlist is the admin boundary and it
fails closed (nobody is admin) when unconfigured. Shield/Cortex tenant scope
comes from deployment config (`SHIELD_TENANT_ID` / `CORTEX_TENANT_ID`), never
a hardcoded tenant and never caller selection; unset Shield tenant config
fails closed with 503. `GET /v1/benchmarks` returns an empty list until a
real benchmark pipeline exists — it no longer serves fabricated rows.
Remaining gap, stated plainly: any authenticated user can read the
(non-admin) bridge surfaces for the configured tenant; per-user/per-tenant
read scoping beyond that does not exist yet.

### 5.3 Auth and tenancy model

- Email/password accounts (argon2 hashing) issuing HS256 JWTs (24h), carried
  as an `Authorization: Bearer` token and/or an HttpOnly `userapi_session`
  cookie (`SameSite=Strict` by default); logout revokes by `jti`
  (`revoked_tokens`). Login attempts are rate-limited in-process.
- Google sign-in verified directly (`POST /auth/google`), and Google/GitHub
  via the Supabase Auth broker (`/auth/oauth/*`, `/auth/supabase` with JWKS
  verification in `backend/app/supabase_auth.py`). There is no Auth0.
- Developer API keys (`uak_…`, sha256-hashed at rest, AIS trust ceiling)
  authenticate most routes via `X-API-Key`; minting/revoking keys is
  JWT-only. CORS is an explicit origin allowlist with credentials.
- Tenancy is per-user ownership (agents, policy packs, wallet, demo runs are
  scoped to the owning user; mismatches return 404). There are no
  organizations, tenant-management APIs, or roles (Admin/Auditor/Operator/
  Viewer) in the current code — those remain planned, see
  [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

### 5.4 Storage

Postgres tables from `backend/migrations/0001`–`0005`: `users`, `api_keys`,
`user_agents`, `demo_runs`, `revoked_tokens`, `user_wallets`,
`policy_packs`, `policy_revisions` (plus `schema_migrations`). Locally this
is the compose Postgres on `:5435`, a separate trust domain from the Oracle's
database; in the pilot it is Supabase Postgres (see the dated record in
`docs/infra/`). The hosted bridges additionally read ecosystem tables and
SQLite snapshots that other services publish into the same Supabase project;
this repo does not own those schemas.

## 6. Demo engine (`console/demo/`)

Python package `integrity-demo` with entry points `integrity-demo`,
`integrity-heartbeat`, and `integrity-seed-audit`. Personas register gasless
and off-chain at the Oracle, then emit telemetry events, per-agent OTel spans
(OTLP `:4317`), and signed BCC intercepts; `userapi_bridge.py` reports run
status back to `PATCH /demo/runs/{run_id}`. It depends on `integrity-sdk`
from `integrity-core` (git source in `console/demo/pyproject.toml`).

## 7. Deployment

- **Local:** `docker-compose.yml` (dashboard dev server `:5173`, userapi
  `:8090`, its Postgres `:5435`), or `deploy/systemd/integrity-console.service`
  serving the built bundle via `vite preview` on `127.0.0.1:4173`. The
  console `Dockerfile` runs the Vite dev server; it is not a production
  static-bundle image.
- **Hosted pilot:** Render static site + Docker web service backed by
  Supabase Postgres (URLs in `console/README.md`). There is no reverse-proxy
  or serverless manifest in this repository.
- **CI:** `.github/workflows/ci.yml` — backend pytest (with a Postgres
  service), console build/lint/unit tests, demo pytest. Playwright is not
  run in CI.

## 8. Functional requirements

1. **Agent fleet observability:** display Oracle-computed AIS (with grounding,
   compliance, sacrifice, entropy components), telemetry, and the agent
   identity the projection reports -- subject (`did:integrity:agent:...`) or
   legacy key DID, DID class, ERC-8004 binding when present, XNS handle --
   scoped to the signed-in account's tenant fleet from Shield
   (`/api/shield/agents`). Every row states its evidence source; demo personas
   are marked synthetic and kept out of the operator's fleet; unknown state is
   shown as unknown, never inferred from registration.
2. **Evidence inspection:** surface BCC commitments/audit entries, provenance,
   reconciliation, and Cortex memory evidence with explicit source and
   unavailable states; never fabricate a verified state when a source is
   unreachable.
3. **Decoupled deployment:** frontend builds to a static bundle; backend runs
   as a container against Postgres. Hosted mode must not require localhost
   daemons (the read bridges in §5.2).
4. **Security & authentication:** authenticated sessions per §5.3; no service
   credential compiled into the browser bundle (Vite proxies locally, bridges
   hosted). Role-based access control is planned, not implemented.
