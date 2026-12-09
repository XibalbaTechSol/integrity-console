# Integrity Console — System Specification

**Version:** 3.0.0  
**Updated:** 2026-12-09  
**Status:** Authoritative  
**Repository:** `XibalbaTechSol/integrity-console`  

---

## 1. Executive Summary

Integrity Console is the universal operator interface, auditor cockpit, and administrative control surface for the Integrity Protocol and the Xibalba product ecosystem. It provides real-time verification of agent execution, Autonomous Integrity Scores (AIS), cryptographic telemetry trails, policy adherence, and staking status across all connected agent fleets.

Integrity Console follows a clean two-tier decoupled architecture:
1. **Frontend (`console/`):** React 18, Vite, TypeScript, Tailwind CSS, Playwright. Provides the glass-cockpit dashboard for agent fleet observability, telemetry inspection, and human-in-the-loop controls.
2. **Backend (`backend/`):** Python 3.12, FastAPI, Supabase / PostgreSQL. Provides authenticated REST APIs, agent search, tenant management, and integration with the Integrity Oracle and BCC Middleware.

---

## 2. System Architecture

```mermaid
flowchart TD
    subgraph Browser["Operator Browser"]
        ConsoleUI["Console UI (console/)<br/>React 18 · Vite · Tailwind"]
    end

    subgraph BackendService["Console Backend (backend/)"]
        FastAPI["FastAPI App (backend/app)<br/>Port 8000 / 8080"]
        AuthModule["Auth0 / OAuth2 Enclave"]
        DB[(PostgreSQL / Supabase)]
    end

    subgraph UpstreamEcosystem["Upstream Xibalba Infrastructure"]
        Oracle["Integrity Oracle<br/>(integrity-core)"]
        BCC["BCC Middleware<br/>(integrity-core)"]
        Shield["Xibalba Shield<br/>(A2A Gateway)"]
        Cortex["Super-Cortex<br/>(Graph Memory)"]
    end

    ConsoleUI -->|"REST / JSON"| FastAPI
    FastAPI --> DB
    FastAPI -->|"Verify / Query"| Oracle
    FastAPI -->|"Telemetry"| BCC
    FastAPI -->|"A2A Inquiries"| Shield
    FastAPI -->|"Cognitive Memory"| Cortex
```

---

## 3. Directory Layout Standard

```
integrity-console/
├── console/             # Operator UI frontend (React 18 / Vite / TypeScript)
│   ├── src/             # Component tree, hooks, routing, and design system
│   ├── public/          # Static assets and favicons
│   ├── demo/            # Standalone demo scenario engine (Python/uv)
│   ├── e2e/             # Playwright end-to-end integration test suite
│   ├── package.json     # Node dependencies (npm ci)
│   ├── vite.config.ts   # Vite bundler configuration
│   └── README.md        # Frontend documentation
├── backend/             # Console API backend (Python 3.12 / FastAPI)
│   ├── app/             # Application routes, database models, and services
│   ├── migrations/      # Database migrations (Alembic / SQL)
│   ├── tests/           # Pytest test suite
│   ├── pyproject.toml   # Python dependencies managed via uv
│   └── Dockerfile       # Container definition
├── deploy/              # Deployment configurations and systemd units
│   └── systemd/         # Systemd service definitions
├── docs/                # Architecture records, specifications, and guides
│   ├── archive/         # Superseded historical plans and design notes
│   ├── ecosystem/       # Cross-repository boundaries and contracts
│   └── infra/           # Infrastructure and database state documentation
├── docker-compose.yml   # Multi-service local stack (console + backend + db)
├── README.md            # Primary repository onboarding guide
├── SPECIFICATION.md     # Authoritative system specification (this document)
└── IMPLEMENTATION_PLAN.md # Execution roadmap and milestone tracking
```

---

## 4. Key Functional Requirements

1. **Agent Fleet Observability:**
   - Display real-time AIS scores, grounding, compliance, sacrifice, and entropy telemetry.
   - Filter and search agents by DID (`did:integrity:<hex>`), domain, and status.
2. **Cryptographic Intent & Receipt Verification:**
   - Audit Bounded Context Constraint (BCC) commitments and Dual-Witness receipt handshakes.
   - Inspect Merkle batch proofs and on-chain Base L2 anchoring transactions.
3. **Decoupled Deployment:**
   - Frontend (`console/`) can be compiled as a static bundle and served from edge CDN or local daemon.
   - Backend (`backend/`) runs containerized or serverless with connection to Supabase/Postgres.
4. **Security & Authentication:**
   - Authenticated sessions via Auth0 SSO and OAuth2 bearer tokens.
   - Role-Based Access Control (Admin, Auditor, Operator, Viewer).
