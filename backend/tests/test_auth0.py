"""Auth0 Universal Login: authorize/callback/session (the only auth).

Auth0 itself is mocked at the verifier/urllib boundary (verify_token, the
/oauth/token POST, and /userinfo); token verification is exercised for real
with a locally generated RS256 keypair. Account creation/linking runs
against the real test Postgres via the `client` fixture, same as
test_auth.py.
"""

from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app.auth0_flow import decode_flow_cookie, encode_flow_cookie, pkce_pair
from app.main import _auth0_userinfo_claims
from xibalba_auth0 import Auth0Error, Auth0Verifier
from app.config import settings

DOMAIN = "dev-17fzdbemoh2eupfy.us.auth0.com"
CLIENT_ID = "test-auth0-client-id"
CALLBACK = "http://localhost:8090/auth/auth0/callback"


@pytest.fixture
def auth0_configured(monkeypatch):
    monkeypatch.setattr(settings, "auth0_domain", DOMAIN)
    monkeypatch.setattr(settings, "auth0_client_id", CLIENT_ID)
    monkeypatch.setattr(settings, "auth0_callback_url", CALLBACK)
    monkeypatch.setattr(settings, "auth0_audience", "")


def _verifier(**kwargs) -> Auth0Verifier:
    return Auth0Verifier(DOMAIN, client_id=CLIENT_ID, **kwargs)


# --- Unit: authorization URL / connections -----------------------------------


@pytest.mark.parametrize(
    ("provider", "connection"),
    [("google", "google-oauth2"), ("github", "github"), ("auth0", None)],
)
def test_authorization_url_pins_connection_and_pkce(provider, connection):
    _, challenge = pkce_pair()
    url = _verifier().get_authorization_url(
        provider, redirect_to=CALLBACK, nonce="n-1", state="s-1", code_challenge=challenge
    )
    parts = urllib.parse.urlsplit(url)
    params = dict(urllib.parse.parse_qsl(parts.query))
    assert parts.netloc == DOMAIN and parts.path == "/authorize"
    assert params["client_id"] == CLIENT_ID
    assert params["response_type"] == "code"
    assert params["redirect_uri"] == CALLBACK
    assert params["scope"] == "openid profile email"
    assert params["nonce"] == "n-1" and params["state"] == "s-1"
    assert params["code_challenge"] == challenge
    assert params["code_challenge_method"] == "S256"
    if connection:
        assert params["connection"] == connection
    else:
        assert "connection" not in params


def test_unconfigured_verifier_fails_closed():
    verifier = Auth0Verifier(DOMAIN, client_id="")  # no client id
    assert verifier.configured is False
    with pytest.raises(Auth0Error):
        verifier.get_authorization_url(
            "google", redirect_to=CALLBACK, nonce="n", state="s", code_challenge="c"
        )
    with pytest.raises(Auth0Error):
        verifier.verify_token("a.b.c")


def test_flow_cookie_roundtrip_and_tamper_rejection():
    value = encode_flow_cookie(
        {"state": "s", "nonce": "n", "code_verifier": "v"},
        jwt_secret="unit-secret",
    )
    flow = decode_flow_cookie(value, jwt_secret="unit-secret")
    assert flow["state"] == "s" and flow["code_verifier"] == "v"
    with pytest.raises(Auth0Error):
        decode_flow_cookie(value, jwt_secret="other-secret")
    with pytest.raises(Auth0Error):
        decode_flow_cookie(None, jwt_secret="unit-secret")


# --- Unit: real RS256 verification against a fake JWKS ------------------------


class _FakeJwks:
    def __init__(self, public_key):
        self._key = public_key

    def get_signing_key_from_jwt(self, token):
        class _SigningKey:
            key = self._key

        return _SigningKey()


def _signed_id_token(private_key, **overrides) -> str:
    now = int(time.time())
    claims = {
        "sub": "google-oauth2|12345",
        "email": "auth0user@example.com",
        "email_verified": True,
        "iss": f"https://{DOMAIN}/",
        "aud": CLIENT_ID,
        "iat": now,
        "exp": now + 3600,
        "nonce": "nonce-1",
    }
    claims.update(overrides)
    return jwt.encode(claims, private_key, algorithm="RS256")


def test_verify_token_accepts_valid_and_rejects_wrong_nonce_audience():
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    verifier = _verifier(jwks_client=_FakeJwks(private_key.public_key()))
    token = _signed_id_token(private_key)
    claims = verifier.verify_token(token, expected_nonce="nonce-1")
    assert claims["sub"] == "google-oauth2|12345"
    with pytest.raises(Auth0Error):
        verifier.verify_token(token, expected_nonce="wrong")
    with pytest.raises(Auth0Error):
        verifier.verify_token(_signed_id_token(private_key, aud="someone-else"))
    with pytest.raises(Auth0Error):
        verifier.verify_token(_signed_id_token(private_key, exp=int(time.time()) - 10))


# --- Unit: /userinfo helper ----------------------------------------------------


class _FakeHttpResponse:
    def __init__(self, payload) -> None:
        self._body = json.dumps(payload).encode("utf-8")

    def read(self, _size: int = -1) -> bytes:
        return self._body

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, *args) -> bool:
        return False


def test_userinfo_claims_parses_and_never_raises(auth0_configured, monkeypatch):
    seen = {}

    def fake_urlopen(req, timeout=0):
        seen["url"] = req.full_url
        seen["auth"] = req.get_header("Authorization")
        seen["timeout"] = timeout
        return _FakeHttpResponse(
            {"sub": "github|1", "email": "u@example.com", "email_verified": True}
        )

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    claims = _auth0_userinfo_claims(settings, "access-token-1")
    assert claims["email_verified"] is True
    assert seen == {
        "url": f"https://{DOMAIN}/userinfo",
        "auth": "Bearer access-token-1",
        "timeout": 15,
    }

    def failing_urlopen(req, timeout=0):
        raise OSError("network down")

    monkeypatch.setattr(urllib.request, "urlopen", failing_urlopen)
    assert _auth0_userinfo_claims(settings, "access-token-1") == {}

    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        lambda req, timeout=0: _FakeHttpResponse(["not", "a", "dict"]),
    )
    assert _auth0_userinfo_claims(settings, "access-token-1") == {}
    assert _auth0_userinfo_claims(settings, "") == {}


# --- Routes (mocked exchange + userinfo, real DB) ------------------------------


async def test_authorize_redirects_to_auth0_with_flow_cookie(
    client: httpx.AsyncClient, auth0_configured
) -> None:
    resp = await client.get(
        "/auth/auth0/github/authorize",
        params={"redirect_to": "http://localhost:5173/auth"},
        follow_redirects=False,
    )
    assert resp.status_code == 303
    location = resp.headers["location"]
    assert location.startswith(f"https://{DOMAIN}/authorize?")
    params = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(location).query))
    assert params["connection"] == "github"
    assert params["redirect_uri"] == CALLBACK
    assert "userapi_auth0_flow=" in resp.headers["set-cookie"]
    assert "HttpOnly" in resp.headers["set-cookie"]


async def test_authorize_rejects_unknown_provider_and_open_redirect(
    client: httpx.AsyncClient, auth0_configured
) -> None:
    resp = await client.get("/auth/auth0/twitter/authorize", follow_redirects=False)
    assert resp.status_code == 404
    resp = await client.get(
        "/auth/auth0/google/authorize",
        params={"redirect_to": "https://evil.example.com/auth"},
        follow_redirects=False,
    )
    assert resp.status_code == 400


async def test_auth0_routes_fail_closed_when_unconfigured(
    client: httpx.AsyncClient, monkeypatch
) -> None:
    monkeypatch.setattr(settings, "auth0_client_id", "")
    monkeypatch.setattr(settings, "auth0_callback_url", "")
    resp = await client.get("/auth/auth0/google/authorize", follow_redirects=False)
    assert resp.status_code == 503
    resp = await client.post("/auth/auth0/session", json={"id_token": "a.b.c"})
    assert resp.status_code == 503
    resp = await client.get("/auth/oauth/providers")
    assert resp.json()["auth0_configured"] is False


async def test_providers_report_auth0_when_configured(
    client: httpx.AsyncClient, auth0_configured
) -> None:
    resp = await client.get("/auth/oauth/providers")
    body = resp.json()
    assert body["auth0_configured"] is True
    assert {p["id"]: p["broker"] for p in body["providers"]} == {
        "google": "auth0",
        "github": "auth0",
    }


async def _authorize(client: httpx.AsyncClient) -> tuple[str, dict[str, str]]:
    resp = await client.get(
        "/auth/auth0/google/authorize",
        params={"redirect_to": "http://localhost:5173/auth"},
        follow_redirects=False,
    )
    assert resp.status_code == 303
    params = dict(
        urllib.parse.parse_qsl(urllib.parse.urlsplit(resp.headers["location"]).query)
    )
    cookie = resp.headers["set-cookie"].split(";", 1)[0]
    name, value = cookie.split("=", 1)
    return params["state"], {name: value}


def _fake_token_urlopen(payload: dict):
    def fake_urlopen(req, timeout=0):
        assert req.full_url == f"https://{DOMAIN}/oauth/token"
        assert timeout == 15
        form = dict(
            urllib.parse.parse_qsl(req.data.decode("utf-8"))
        )
        assert form["grant_type"] == "authorization_code"
        assert form["client_id"] == CLIENT_ID
        assert form["code"] == "auth-code-1"
        assert form["redirect_uri"] == CALLBACK
        assert form["code_verifier"]
        return _FakeHttpResponse(payload)

    return fake_urlopen


async def test_callback_creates_user_sets_session_and_redirects(
    client: httpx.AsyncClient, db_pool, auth0_configured, monkeypatch
) -> None:
    def fake_verify(self, token, *, expected_nonce=""):
        assert token == "fake-id-token"
        assert expected_nonce
        return {
            "sub": "google-oauth2|777",
            "email": "callback@example.com",
            "email_verified": True,
        }

    def no_userinfo(settings_, access_token):  # pragma: no cover
        raise AssertionError("/userinfo must not run for a verified ID token")

    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        _fake_token_urlopen(
            {"id_token": "fake-id-token", "access_token": "fake-access-token"}
        ),
    )
    monkeypatch.setattr(Auth0Verifier, "verify_token", fake_verify)
    monkeypatch.setattr("app.main._auth0_userinfo_claims", no_userinfo)
    state, cookies = await _authorize(client)
    resp = await client.get(
        "/auth/auth0/callback",
        params={"code": "auth-code-1", "state": state},
        cookies=cookies,
        follow_redirects=False,
    )
    assert resp.status_code == 303
    assert resp.headers["location"].startswith(
        "http://localhost:5173/auth?auth0=complete#token="
    )
    set_cookie = ",".join(resp.headers.get_list("set-cookie"))
    assert "userapi_session=" in set_cookie and "HttpOnly" in set_cookie

    row = await db_pool.fetchrow(
        "SELECT id, auth0_sub FROM users WHERE email = $1", "callback@example.com"
    )
    assert row is not None and row["auth0_sub"] == "google-oauth2|777"
    wallet = await db_pool.fetchrow(
        "SELECT app_wallet_address FROM user_wallets WHERE user_id = $1", row["id"]
    )
    assert wallet is not None


async def test_callback_unverified_id_token_falls_back_to_userinfo(
    client: httpx.AsyncClient, db_pool, auth0_configured, monkeypatch
) -> None:
    # The reported failure: the ID token omits email_verified entirely
    # (some Google/GitHub tokens do), but /userinfo is verified.
    def fake_verify(self, token, *, expected_nonce=""):
        assert token == "fake-id-token"
        return {"sub": "github|888", "email": "stale@example.com"}

    def fake_userinfo(settings_, access_token):
        assert access_token == "fake-access-token"
        return {
            "sub": "github|evil",  # must never override the verified sub
            "email": "userinfo@example.com",
            "email_verified": True,
        }

    monkeypatch.setattr(
        urllib.request,
        "urlopen",
        _fake_token_urlopen(
            {"id_token": "fake-id-token", "access_token": "fake-access-token"}
        ),
    )
    monkeypatch.setattr(Auth0Verifier, "verify_token", fake_verify)
    monkeypatch.setattr("app.main._auth0_userinfo_claims", fake_userinfo)
    state, cookies = await _authorize(client)
    resp = await client.get(
        "/auth/auth0/callback",
        params={"code": "auth-code-1", "state": state},
        cookies=cookies,
        follow_redirects=False,
    )
    assert resp.status_code == 303
    assert resp.headers["location"].startswith(
        "http://localhost:5173/auth?auth0=complete#token="
    )
    row = await db_pool.fetchrow(
        "SELECT auth0_sub FROM users WHERE email = $1", "userinfo@example.com"
    )
    assert row is not None and row["auth0_sub"] == "github|888"


async def test_callback_state_mismatch_never_exchanges(
    client: httpx.AsyncClient, auth0_configured, monkeypatch
) -> None:
    def fake_exchange(*args, **kwargs):  # pragma: no cover
        raise AssertionError("exchange must not run on state mismatch")

    monkeypatch.setattr("app.main._auth0_exchange_code_claims", fake_exchange)
    _, cookies = await _authorize(client)
    resp = await client.get(
        "/auth/auth0/callback",
        params={"code": "auth-code-1", "state": "forged-state"},
        cookies=cookies,
        follow_redirects=False,
    )
    assert resp.status_code == 303
    assert resp.headers["location"].endswith("auth0_error=login_failed")


async def test_session_links_existing_email_and_rejects_unverified(
    client: httpx.AsyncClient, db_pool, auth0_configured, monkeypatch
) -> None:
    email = "link-auth0@example.com"
    await db_pool.execute("INSERT INTO users (email) VALUES ($1)", email)
    await db_pool.execute(
        "INSERT INTO users (email) VALUES ($1)", "victim@example.com"
    )

    claims_by_token = {
        "good-token": {
            "sub": "github|4242",
            "email": email,
            "email_verified": True,
        },
        "unverified-token": {
            "sub": "github|9999",
            "email": "victim@example.com",
            "email_verified": False,
        },
        "unverified-new-token": {
            "sub": "github|7777",
            "email": "new-social@example.com",
            "email_verified": False,
        },
        "unverified-db-token": {
            "sub": "auth0|8888",
            "email": "db-new@example.com",
            "email_verified": False,
        },
    }

    def fake_verify(self, token, *, expected_nonce=""):
        if token not in claims_by_token:
            raise Auth0Error("invalid")
        return claims_by_token[token]

    monkeypatch.setattr(Auth0Verifier, "verify_token", fake_verify)
    # /userinfo finds nothing for these tokens: strict behaviour preserved.
    monkeypatch.setattr("app.main._auth0_userinfo_claims", lambda settings_, token: {})

    resp = await client.post("/auth/auth0/session", json={"id_token": "good-token"})
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    me = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200 and me.json()["email"] == email
    row = await db_pool.fetchrow(
        "SELECT auth0_sub FROM users WHERE email = $1", email
    )
    assert row["auth0_sub"] == "github|4242"

    resp = await client.post(
        "/auth/auth0/session", json={"id_token": "unverified-token"}
    )
    assert resp.status_code == 401
    # Social identity with a brand-new email may CREATE an account even when
    # unverified (no existing account with that email to take over)...
    resp = await client.post(
        "/auth/auth0/session", json={"id_token": "unverified-new-token"}
    )
    assert resp.status_code == 200
    # ...but a non-social (database) unverified identity still cannot.
    resp = await client.post(
        "/auth/auth0/session", json={"id_token": "unverified-db-token"}
    )
    assert resp.status_code == 401
    resp = await client.post("/auth/auth0/session", json={"id_token": "bad"})
    assert resp.status_code == 401
    resp = await client.post("/auth/auth0/session", json={})
    assert resp.status_code == 400


async def test_session_unverified_id_token_uses_userinfo_email(
    client: httpx.AsyncClient, db_pool, auth0_configured, monkeypatch
) -> None:
    # ID token omits email_verified; /userinfo (called with the presented
    # token) is verified, and its email wins over the ID token's.
    def fake_verify(self, token, *, expected_nonce=""):
        assert token == "access-token-9"
        return {"sub": "google-oauth2|5555", "email": "stale@example.com"}

    def fake_userinfo(settings_, access_token):
        assert access_token == "access-token-9"
        return {"email": "session-userinfo@example.com", "email_verified": True}

    monkeypatch.setattr(Auth0Verifier, "verify_token", fake_verify)
    monkeypatch.setattr("app.main._auth0_userinfo_claims", fake_userinfo)

    resp = await client.post(
        "/auth/auth0/session", json={"access_token": "access-token-9"}
    )
    assert resp.status_code == 200
    row = await db_pool.fetchrow(
        "SELECT auth0_sub FROM users WHERE email = $1",
        "session-userinfo@example.com",
    )
    assert row is not None and row["auth0_sub"] == "google-oauth2|5555"
