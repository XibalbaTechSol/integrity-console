# Contributing to integrity-console

Thank you for helping improve the Integrity Console. This repository values
small, reviewable changes backed by reproducible evidence. It is MIT-licensed
(see `LICENSE`).

## Before you start

1. Read the repository `README.md`, `AGENTS.md`, and `SPECIFICATION.md`.
2. Search open issues and discussions before proposing duplicate work.
3. For a substantial change, open an issue or discussion first so scope and
   design are visible.
4. Do not include credentials, private keys, seed material, real connection
   strings, or customer data.
5. Security, identity/custody, deployment, database, and protocol-boundary
   changes require maintainer review before implementation.

## Good first issues

Issues labeled `good first issue` are intentionally bounded. Ask questions in
the issue before coding if the acceptance criteria are unclear. Do not broaden
the task without agreement.

## Development workflow

All repos in this ecosystem share one command contract:

| Command | Purpose |
|---|---|
| `make setup` | Install frontend + backend dependencies (`npm ci --legacy-peer-deps`, `uv sync`) |
| `make test` | Frontend tests + backend pytest (backend needs Postgres — see below) |
| `make lint` | ESLint on the frontend (`npm run lint`) |
| `make check` | CI-equivalent gate: lint + test + frontend build |
| `make help` | List targets |

Repo extras: `make setup-frontend` / `make setup-backend` / `make build`.

```text
1. Fork or create a branch from the default branch.
2. Use a descriptive branch: feat/<short-name>, fix/<short-name>, docs/<short-name>,
   test/<short-name>, chore/<short-name>, or refactor/<short-name>.
3. Make the smallest complete change.
4. Add or update real tests and documentation.
5. Run `make check` (or the affected subset) before opening the PR.
6. Open a focused pull request using the template.
```

Prerequisites: Node.js v22+, Python 3.12+ with `uv`. Docker is optional (for
the containerized local stack). Backend tests need the compose Postgres on
`:5435` (or `TEST_DATABASE_URL`), exactly as in CI — see `README.md`
Quick Start and Testing sections for the full local setup.

Validate against the deployed console first for live-behavior changes
(`https://integrity-console-test-d8q0.onrender.com`); localhost is for undeployed
local changes — say which target you used in the PR.

## Documentation

`SPECIFICATION.md` is the single spec and `IMPLEMENTATION_PLAN.md` the single
plan for this repo. Cross-product boundaries live in
[integrity-core's ecosystem authority](https://github.com/XibalbaTechSol/integrity-core/blob/main/docs/ecosystem/ECOSYSTEM.md)
(see also `docs/ecosystem/README.md`); local docs must not redefine them.
