# Local stack

The Console runs against the real local Integrity services. Canonical local
ports (see `../vite.config.ts` and `../src/config.ts`):

| Service | Port | How the console reaches it |
| :--- | :--- | :--- |
| Console (Vite dev) | `:5173` | — |
| Integrity Oracle (`integrity-core`) | `:8080` | direct `VITE_ORACLE_URL` |
| BCC middleware (`integrity-core`) | `:8000` | direct `VITE_BCC_MIDDLEWARE_URL` |
| User API (this repo, `backend/`) | `:8090` | direct `VITE_USERAPI_URL` |
| Xibalba Shield backend | `:8435` | same-origin Vite proxy `/api/shield` (token attached server-side) |
| Super-Cortex | `:4174` | same-origin Vite proxy `/cortex-api` (token attached server-side) |

The retired Cortex `:8420` and Shield `:8765` ports must not be revived.

## Running it

From the repository root, the compose stack starts the dashboard, the user
API, and the user API's Postgres (`:5435`); start the `integrity-core` stack
separately for the Oracle and BCC:

```bash
docker compose up --build        # in integrity-console/
# in integrity-core/: make up    # Oracle :8080, BCC :8000
```

Or run the tiers directly:

```bash
cd backend && uv sync && uv run uvicorn app.main:app --reload --port 8090
cd console && npm ci --legacy-peer-deps && npm run dev   # http://localhost:5173
```

Shield and Super-Cortex are separate local services; when they are stopped,
their surfaces show explicit unavailable states. The header connectivity
indicators probe Oracle `/healthz`, BCC `/health`, and Cortex `/api/status`
(via the proxy).

> Note: `../scripts/dev-stack.sh` predates the current wiring — it still
> starts a `xibalba-cortex` local API on `:8420` and a Shield backend on
> `:8765`. It does not match the canonical ports above and should be updated
> or retired; do not treat it as the reference workflow.

This is a development workflow only. The compose file's development
credentials and local chain settings must not be reused in production.
