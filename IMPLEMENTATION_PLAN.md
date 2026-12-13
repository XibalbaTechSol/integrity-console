# Integrity Console — Implementation Plan & Roadmap

**Version:** 3.1.0
**Updated:** 2026-12-13
**Status:** In Execution
**Repository:** `XibalbaTechSol/integrity-console`

---

## 1. Objective

Deliver a unified, decoupled operator console and user API for the Integrity
Protocol and Xibalba Solutions fleet, replacing legacy fragmented dashboard
implementations. Current architecture is specified in
[SPECIFICATION.md](SPECIFICATION.md); this plan tracks what remains.

---

## 2. Milestone Tracking

### Milestone 1: Layout & Naming Standardization (COMPLETED)
- [x] Rename `integrity-dashboard/` to `console/` for clean frontend identity.
- [x] Rename `integrity-userapi/` to `backend/` for standard API backend identity.
- [x] Clean up ad-hoc migration patch scripts (`fix_*.py`, `patch_*.py`).
- [x] Update GitHub Actions CI workflows, docker-compose, and systemd units.
- [x] Archive superseded dashboard-specific plans and production gap docs into `docs/archive/2026-11/`.

### Milestone 2: Auth & Session Unification (ACTIVE)
Already in code (`backend/app/main.py`, `backend/app/security.py`,
`backend/app/supabase_auth.py`): email/password accounts with argon2 + HS256
JWT sessions (Bearer and/or HttpOnly cookie, `jti` revocation, login
rate-limiting), direct Google sign-in, Google/GitHub via the Supabase Auth
broker, and developer API keys. There is no Auth0 in this stack.
- [ ] Single sign-on unification across Console, Shield, and Super-Cortex
      (one issuer decision still open; see the dated analysis in
      `docs/infra/2026-11-05-supabase-state-layer-migration.md` §6).
- [ ] Role-based access control enforcement (Auditor vs Operator vs Admin) —
      no roles exist in the backend today.
- [ ] Authenticate the hosted read bridges (`backend/app/oracle_routes.py`),
      which currently serve without user-API auth.
- [ ] Safe-account and agent-custody key management views.

### Milestone 3: Agent Registry, Telemetry & Provenance (ACTIVE)
Already in code: ERC-8004 identity/passport and Agent0 discovery views in the
identity hub (`console/src/pages/AgentIdentityHubPage.tsx`,
`console/src/components/agent0/`, `console/src/services/agent0.ts`); telemetry
and health by polling. There is no `AgentSearch.tsx`, WebSocket, or SSE
consumer today.
- [ ] Live telemetry streaming (SSE/WebSocket) from BCC Middleware and Oracle,
      replacing polling.
- [ ] Interactive 3D/2D agent provenance visualization.
- [ ] Complete Merkle inclusion-path and ZK public-input detail views where
      backend verifier inputs exist (see `console/docs/INTEGRATION-REPORT.md`).

---

## 3. Verification Protocol

- **Backend Pytest:** `cd backend && uv run pytest` (Postgres on `:5435` via
  compose, or `TEST_DATABASE_URL`)
- **Frontend Build, Lint & Unit Tests:** `cd console && npm ci --legacy-peer-deps && npm run build && npm run lint && npm test`
- **Demo Engine Pytest:** `cd console/demo && uv run pytest`
- **End-to-End Suite:** `cd console && npm run test-e2e`
