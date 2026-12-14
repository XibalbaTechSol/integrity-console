"""Session flow: Auth0-provisioned users, /me requires a valid token,
logout revokes it. All against the real FastAPI app + real Postgres via
the `client` fixture (conftest.py). Human identity is Auth0-only; tests
provision users the way the Auth0 callback does (direct oauth identity row
+ local session JWT)."""

from __future__ import annotations

import httpx

from app.config import settings as default_settings
from app.security import create_access_token

EMAIL = "alice@example.com"


async def _issue_token(db_pool, email: str = EMAIL) -> str:
    row = await db_pool.fetchrow(
        "INSERT INTO users (email, auth0_sub) VALUES ($1, $2) RETURNING id",
        email, f"auth0|test-{email}",
    )
    return create_access_token(user_id=str(row["id"]), settings=default_settings)


async def test_me_requires_bearer_token(client: httpx.AsyncClient) -> None:
    resp = await client.get("/me")
    assert resp.status_code == 401


async def test_me_rejects_garbage_token(client: httpx.AsyncClient) -> None:
    resp = await client.get("/me", headers={"Authorization": "Bearer not-a-real-jwt"})
    assert resp.status_code == 401


async def test_me_returns_the_right_user(client: httpx.AsyncClient, db_pool) -> None:
    token = await _issue_token(db_pool)

    resp = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["email"] == EMAIL
    assert "id" in body and "created_at" in body


async def test_me_rejects_token_for_deleted_user(client: httpx.AsyncClient, db_pool) -> None:
    token = await _issue_token(db_pool)

    me_resp = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    user_id = me_resp.json()["id"]

    await db_pool.execute("DELETE FROM users WHERE id = $1", user_id)

    resp = await client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401


async def test_logout_revokes_the_token_immediately(client: httpx.AsyncClient, db_pool) -> None:
    token = await _issue_token(db_pool)
    headers = {"Authorization": f"Bearer {token}"}

    still_valid = await client.get("/me", headers=headers)
    assert still_valid.status_code == 200

    logout_resp = await client.post("/auth/logout", headers=headers)
    assert logout_resp.status_code == 204

    after_logout = await client.get("/me", headers=headers)
    assert after_logout.status_code == 401


async def test_logout_only_revokes_the_presented_token_not_others(client: httpx.AsyncClient, db_pool) -> None:
    token_a = await _issue_token(db_pool)
    user_id = await db_pool.fetchval("SELECT id FROM users WHERE email = $1", EMAIL)
    token_b = create_access_token(user_id=str(user_id), settings=default_settings)
    assert token_a != token_b  # distinct jti per issuance, even for the same user

    await client.post("/auth/logout", headers={"Authorization": f"Bearer {token_a}"})

    resp_a = await client.get("/me", headers={"Authorization": f"Bearer {token_a}"})
    assert resp_a.status_code == 401

    resp_b = await client.get("/me", headers={"Authorization": f"Bearer {token_b}"})
    assert resp_b.status_code == 200


async def test_logout_requires_a_valid_token(client: httpx.AsyncClient) -> None:
    resp = await client.post("/auth/logout")
    assert resp.status_code == 401


async def test_oauth_providers(client: httpx.AsyncClient) -> None:
    # Auth0 is the only broker; with no AUTH0_CALLBACK_URL configured in the
    # test env the flow is unconfigured and no providers are advertised
    # (the configured case is covered in test_auth0.py).
    resp = await client.get("/auth/oauth/providers")
    assert resp.status_code == 200
    data = resp.json()
    assert data["providers"] == []
    assert data["auth0_configured"] is False


async def test_deleted_password_and_supabase_routes_are_gone(client: httpx.AsyncClient) -> None:
    for path in ("/auth/register", "/auth/login", "/auth/google", "/auth/supabase"):
        resp = await client.post(path, json={})
        assert resp.status_code == 404, path
    resp = await client.get("/auth/oauth/google/authorize", follow_redirects=False)
    assert resp.status_code == 404
