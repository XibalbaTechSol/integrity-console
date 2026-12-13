"""Secure-transfer regression tests: TLS-required service URLs, CORS
origin validation, cookie attributes, security headers, OAuth redirect
allowlist, and Google ID tokens never travelling in a URL query string.
None of these need the database."""

from __future__ import annotations

import httpx
import pytest
from pydantic import ValidationError

from app.config import Settings
from app.main import _verify_google_credential, app
from app.schemas import GoogleAuthRequest
from app.security import session_cookie_header


def _settings(**overrides) -> Settings:
    base = {"database_url": "postgresql://u:p@localhost:5432/db", "jwt_secret": "test"}
    return Settings(**{**base, **overrides})


def test_remote_plaintext_oracle_url_rejected():
    with pytest.raises(ValidationError):
        _settings(oracle_url="http://oracle.example.com:8080")


def test_loopback_and_https_oracle_urls_allowed():
    _settings(oracle_url="http://127.0.0.1:8080")
    _settings(oracle_url="http://host.docker.internal:8080")
    _settings(oracle_url="https://oracle.example.com")


def test_plaintext_oracle_url_requires_explicit_opt_in():
    _settings(oracle_url="http://10.0.0.5:8080", allow_insecure_oracle_url=True)


def test_remote_database_requires_sslmode():
    with pytest.raises(ValidationError):
        _settings(database_url="postgresql://u:p@db.example.com:5432/db")
    _settings(database_url="postgresql://u:p@db.example.com:5432/db?sslmode=require")


def test_plaintext_supabase_url_rejected():
    with pytest.raises(ValidationError):
        _settings(supabase_url="http://project.example.com")


def test_cors_wildcard_and_plaintext_remote_origin_rejected():
    with pytest.raises(ValidationError):
        _settings(cors_origins=["*"])
    with pytest.raises(ValidationError):
        _settings(cors_origins=["http://console.example.com"])
    _settings(cors_origins=["https://console.example.com", "http://localhost:5173"])


def test_session_cookie_attributes():
    header = session_cookie_header("tok", max_age=60)
    assert "HttpOnly" in header
    assert "SameSite=Strict" in header
    assert "Secure" in header  # unless USERAPI_INSECURE_COOKIES=1 (local dev)


async def test_security_headers_and_no_store_on_auth():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="https://test") as client:
        resp = await client.get("/health")
        assert resp.headers["x-content-type-options"] == "nosniff"
        assert resp.headers["x-frame-options"] == "DENY"
        assert resp.headers["referrer-policy"] == "no-referrer"
        assert "default-src 'none'" in resp.headers["content-security-policy"]
        assert "strict-transport-security" in resp.headers
        resp = await client.get("/auth/oauth/providers")
        assert resp.headers["cache-control"] == "no-store"


async def test_oauth_authorize_rejects_unlisted_redirect_origin():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="https://test") as client:
        resp = await client.get(
            "/auth/oauth/google/authorize",
            params={"redirect_to": "https://evil.example.com/auth"},
        )
        assert resp.status_code == 400
        resp = await client.get("/auth/oauth/google/authorize")
        assert resp.status_code == 303
        assert resp.headers["location"].startswith("https://")
        assert "redirect_to=https%3A%2F%2F" in resp.headers["location"]


async def test_google_id_token_sent_in_body_not_url(monkeypatch):
    captured = {}

    class FakeResponse:
        status_code = 200

        def json(self):
            return {"aud": "cid", "sub": "1", "email": "a@example.com", "email_verified": True}

    class FakeClient:
        def __init__(self, **kwargs):
            captured["client_kwargs"] = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def post(self, url, data=None):
            captured["url"] = url
            captured["data"] = data
            return FakeResponse()

    monkeypatch.setattr("app.main.httpx.AsyncClient", FakeClient)
    settings = _settings(google_client_id="cid")
    sub, email = await _verify_google_credential(GoogleAuthRequest(id_token="secret-token"), settings)
    assert (sub, email) == ("1", "a@example.com")
    assert "secret-token" not in captured["url"]
    assert captured["data"] == {"id_token": "secret-token"}
    assert captured["client_kwargs"]["verify"] is True
    assert captured["client_kwargs"]["follow_redirects"] is False
