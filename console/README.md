# Integrity Console — Frontend

> **The Universal Verifiable Operator Window — Frontend Application**

`console/` is the React 18 / Vite 8 / TypeScript / Tailwind CSS 4 web client in the `integrity-console` repository (the npm package is still named `integrity-console-dashboard`). It serves as the unified operator and auditor window across the four-repository Integrity ecosystem. Repository-wide architecture: [../SPECIFICATION.md](../SPECIFICATION.md).

---

## Ecosystem Topology

Integrity aligns autonomous machine behavior with cryptographic and thermodynamic reality across four specialized repositories:

| Repository | Role | Purpose |
|---|---|---|
| **`integrity-console`** (this repo) | 👁️ The Verifiable Operator Window | Presentation and account layer. Houses this dashboard, user API, and developer tooling. |
| **`integrity-core`** | 🦴 The Physics Engine | Autonomous Integrity Score (AIS) reward engine ($R_{\text{total}} = R_{\text{task}} + \lambda \cdot \text{AIS}$), Base Sepolia ERC-8004 contracts, BCC middleware, and on-chain DID anchors. |
| **`super-cortex`** | 🧠 The Navigational Engine | Neuro-symbolic knowledge graph, 768-D Supermemory vectors, dynamic logit masking, and active inference substrate. |
| **`xibalba-shield`** | 🛡️ Response Governance | Topological boundary gating, enterprise EDR response governance (CrowdStrike/Defender), eBPF containment, and tamper-evident audit packets. |

---

## Canonical Navigation Surfaces (5-Pillar Architecture)

| Route | Page | Purpose |
|---|---|---|
| `/dashboard` | `ProtocolDashboardPage` | Executive command center, real-time telemetry, ecosystem status overview |
| `/identity` | `AgentIdentityHubPage` | Agent Identity Hub: the account fleet projected from Shield (one membership per agent per tenant, with DID class, evidence source and observed state), ERC-8004 passport views, and A2A dispatcher. See [docs/FLEET-PROJECTION.md](docs/FLEET-PROJECTION.md). |
| `/cortex` | `CortexMemoryPage` | Live Super-Cortex memory substrate (:4174), scope enclaves (`agent:*`, `shared`), knowledge graph propositions, and 3D studio integration |
| `/shield` | `ShieldDefensePage` | Real-time Shield defense plane (:8435), workstation eBPF sensors, OPA policy gate, containment actions, and mesh immunity (behavior antibodies, signed immunity bundles, tenant-scoped herd hints, differentially private counts) |
| `/intelligence` | `AisPage` | Oracle-computed Autonomous Integrity Score (AIS), derivation math, and closed-loop control zones (`GREEN` / `YELLOW` / `RED`) |

---

## Authentication & Security

- **OAuth 2.0 & Email/Password:** Federated sign-in using Google and GitHub via the Supabase Auth broker, plus direct Google sign-in and standard email/password authentication, all against this repo's user API (`backend/`, package name `integrity-userapi`), which issues the session JWT (HttpOnly cookie and/or Bearer). There is no Auth0 and no role-based access control yet.
- **No service secrets in the bundle (local):** Shield admin and Cortex bearer tokens are attached server-side via the Vite proxies (`/api/shield`, `/cortex-api`) and never compiled into client-side JavaScript. In hosted deployments those surfaces are served by the user API's read bridges instead (see `../SPECIFICATION.md` §5.2). Note the optional `VITE_GRAPH_MEMORY_TOKEN` / `VITE_SHIELD_BACKEND_TOKEN` overrides in `src/config.ts` *would* be bundled if set — leave them unset outside local dev.
- **Zero Authority:** The dashboard never computes AIS scores, mints DIDs, or enforces policies locally; it honestly reflects backend telemetry, with explicit unavailable states when a source is down. Chain reads/writes go through ethers v6 and the operator's connected browser wallet.

---

## Live Cloud Deployments

| Service | Environment | URL |
|---|---|---|
| **Integrity Console** | Production Pilot | [integrity-console-test-d8q0.onrender.com](https://integrity-console-test-d8q0.onrender.com) |
| **Integrity User API** | Production Pilot | [integrity-userapi-test-qdaz.onrender.com](https://integrity-userapi-test-qdaz.onrender.com) |
| **Super-Cortex** | Production Pilot | [cortex-managed-pilot.onrender.com](https://cortex-managed-pilot.onrender.com) |
| **Xibalba Shield** | Production Pilot | [xibalba-shield.onrender.com](https://xibalba-shield.onrender.com) |

---

## Local Development

### Prerequisites
- Node.js 22+
- npm 10+

### Setup & Execution
```bash
# Install dependencies
npm ci --legacy-peer-deps

# Start Vite development server with local proxies (http://localhost:5173)
npm run dev

# Build production bundle (tsc -b && vite build)
npm run build

# Preview production build locally
npm run preview

# Run linter and unit tests
npm run lint
npm test
```

Local service wiring (Oracle `:8080`, BCC `:8000`, user API `:8090`, Shield
`:8435`, Super-Cortex `:4174`) is documented in
[docs/local-stack.md](docs/local-stack.md).

### End-to-End Testing
Playwright E2E suites reside in `e2e/` (the configs boot Vite themselves on `:5189`):
```bash
# Run complete test suite
npm run test:e2e

# Run focused validation suite with HTML report
npm run test:e2e:validation
```
