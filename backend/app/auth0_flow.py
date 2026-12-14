"""Auth0 flow-cookie glue for integrity-userapi.

The verifier itself (authorize URL, code exchange, JWKS verification,
logout URL) is the shared ``xibalba_auth0`` package — the one Auth0
implementation for every Xibalba UI. This module only carries the
server-side flow state between /authorize and /callback: state, nonce,
PKCE verifier, provider, and post-login redirect travel in a short-lived
encrypted cookie, so no server-side flow store is needed and the PKCE
verifier is never exposed to the browser in readable form.
"""
from __future__ import annotations

import base64
import hashlib
import json
import secrets
import time
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from xibalba_auth0 import Auth0Error

FLOW_COOKIE_NAME = "userapi_auth0_flow"
FLOW_TTL_SECONDS = 600


def pkce_pair() -> tuple[str, str]:
    """Return (code_verifier, S256 code_challenge)."""
    verifier = secrets.token_urlsafe(48)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def _flow_fernet(jwt_secret: str) -> Fernet:
    key = base64.urlsafe_b64encode(
        hashlib.sha256(f"auth0-flow:{jwt_secret}".encode()).digest()
    )
    return Fernet(key)


def encode_flow_cookie(flow: dict[str, Any], *, jwt_secret: str) -> str:
    payload = {**flow, "exp": int(time.time()) + FLOW_TTL_SECONDS}
    return _flow_fernet(jwt_secret).encrypt(json.dumps(payload).encode()).decode()


def decode_flow_cookie(value: str | None, *, jwt_secret: str) -> dict[str, Any]:
    """Decrypt + expiry-check the flow cookie, or raise Auth0Error."""
    if not value:
        raise Auth0Error("missing Auth0 flow cookie (login must start at /auth/auth0/{provider}/authorize)")
    try:
        raw = _flow_fernet(jwt_secret).decrypt(value.encode(), ttl=FLOW_TTL_SECONDS)
        flow = json.loads(raw)
    except (InvalidToken, ValueError) as exc:
        raise Auth0Error("invalid or expired Auth0 flow cookie") from exc
    if not isinstance(flow, dict) or int(flow.get("exp") or 0) < int(time.time()):
        raise Auth0Error("invalid or expired Auth0 flow cookie")
    return flow


def flow_cookie_header(value: str, *, max_age: int, secure: bool) -> str:
    """Serialize the flow cookie. ``SameSite=Lax`` (not Strict) is required:
    Auth0 returns the browser to /auth/auth0/callback via a cross-site
    top-level GET, and Strict would withhold the cookie on exactly that
    request. Path-scoped to the Auth0 routes so it rides nowhere else."""
    parts = [
        f"{FLOW_COOKIE_NAME}={value}",
        "Path=/auth/auth0",
        "HttpOnly",
        "SameSite=Lax",
        f"Max-Age={max_age}",
    ]
    if secure:
        parts.append("Secure")
    return "; ".join(parts)
