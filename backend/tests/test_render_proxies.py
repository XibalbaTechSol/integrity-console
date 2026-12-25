"""Unit tests for Render proxy classification, DID encoding, fail-closed auth, and snapshots.

Uses httpx.MockTransport + dependency overrides so these run deterministically
without touching live Render services or requiring local Postgres :5435.
"""

from __future__ import annotations

import json
import urllib.parse

import httpx
import pytest
from fastapi import FastAPI

from app import render_routes
from app.config import Settings
from app.deps import get_admin_user_id, get_current_user_id, get_pool, get_settings
from app.render_proxy import classify_response, clear_proxy_cache, encode_did


def _build_test_app(settings: Settings, *, authed: bool = True, admin: bool = False) -> FastAPI:
    app = FastAPI()
    app.include_router(render_routes.router)
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_pool] = lambda: None
    if authed:
        app.dependency_overrides[get_current_user_id] = lambda: "user-123"
    if admin:
        app.dependency_overrides[get_admin_user_id] = lambda: "admin-123"
    return app


def _make_settings() -> Settings:
    return Settings(
        database_url="postgresql://integrity:pass@localhost:5435/test",
        oracle_url="https://oracle.render.test",
        bcc_middleware_url="https://bcc.render.test",
        shield_backend_url="https://shield.render.test",
        cortex_url="https://cortex.render.test",
        shield_tenant_id="tenant-alpha",
        shield_admin_token="",
        cortex_api_key="",
        bcc_admin_token="",
    )


def test_encode_did_strict() -> None:
    did = "did:integrity:agent:jjszoehypxtdwcye536ybwyzhy"
    assert encode_did(did) == "did%3Aintegrity%3Aagent%3Ajjszoehypxtdwcye536ybwyzhy"


def test_classify_cloudflare_429_and_render_503() -> None:
    cf = classify_response(
        "https://oracle.render.test/healthz",
        429,
        "text/html; charset=UTF-8",
        "<html><title>Just a moment...</title>challenges.cloudflare.com</html>",
        110,
        allow_plain_ok=True,
    )
    assert cf.state == "rate_limited"
    assert cf.ok is False
    assert "<html" not in (cf.detail or "").lower()

    susp = classify_response(
        "https://bcc.render.test/health",
        503,
        "text/html",
        "<html><title>Service Suspended</title>This service has been suspended.</html>",
        95,
    )
    assert susp.state == "suspended"
    assert susp.ok is False
    assert "suspended" in (susp.detail or "").lower()


@pytest.mark.asyncio
async def test_unauthenticated_system_snapshot_rejected() -> None:
    app = _build_test_app(_make_settings(), authed=False)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get("/api/system/snapshot")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_system_snapshot_handles_mixed_render_states(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_proxy_cache()
    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        u = str(request.url)
        if u.startswith("https://oracle.render.test/healthz"):
            return httpx.Response(200, text="ok", headers={"content-type": "text/plain"})
        if u.startswith("https://oracle.render.test/v1/agents/snapshot"):
            return httpx.Response(200, json={"chain_id": 84532, "block_number": 123, "agents": [{"id": "did:integrity:abc"}]})
        if u.startswith("https://oracle.render.test/v1/leaderboard"):
            return httpx.Response(200, json=[])
        if u.startswith("https://oracle.render.test/v1/audit-log"):
            return httpx.Response(200, json=[])
        if u.startswith("https://oracle.render.test/v1/shield/unregistered-agents"):
            return httpx.Response(200, json=[])
        if u.startswith("https://bcc.render.test/"):
            return httpx.Response(503, text="<html>Service Suspended</html>", headers={"content-type": "text/html"})
        if u.startswith("https://shield.render.test/api/shield/health"):
            return httpx.Response(429, text="<html>Just a moment...</html>", headers={"content-type": "text/html"})
        if u.startswith("https://cortex.render.test/healthz"):
            return httpx.Response(200, json={"ok": True, "engine": "super-cortex"})
        if u.startswith("https://cortex.render.test/.well-known/agent-card.json"):
            return httpx.Response(200, json={"name": "Super-Cortex"})
        return httpx.Response(404, json={"detail": "not found"})

    mock_transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        render_routes,
        "http_client_factory",
        lambda **kwargs: httpx.AsyncClient(transport=mock_transport),
    )

    app = _build_test_app(_make_settings(), authed=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get("/api/system/snapshot")
    assert resp.status_code == 200
    body = resp.json()
    assert body["ontology_version"] == "0.7.0"
    assert body["oracle"]["state"] == "online"
    assert body["oracle"]["directory"]["block_number"] == 123
    assert body["bcc"]["state"] == "suspended"
    assert body["shield"]["state"] == "rate_limited"
    assert body["cortex"]["state"] == "online"
    assert body["cortex"]["auth_state"] == "public_only"


@pytest.mark.asyncio
async def test_agent_bundle_encodes_did_colons(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_proxy_cache()
    seen_paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_paths.append(request.url.raw_path.decode("ascii"))
        return httpx.Response(200, json={"ok": True})

    mock_transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        render_routes,
        "http_client_factory",
        lambda **kwargs: httpx.AsyncClient(transport=mock_transport),
    )

    did = "did:integrity:agent:jjszoehypxtdwcye536ybwyzhy"
    app = _build_test_app(_make_settings(), authed=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get(f"/v1/agent/{urllib.parse.quote(did, safe='')}/bundle")
    assert resp.status_code == 200
    assert seen_paths
    assert all("did%3Aintegrity%3Aagent%3Ajjszoehypxtdwcye536ybwyzhy" in p for p in seen_paths)


@pytest.mark.asyncio
async def test_bcc_admin_fails_closed_503_when_token_unset() -> None:
    app = _build_test_app(_make_settings(), authed=True, admin=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get("/api/bcc/admin/clinical-allowlist")
    assert resp.status_code == 503
    assert "BCC_ADMIN_TOKEN" in resp.json()["detail"]


@pytest.mark.asyncio
async def test_cortex_snapshot_authenticated_when_api_key_set(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_proxy_cache()
    settings = _make_settings().model_copy(update={"cortex_api_key": "sc_live_test"})
    saw_auth = False

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal saw_auth
        if request.url.path == "/api/status":
            if request.headers.get("Authorization") == "Bearer sc_live_test":
                saw_auth = True
            return httpx.Response(200, json={"status": "online", "memories": 42})
        return httpx.Response(200, json={"ok": True})

    mock_transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        render_routes,
        "http_client_factory",
        lambda **kwargs: httpx.AsyncClient(transport=mock_transport),
    )

    app = _build_test_app(settings, authed=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get("/cortex-api/api/snapshot")
    assert resp.status_code == 200
    body = resp.json()
    assert saw_auth is True
    assert body["auth_state"] == "authenticated"
    assert body["status"]["memories"] == 42


@pytest.mark.asyncio
async def test_bcc_and_shield_fallback_transparency(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_proxy_cache()
    settings = _make_settings().model_copy(
        update={
            "bcc_fallback_url": "http://127.0.0.1:8000",
            "shield_fallback_url": "http://127.0.0.1:8435",
            "shield_admin_token": "tok-test",
            "shield_tenant_id": "tenant-a",
        }
    )

    def handler(request: httpx.Request) -> httpx.Response:
        u = str(request.url)
        if u.startswith("https://bcc.render.test"):
            return httpx.Response(503, text="<html>Service Suspended</html>", headers={"content-type": "text/html"})
        if u.startswith("http://127.0.0.1:8000/health"):
            return httpx.Response(200, json={"status": "online", "mode": "shadow", "opa_reachable": True})
        if u.startswith("https://shield.render.test"):
            return httpx.Response(503, text="<html>Service Suspended</html>", headers={"content-type": "text/html"})
        if u.startswith("http://127.0.0.1:8435/api/shield/health"):
            return httpx.Response(200, json={"ok": True, "service": "xibalba-shield-backend"})
        if u.startswith("http://127.0.0.1:8435/api/shield/cortex-outbox"):
            return httpx.Response(200, json={"outbox": {"delivered_total": 6459, "dead_letter": 1000}})
        if u.startswith("http://127.0.0.1:8435/api/shield/opa/policies"):
            return httpx.Response(200, json={"daemon_status": "healthy", "loaded_policy_count": 5})
        if u.startswith("http://127.0.0.1:8435/api/shield/hermes-status"):
            return httpx.Response(200, json={"hermes": {"healthy": False, "health": "not_configured"}})
        if u.startswith("http://127.0.0.1:8435/api/shield/dashboard-summary"):
            return httpx.Response(200, json={"device_count": 1, "decisions_by_action": {"log_only": 100}})
        return httpx.Response(200, json={"ok": True})

    mock_transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        render_routes,
        "http_client_factory",
        lambda **kwargs: httpx.AsyncClient(transport=mock_transport),
    )

    app = _build_test_app(settings, authed=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        bcc_resp = await ac.get("/api/bcc/health")
        sh_resp = await ac.get("/api/shield/snapshot")

    assert bcc_resp.status_code == 200
    bcc_body = bcc_resp.json()
    assert bcc_body["source_target"] == "local_fallback"
    assert bcc_body["primary_state"] == "suspended"
    assert bcc_body["upstream_url"] == "http://127.0.0.1:8000" if "upstream_url" in bcc_body else bcc_body["url"].startswith("http://127.0.0.1:8000")
    assert bcc_body["health"]["mode"] == "shadow"

    assert sh_resp.status_code == 200
    sh_body = sh_resp.json()
    assert sh_body["source_target"] == "local_fallback"
    assert sh_body["primary_state"] == "suspended"
    assert sh_body["upstream_url"] == "http://127.0.0.1:8435"
    assert sh_body["auth_state"] == "authenticated"
    assert sh_body["cortex_outbox"]["outbox"]["delivered_total"] == 6459
    assert sh_body["opa"]["loaded_policy_count"] == 5
    assert sh_body["hermes"]["hermes"]["health"] == "not_configured"


@pytest.mark.asyncio
async def test_cortex_snapshot_degraded_on_status_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_proxy_cache()
    settings = _make_settings().model_copy(update={"cortex_api_key": "sc_live_test"})

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/healthz":
            return httpx.Response(200, json={"ok": True, "edition": "managed", "engine": "super-cortex"})
        if request.url.path == "/api/status":
            raise httpx.ReadTimeout("timed out", request=request)
        return httpx.Response(200, json={"ok": True})

    mock_transport = httpx.MockTransport(handler)
    monkeypatch.setattr(
        render_routes,
        "http_client_factory",
        lambda **kwargs: httpx.AsyncClient(transport=mock_transport),
    )

    app = _build_test_app(settings, authed=True)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        resp = await ac.get("/cortex-api/api/snapshot")
    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["state"] == "degraded"
    assert "ReadTimeout" in (body["detail"] or "")
