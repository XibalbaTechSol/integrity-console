"""
The ONLY place this package talks to integrity-oracle. Plain HTTP via
httpx -- no web3, no alloy, no chain RPC client anywhere in this package.
This module is the enforced boundary: `GET /me/agents` fans out through
`fetch_agent`, which returns a tri-state result (live data / not found /
unreachable) rather than raising, so a single bad lookup never takes down
the whole endpoint response, and a failure is always surfaced honestly
(never silently treated as "agent has no data").
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

import httpx

from app.config import Settings


@dataclass
class AgentLookupResult:
    live_data: dict[str, Any] | None
    error: str | None


async def fetch_agent(
    agent_did: str, settings: Settings, pool: Any | None = None
) -> AgentLookupResult:
    url = f"{settings.oracle_url.rstrip('/')}/v1/agent/{quote(agent_did, safe='')}"
    try:
        async with httpx.AsyncClient(timeout=settings.oracle_timeout_seconds, verify=True, follow_redirects=False) as client:
            resp = await client.get(url)
    except httpx.HTTPError as exc:
        if pool is not None:
            from app.oracle_routes import build_agent_response_from_db
            local_data = await build_agent_response_from_db(pool, agent_did)
            if local_data is not None:
                return AgentLookupResult(live_data=local_data, error=None)
        # Oracle unreachable / timed out / connection refused -- infra
        # failure, not "this DID doesn't exist". Never fabricate live_data.
        return AgentLookupResult(live_data=None, error=f"oracle unreachable: {exc}")

    if resp.status_code == 404:
        if pool is not None:
            from app.oracle_routes import build_agent_response_from_db
            local_data = await build_agent_response_from_db(pool, agent_did)
            if local_data is not None:
                return AgentLookupResult(live_data=local_data, error=None)
        return AgentLookupResult(live_data=None, error="agent not found on oracle")
    if resp.status_code != 200:
        return AgentLookupResult(
            live_data=None, error=f"oracle returned HTTP {resp.status_code}"
        )

    try:
        return AgentLookupResult(live_data=resp.json(), error=None)
    except ValueError as exc:
        return AgentLookupResult(live_data=None, error=f"oracle returned malformed JSON: {exc}")


@dataclass
class OracleResponse:
    """Result of a read-only GET against integrity-oracle. `status` is None when the Oracle
    could not be reached at all (timeout, refused, DNS) -- distinct from any HTTP status."""

    status: int | None
    body: Any | None
    error: str | None


async def oracle_get(path: str, settings: Settings) -> OracleResponse:
    """GET `path` on integrity-oracle and return its status + parsed JSON body, never raising.

    Used by the Oracle-compatible routes in `oracle_routes.py`, so the hosted console reads the
    real Oracle (including the v3 `onchain` record) rather than this service's database copy.
    """
    url = f"{settings.oracle_url.rstrip('/')}{path}"
    try:
        async with httpx.AsyncClient(timeout=settings.oracle_timeout_seconds, verify=True, follow_redirects=False) as client:
            resp = await client.get(url, headers={"Accept": "application/json, text/plain;q=0.5"})
    except httpx.HTTPError as exc:
        return OracleResponse(status=None, body=None, error=f"oracle unreachable: {exc}")
    from app.render_proxy import classify_response
    classified = classify_response(
        url,
        resp.status_code,
        resp.headers.get("content-type", ""),
        resp.text,
        None,
        allow_plain_ok=path.rstrip("/") == "/healthz",
    )
    if classified.ok:
        return OracleResponse(status=resp.status_code, body=classified.data, error=None)
    return OracleResponse(status=resp.status_code, body=None, error=classified.detail)
