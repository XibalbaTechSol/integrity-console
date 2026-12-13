# Integrated local stack

The integrated stack is launched from the `integrity-core` repository (its
`scripts/dev-integrated-stack.sh` and `docker-compose.integrations.yml` live
there, not in this repo). From this console's perspective, the wiring it must
satisfy is the canonical local port map in [local-stack.md](local-stack.md):
Oracle `:8080`, BCC `:8000`, user API `:8090`, Shield backend `:8435`
(via the Vite `/api/shield` proxy), Super-Cortex `:4174` (via the Vite
`/cortex-api` proxy), dashboard `:5173`. The retired Cortex `:8420` and
Shield `:8765` ports must not be revived.

Cortex remains the authority for its profile-scoped memory; Shield remains
the authority for endpoint enforcement and its local evidence store; the
console only reads and presents their state.

This is a local integration environment. It does not establish production,
testnet, external-counterparty, or compliance evidence.
