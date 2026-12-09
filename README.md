# Integrity Console

> The glass cockpit, verifiable operator interface, and administrative control surface for the Integrity Protocol and Xibalba Solutions AI agent fleet.

[![CI](https://github.com/XibalbaTechSol/integrity-console/actions/workflows/ci.yml/badge.svg)](https://github.com/XibalbaTechSol/integrity-console/actions/workflows/ci.yml)

---

## Architecture Overview

Integrity Console is structured as a standard decoupled web platform:

```
integrity-console/
├── console/             # Operator UI frontend (React 18 / Vite / TypeScript / Tailwind)
├── backend/             # Authenticated REST API & tenant service (Python 3.12 / FastAPI)
├── deploy/              # Deployment manifests (systemd, docker, reverse proxy)
├── docs/                # Architecture records, specifications, and ecosystem docs
├── docker-compose.yml   # Multi-service local composition
├── SPECIFICATION.md     # Authoritative system specification
└── IMPLEMENTATION_PLAN.md # Execution roadmap
```

### Components

| Directory | Stack | Purpose |
| :--- | :--- | :--- |
| **`console/`** | React 18, Vite, TypeScript, Tailwind | The primary operator UI; includes agent monitoring, AIS scores, receipts, and Playwright tests. |
| **`backend/`** | Python 3.12, FastAPI, Supabase / PostgreSQL | Authenticated backend providing telemetry querying, agent search, and access control. |
| **`console/demo/`** | Python 3.12 (`uv`) | Demo persona engine that generates synthetic agents and simulated execution trails. |

---

## Quick Start

### 1. Prerequisites
- **Node.js:** v22+
- **Python:** v3.12+ with `uv` installed
- **Docker & Compose:** (optional, for containerized local database)

### 2. Running the Frontend (`console/`)

```bash
cd console
npm ci --legacy-peer-deps
npm run dev
```

Visit `http://localhost:5173` to interact with the Console UI.

### 3. Running the Backend (`backend/`)

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

Backend OpenAPI documentation will be accessible at `http://localhost:8000/docs`.

### 4. Running the Full Local Stack with Docker

```bash
docker compose up --build
```

---

## Testing & Quality Assurance

- **Backend Pytest:**
  ```bash
  cd backend && uv run pytest
  ```
- **Frontend Build & Linter:**
  ```bash
  cd console && npm run build && npm run lint
  ```
- **End-to-End Suite:**
  ```bash
  cd console && npx playwright test
  ```

---

## Authoritative Documentation
- [System Specification](SPECIFICATION.md)
- [Implementation Roadmap](IMPLEMENTATION_PLAN.md)
- [Ecosystem Contracts](docs/ecosystem/README.md)
- [Developer Onboarding & Workflow Guide](/home/xibalba/.hermes/WORKFLOW.md)
