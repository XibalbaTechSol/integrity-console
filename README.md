# Integrity Console

> The glass cockpit, verifiable operator interface, and administrative control surface for the Integrity Protocol and Xibalba Solutions AI agent fleet.

[![CI](https://github.com/XibalbaTechSol/integrity-console/actions/workflows/ci.yml/badge.svg)](https://github.com/XibalbaTechSol/integrity-console/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Developers: start with [Quick Start](#quick-start) below (or `make setup && make check` for the standardized workflow), then [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

---

## Architecture Overview

Integrity Console is a decoupled web platform with two deployable tiers in this
repository, plus a standalone demo engine. The console is a **client** of the
wider Integrity ecosystem (`integrity-core` Oracle/BCC, `xibalba-shield`,
`super-cortex`); it does not compute AIS, mint DIDs, or enforce policy itself.

```
integrity-console/
├── console/             # Operator UI frontend (React 18 / Vite / TypeScript / Tailwind CSS 4)
│   └── demo/            # Demo persona engine (Python 3.12 / uv)
├── backend/             # User API + hosted read bridges (Python 3.12 / FastAPI)
├── deploy/systemd/      # Local systemd unit (Vite preview of the built console)
├── docs/                # Ecosystem authority pointer, infra records, dated archive
├── docker-compose.yml   # Local stack: dashboard + userapi + its own Postgres
├── SPECIFICATION.md     # System specification (this repo's architecture)
└── IMPLEMENTATION_PLAN.md # Execution roadmap
```

### Components

| Directory | Stack | Purpose |
| :--- | :--- | :--- |
| **`console/`** | React 18, Vite 8, TypeScript, Tailwind CSS 4, React Router 7 | Operator UI: five canonical surfaces (`/dashboard`, `/identity`, `/cortex`, `/shield`, `/intelligence`) plus landing, auth, docs, wiki, and settings. Talks to the Oracle, BCC middleware, Shield, Super-Cortex, and the user API over HTTP; reads/writes chain state in-browser via ethers v6 and a connected wallet. |
| **`backend/`** | Python 3.12, FastAPI, asyncpg, PostgreSQL (Supabase-hosted in the pilot) | The user API (historical package name `integrity-userapi`): accounts, sessions, developer API keys, agent-ownership pointers, policy packs, custodial app-wallet ledger, and demo-run history. In hosted deployments it also serves Oracle-compatible (`/v1/*`), Shield (`/api/shield/*`), and Cortex (`/cortex-api/api/*`) read surfaces from the shared Supabase state layer, so the hosted console needs no localhost daemons. It never calls a chain RPC directly. |
| **`console/demo/`** | Python 3.12 (`uv`), `integrity-sdk` from `integrity-core` | Demo persona engine: registers synthetic agents off-chain at the Oracle and emits real telemetry, OTel traces, and BCC intercepts for them. |

### Local vs. hosted wiring

- **Local:** the browser calls each service on its own port — Oracle `:8080`,
  BCC `:8000`, user API `:8090` — and Shield (`:8435`) / Super-Cortex (`:4174`)
  through same-origin Vite proxies (`/api/shield`, `/cortex-api`) that attach
  their bearer tokens server-side so no credential is compiled into the bundle
  (see `console/vite.config.ts` and `console/src/config.ts`).
- **Hosted:** when `VITE_USERAPI_URL` points at a non-localhost origin, the
  Oracle, BCC, Shield, and Cortex base URLs collapse onto the user API origin,
  which serves the read bridges described above (`backend/app/oracle_routes.py`).

---

## Quick Start

### 1. Prerequisites
- **Node.js:** v22+
- **Python:** v3.12+ with `uv` installed
- **Docker & Compose:** (optional, for the containerized local stack)
- The `integrity-core` stack running locally for live Oracle/BCC data
  (the console renders explicit unavailable states without it)

### 2. Running the Frontend (`console/`)

```bash
cd console
npm ci --legacy-peer-deps
npm run dev
```

Visit `http://localhost:5173` to interact with the Console UI.

### 3. Running the Backend (`backend/`)

The backend needs a PostgreSQL database (`DATABASE_URL`); migrations in
`backend/migrations/` are applied automatically on startup.

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8090
```

Backend OpenAPI documentation will be accessible at `http://localhost:8090/docs`.

### 4. Running the Full Local Stack with Docker

```bash
docker compose up --build
```

This starts the dashboard (`:5173`), the user API (`:8090`), and the user
API's own Postgres (`:5435`). Start the `integrity-core` stack separately for
the Oracle (`:8080`) and BCC (`:8000`); see the header of `docker-compose.yml`.

---

## Testing & Quality Assurance

- **Backend Pytest** (needs the compose Postgres on `:5435`, or `TEST_DATABASE_URL`):
  ```bash
  cd backend && uv run pytest
  ```
- **Frontend Build, Linter & Unit Tests:**
  ```bash
  cd console && npm run build && npm run lint && npm test
  ```
- **Demo Engine Tests:**
  ```bash
  cd console/demo && uv run pytest
  ```
- **End-to-End Suite** (Playwright; boots Vite on `:5189`):
  ```bash
  cd console && npm run test-e2e
  ```

CI (`.github/workflows/ci.yml`) runs the backend and demo pytest suites plus
the frontend build, lint, and unit tests. Playwright is not part of CI.

---

## Authoritative Documentation
- [System Specification](SPECIFICATION.md)
- [Implementation Roadmap](IMPLEMENTATION_PLAN.md)
- [Ecosystem documentation authority](docs/ecosystem/README.md) — cross-product
  boundaries live in `integrity-core/docs/ecosystem/`
- [Frontend README](console/README.md)
