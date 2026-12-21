"""Bridge routes (app/oracle_routes.py) are default-deny authenticated.

Regression coverage for the audit finding that the Oracle/Shield/Cortex
bridges enforced no authentication at all -- including
PUT /v1/admin/clinical-allowlist and POST /v1/audit/ingest. Admin surfaces
require an authenticated identity on the deployment-configured allowlist
(ADMIN_USER_EMAILS/ADMIN_USER_IDS); with no allowlist configured, nobody is
admin. Shield tenant scope is deployment config (SHIELD_TENANT_ID), fail
closed when unset, and never caller-selected.
"""

from __future__ import annotations

import asyncpg
import httpx
import pytest

from app.config import settings

from _auth_support import issue_test_token

DID = "did:integrity:" + "cd" * 32

# Every bridge route family, sampled across Oracle / Shield / Cortex.
UNAUTHENTICATED_GETS = [
    "/healthz",
    "/v1/agents",
    f"/v1/agent/{DID}",
    f"/v1/agent/{DID}/ais",
    f"/v1/agent/{DID}/telemetry",
    f"/v1/agent/{DID}/wallet",
    "/v1/leaderboard",
    "/v1/audit-log",
    "/v1/benchmarks",
    "/v1/shield/unregistered-agents",
    "/v1/xns/available/somehandle",
    "/v1/xns/handle/somehandle",
    "/v1/admin/clinical-allowlist",
    "/api/shield/health",
    "/api/shield/dashboard-summary",
    "/api/shield/devices",
    "/api/shield/agents",
    "/api/shield/enforcement-outcomes",
    "/api/shield/detection-quality",
    "/cortex-api/api/status",
    "/cortex-api/api/stats",
    "/cortex-api/api/agents",
    f"/cortex-api/api/agent/{DID}/summary",
    "/cortex-api/api/sessions",
    "/cortex-api/api/integrity-links",
]


async def _register(client: httpx.AsyncClient, email: str) -> dict[str, str]:
    token = await issue_test_token(email)
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.parametrize("path", UNAUTHENTICATED_GETS)
async def test_bridge_get_requires_auth(client: httpx.AsyncClient, path: str) -> None:
    resp = await client.get(path)
    assert resp.status_code == 401, f"{path} -> {resp.status_code}"


async def test_bridge_writes_require_auth(client: httpx.AsyncClient) -> None:
    assert (await client.put("/v1/admin/clinical-allowlist", json={"agents": []})).status_code == 401
    assert (await client.post("/v1/audit/ingest", json={"event_type": "x"})).status_code == 401


async def test_authenticated_user_passes_read_bridges(client: httpx.AsyncClient) -> None:
    headers = await _register(client, "reader@example.com")
    assert (await client.get("/healthz", headers=headers)).status_code == 200
    assert (await client.get("/api/shield/health", headers=headers)).status_code == 200
    assert (await client.get("/cortex-api/api/integrity-links", headers=headers)).status_code == 200
    # Benchmarks: no fabricated rows -- empty until a real pipeline exists.
    resp = await client.get("/v1/benchmarks", headers=headers)
    assert resp.status_code == 200
    assert resp.json() == []


async def test_non_admin_user_forbidden_from_admin_routes(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "admin_user_emails", ["admin@example.com"])
    monkeypatch.setattr(settings, "admin_user_ids", [])
    headers = await _register(client, "notadmin@example.com")
    assert (await client.get("/v1/admin/clinical-allowlist", headers=headers)).status_code == 403
    assert (
        await client.put("/v1/admin/clinical-allowlist", json={"agents": []}, headers=headers)
    ).status_code == 403
    assert (
        await client.post("/v1/audit/ingest", json={"event_type": "x"}, headers=headers)
    ).status_code == 403


async def test_admin_allowlist_empty_means_nobody_is_admin(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "admin_user_emails", [])
    monkeypatch.setattr(settings, "admin_user_ids", [])
    headers = await _register(client, "anyone@example.com")
    assert (
        await client.put("/v1/admin/clinical-allowlist", json={"agents": []}, headers=headers)
    ).status_code == 403


async def test_allowlisted_admin_can_use_admin_routes(
    client: httpx.AsyncClient, db_pool: asyncpg.Pool, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "admin_user_emails", ["Admin@Example.com"])
    monkeypatch.setattr(settings, "admin_user_ids", [])
    headers = await _register(client, "admin@example.com")

    resp = await client.put(
        "/v1/admin/clinical-allowlist", json={"agents": [DID]}, headers=headers
    )
    assert resp.status_code == 200
    assert resp.json() == {"agents": [DID]}
    resp = await client.get("/v1/admin/clinical-allowlist", headers=headers)
    assert resp.status_code == 200
    assert resp.json() == {"agents": [DID]}

    # public.audit_log is owned by the shared Supabase schema, not this
    # repo's migrations; stand up the columns ingest writes, then drop it.
    await db_pool.execute(
        """
        CREATE TABLE IF NOT EXISTS public.audit_log (
            id UUID PRIMARY KEY, agent_id TEXT, source TEXT, event_type TEXT,
            decision TEXT, reason_code TEXT, detail TEXT, intent_type TEXT,
            metadata JSONB, created_at TIMESTAMPTZ
        )
        """
    )
    try:
        resp = await client.post(
            "/v1/audit/ingest", json={"event_type": "test", "agent_id": DID}, headers=headers
        )
        assert resp.status_code == 200, resp.text
        assert resp.json()["id"]
    finally:
        await db_pool.execute("DROP TABLE IF EXISTS public.audit_log")


async def test_shield_tenant_fail_closed_and_not_caller_selected(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await _register(client, "tenant@example.com")

    # Unset config: no hardcoded fallback tenant.
    monkeypatch.setattr(settings, "shield_tenant_id", "")
    resp = await client.get("/api/shield/dashboard-summary", headers=headers)
    assert resp.status_code == 503

    # Configured tenant: asking for a different one is forbidden, even
    # though the caller is authenticated.
    monkeypatch.setattr(settings, "shield_tenant_id", "configured-tenant")
    resp = await client.get(
        "/api/shield/dashboard-summary", params={"tenant_id": "someone-elses-tenant"}, headers=headers
    )
    assert resp.status_code == 403
    resp = await client.get("/api/shield/enforcement-outcomes", params={"tenant_id": "x"}, headers=headers)
    assert resp.status_code == 403


async def test_account_fleet_bridge_proxies_with_a_pinned_tenant(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await _register(client, "fleet@example.com")
    monkeypatch.setattr(settings, "shield_tenant_id", "configured-tenant")

    # Unconfigured proxy fails closed; no hidden default backend.
    monkeypatch.setattr(settings, "shield_backend_url", "")
    monkeypatch.setattr(settings, "shield_admin_token", "")
    resp = await client.get("/api/shield/agents", headers=headers)
    assert resp.status_code == 503

    captured: dict = {}

    class FakeResponse:
        status_code = 200

        def json(self) -> dict:
            return {"tenant_id": "configured-tenant", "agents": []}

    class FakeClient:
        def __init__(self, *args, **kwargs) -> None:
            captured["client_kwargs"] = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc) -> bool:
            return False

        async def get(self, url, params=None, headers=None):
            captured.update(url=url, params=params, headers=headers)
            return FakeResponse()

    import app.oracle_routes as oracle_routes

    monkeypatch.setattr(oracle_routes, "http_client_factory", FakeClient)
    monkeypatch.setattr(settings, "shield_backend_url", "https://shield.example/")
    monkeypatch.setattr(settings, "shield_admin_token", "admin-secret")

    resp = await client.get("/api/shield/agents", headers=headers)
    assert resp.status_code == 200
    assert captured["url"] == "https://shield.example/api/shield/agents"
    assert captured["params"] == {"tenant_id": "configured-tenant"}
    assert captured["headers"]["Authorization"] == "Bearer admin-secret"

    # Tenant scope is not caller-selected.
    resp = await client.get("/api/shield/agents", params={"tenant_id": "other"}, headers=headers)
    assert resp.status_code == 403
