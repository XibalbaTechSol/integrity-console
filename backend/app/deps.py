"""FastAPI dependency wiring: DB pool access, JWT bearer auth, and developer
API key auth.

Two credential types authenticate a request here, both resolving to the same
thing (a `user_id`): a JWT bearer token (`get_current_token` /
`get_current_user_id`, short-lived, issued at login/register, revocable via
`jti`) and a developer API key (`X-API-Key` header, long-lived, issued via
`POST /api-keys`, revocable via `api_keys.revoked_at`). `get_current_user_id`
is the single dependency nearly every route uses; it accepts either
credential so callers don't need two code paths per route.
"""

from __future__ import annotations

from uuid import UUID

import asyncpg
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, settings as default_settings
from app.security import DecodedToken, SESSION_COOKIE_NAME, TokenError, decode_access_token, hash_api_key

_bearer_scheme = HTTPBearer(auto_error=False)


def _bearer_token(credentials: HTTPAuthorizationCredentials | None, request: Request) -> str | None:
    """Prefer an explicit Authorization header (API clients, CLI); fall back to the
    HttpOnly session cookie (the dashboard and every other browser-based client)."""
    if credentials is not None:
        return credentials.credentials
    return request.cookies.get(SESSION_COOKIE_NAME)


def get_settings() -> Settings:
    return default_settings


async def get_pool(request: Request) -> asyncpg.Pool:
    return request.app.state.pool


async def get_current_token(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    settings: Settings = Depends(get_settings),
    pool: asyncpg.Pool = Depends(get_pool),
) -> DecodedToken:
    """Decodes + validates the bearer JWT (from an Authorization header or the HttpOnly
    session cookie -- see `_bearer_token`): signature, expiry, not-revoked, and that the
    user it names still exists. Used directly by routes (like logout) that need the
    token's own `jti`, not just the user it names."""
    token = _bearer_token(credentials, request)
    if token is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="missing bearer token")
    try:
        decoded = decode_access_token(token, settings)
    except TokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"invalid token: {exc}") from exc

    revoked = await pool.fetchrow("SELECT 1 FROM revoked_tokens WHERE jti = $1", UUID(decoded.jti))
    if revoked is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="token has been revoked")

    row = await pool.fetchrow("SELECT id FROM users WHERE id = $1", decoded.user_id)
    if row is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="user no longer exists")
    return decoded


async def get_current_user_id(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    api_key: str | None = Header(default=None, alias="X-API-Key"),
    settings: Settings = Depends(get_settings),
    pool: asyncpg.Pool = Depends(get_pool),
) -> str:
    if _bearer_token(credentials, request) is not None:
        decoded = await get_current_token(request, credentials, settings, pool)
        return decoded.user_id

    if api_key is not None:
        row = await pool.fetchrow(
            "SELECT user_id FROM api_keys WHERE key_hash = $1 AND revoked_at IS NULL",
            hash_api_key(api_key),
        )
        if row is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid or revoked api key")
        return str(row["user_id"])

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="missing bearer token or api key")


async def get_admin_user_id(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    api_key: str | None = Header(default=None, alias="X-API-Key"),
    settings: Settings = Depends(get_settings),
    pool: asyncpg.Pool = Depends(get_pool),
) -> str:
    """Strongest available authorization for admin bridge routes.

    There is no RBAC/roles table yet, so admin = an authenticated identity
    (JWT session cookie/Bearer, or a developer API key owned by that user --
    the same two credentials `get_current_user_id` accepts, which keeps
    machine callers like audit ingest working) whose user id or email is on
    the deployment-configured allowlist (`ADMIN_USER_IDS` /
    `ADMIN_USER_EMAILS`, see app/config.py). The allowlist defaults empty
    and empty means NOBODY is admin: fail closed with 403, never fall back
    to "any authenticated user". Unauthenticated requests still get 401
    from `get_current_user_id` first.
    """
    user_id = await get_current_user_id(request, credentials, api_key, settings, pool)
    allowed_ids = {value.strip() for value in settings.admin_user_ids if value.strip()}
    allowed_emails = {value.strip().lower() for value in settings.admin_user_emails if value.strip()}
    if user_id in allowed_ids:
        return user_id
    if allowed_emails:
        try:
            row = await pool.fetchrow("SELECT email FROM users WHERE id = $1", UUID(user_id))
        except (ValueError, asyncpg.PostgresError):
            row = None
        if row is not None and str(row["email"]).lower() in allowed_emails:
            return user_id
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="admin authorization required")
