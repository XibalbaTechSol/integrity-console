# Integrity Console — Implementation Plan & Roadmap

**Version:** 3.0.0  
**Updated:** 2026-12-09  
**Status:** In Execution  
**Repository:** `XibalbaTechSol/integrity-console`  

---

## 1. Objective

Deliver a unified, robust, decoupled operator console and backend for the Integrity Protocol and Xibalba Solutions fleet, replacing legacy fragmented dashboard implementations with an enterprise-grade UI and API service.

---

## 2. Milestone Tracking

### Milestone 1: Layout & Naming Standardization (COMPLETED)
- [x] Rename `integrity-dashboard/` to `console/` for clean frontend identity.
- [x] Rename `integrity-userapi/` to `backend/` for standard API backend identity.
- [x] Clean up ad-hoc migration patch scripts (`fix_*.py`, `patch_*.py`).
- [x] Update GitHub Actions CI workflows, docker-compose, and systemd units.
- [x] Archive superseded dashboard-specific plans and production gap docs into `docs/archive/2026-11/`.

### Milestone 2: Auth0 & Session Unification (ACTIVE)
- [ ] Complete single sign-on unification across Console and backend API.
- [ ] Role-based access control enforcement (Auditor vs Operator vs Admin).
- [ ] Safe-account and agent-custody key management views.

### Milestone 3: Universal Agent Registry & ERC-8004 Search (NEXT)
- [ ] Integrate ERC-8004 agent discovery and search into `console/src/pages/AgentSearch.tsx`.
- [ ] Live telemetry streaming via WebSockets from BCC Middleware and Oracle.
- [ ] Interactive 3D/2D agent provenance visualization.

---

## 3. Verification Protocol

- **Backend Pytest:** `cd backend && uv run pytest`
- **Frontend Build & Lint:** `cd console && npm ci --legacy-peer-deps && npm run build && npm run lint`
- **End-to-End Suite:** `cd console && npm run test:e2e`
