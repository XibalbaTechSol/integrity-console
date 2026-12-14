"""Auth0 Universal Login (authorization-code + PKCE) for integrity-userapi.

Mirrors the unified-identity pattern already shipped in xibalba-shield
(``shield/backend/auth0_auth.py``) and super-cortex
(``super_cortex/auth0_auth.py``): same tenant, same
``SUPPORTED_PROVIDERS`` and the same Auth0 connection names
(``google-oauth2`` / ``github``). Like super-cortex (and unlike Shield's
older implicit flow) this uses authorization-code + PKCE with a server
callback, so no ID/access token ever lands in a URL fragment.

The console keeps its own session model: a verified Auth0 identity is
exchanged for the same local JWT + HttpOnly cookie that password,
Google-direct, and Supabase sign-in already mint (see ``app/main.py``).
Auth0 is an additional identity provider alongside those, not a
replacement, and agent identity (``did:integrity``) is untouched.

Configuration is environment-only (see ``app/config.py``):
``AUTH0_DOMAIN`` / ``AUTH0_CLIENT_ID`` / ``AUTH0_CLIENT_SECRET`` /
``AUTH0_CALLBACK_URL`` (+ optional ``AUTH0_AUDIENCE``). With no client id
or callback configured the verifier is ``configured == False`` and the
routes fail closed with 503 -- there is deliberately no hardcoded client
id fallback here, so a deployment that has not opted in cannot silently
start brokering logins through someone else's Auth0 application.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
import urllib.parse
from typing import Any

import httpx
import jwt
from cryptography.fernet import Fernet, InvalidToken
from jwt.jwks_client import PyJWKClient

logger = logging.getLogger(__name__)

DEFAULT_AUTH0_DOMAIN = "dev-xibalba-solutions.us.auth0.com"
SUPPORTED_PROVIDERS = ("google", "github", "auth0")
# Auth0 connection names for the social providers; "auth0" means Universal
# Login's own screen (no connection pin), matching Shield/Cortex.
PROVIDER_CONNECTIONS = {"google": "google-oauth2", "github": "github"}

# Short-lived, single-purpose cookie carrying the in-flight OAuth flow
# (state/nonce/PKCE verifier/post-login redirect) between /authorize and
# /callback. Encrypted with a key derived from JWT_SECRET, so the PKCE
# verifier is never exposed to the browser in readable form and no
# server-side flow store (or single-instance assumption) is needed.
FLOW_COOKIE_NAME = "userapi_auth0_flow"
FLOW_TTL_SECONDS = 600


class Auth0Error(RuntimeError):
    """Raised when Auth0 token verification or authorization fails."""


def pkce_pair() -> tuple[str, str]:
    """Return (code_verifier, S256 code_challenge)."""
    verifier = secrets.token_urlsafe(48)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


class Auth0Verifier:
    def __init__(
        self,
        domain: str | None = None,
        *,
        client_id: str = "",
        client_secret: str = "",
        callback_url: str = "",
        audience: str = "",
        jwks_client: PyJWKClient | None = None,
    ) -> None:
        raw_domain = DEFAULT_AUTH0_DOMAIN if domain is None else domain
        self.domain = (
            raw_domain.strip()
            .removeprefix("https://")
            .removeprefix("http://")
            .rstrip("/")
        )
        if self.domain and any(c in self.domain for c in "/@:?# "):
            raise ValueError("Auth0 domain must be a bare hostname")
        self.client_id = client_id.strip()
        self.client_secret = client_secret.strip()
        self.callback_url = callback_url.strip()
        self.audience = audience.strip() or None
        # The authorize/callback flow additionally needs the callback URL;
        # plain ID-token verification (POST /auth/auth0/session) does not.
        self.configured = bool(self.domain and self.client_id)
        self.flow_configured = bool(self.configured and self.callback_url)
        self.issuer = f"https://{self.domain}/" if self.domain else ""
        allowed_audiences = [self.client_id]
        if self.audience and self.audience not in allowed_audiences:
            allowed_audiences.append(self.audience)
        if self.issuer:
            userinfo_aud = f"{self.issuer}userinfo"
            if userinfo_aud not in allowed_audiences:
                allowed_audiences.append(userinfo_aud)
        self.expected_audiences = [a for a in allowed_audiences if a]
        self.jwks_url = f"{self.issuer}.well-known/jwks.json" if self.issuer else ""
        self._jwks_client = jwks_client or (
            PyJWKClient(self.jwks_url, timeout=10) if self.jwks_url else None
        )

    def get_authorization_url(
        self,
        provider: str = "google",
        *,
        nonce: str,
        state: str,
        code_challenge: str,
    ) -> str:
        """Authorization-code + PKCE URL for Universal Login.

        ``redirect_uri`` is always the configured server callback
        (``AUTH0_CALLBACK_URL``), which must be in the Auth0 application's
        Allowed Callback URLs. The post-login console redirect travels in
        the encrypted flow cookie, never as an Auth0 parameter, so it
        cannot be tampered with in the authorize URL.
        """
        if not self.flow_configured:
            raise Auth0Error(
                "Auth0 is not configured (AUTH0_DOMAIN, AUTH0_CLIENT_ID and "
                "AUTH0_CALLBACK_URL are required)"
            )
        if not state or not nonce or not code_challenge:
            raise Auth0Error("Auth0 authorization requires state, nonce and PKCE challenge")
        provider_norm = provider.strip().lower()
        if provider_norm not in SUPPORTED_PROVIDERS:
            raise Auth0Error(f"Unsupported Auth0 provider: {provider}")
        params: dict[str, str] = {
            "client_id": self.client_id,
            "response_type": "code",
            "redirect_uri": self.callback_url,
            "scope": "openid profile email",
            "nonce": nonce,
            "state": state,
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
        }
        if self.audience:
            params["audience"] = self.audience
        connection = PROVIDER_CONNECTIONS.get(provider_norm)
        if connection:
            params["connection"] = connection
        return f"https://{self.domain}/authorize?{urllib.parse.urlencode(params)}"

    def get_logout_url(self, return_to: str) -> str:
        """Auth0 hosted logout URL; ``return_to`` must be in the Auth0
        application's Allowed Logout URLs (validated by the caller)."""
        if not self.configured:
            raise Auth0Error("Auth0 is not configured")
        params = {"client_id": self.client_id, "returnTo": return_to}
        return f"https://{self.domain}/v2/logout?{urllib.parse.urlencode(params)}"

    async def exchange_code(
        self,
        code: str,
        *,
        code_verifier: str,
        expected_nonce: str = "",
    ) -> dict[str, Any]:
        """Exchange an authorization code at Auth0's token endpoint and
        return verified ID-token claims (nonce checked when expected)."""
        if not self.flow_configured:
            raise Auth0Error("Auth0 is not configured")
        data: dict[str, str] = {
            "grant_type": "authorization_code",
            "client_id": self.client_id,
            "code": code,
            "redirect_uri": self.callback_url,
            "code_verifier": code_verifier,
        }
        if self.client_secret:
            data["client_secret"] = self.client_secret
        try:
            async with httpx.AsyncClient(
                timeout=15.0, verify=True, follow_redirects=False
            ) as client:
                resp = await client.post(
                    f"https://{self.domain}/oauth/token",
                    data=data,
                    headers={"Accept": "application/json"},
                )
        except httpx.HTTPError as exc:
            raise Auth0Error(f"Auth0 code exchange failed: {exc}") from exc
        if resp.status_code != 200:
            # Never echo Auth0's error body (or the code) back to callers/logs.
            raise Auth0Error(f"Auth0 code exchange failed (HTTP {resp.status_code})")
        try:
            payload = resp.json()
        except ValueError as exc:
            raise Auth0Error("Auth0 code exchange returned invalid JSON") from exc
        id_token = str(payload.get("id_token") or "")
        if not id_token:
            raise Auth0Error("Auth0 code exchange returned no id_token")
        return self.verify_token(id_token, expected_nonce=expected_nonce)

    def verify_token(self, token: str, *, expected_nonce: str = "") -> dict[str, Any]:
        if not self.configured or self._jwks_client is None:
            raise Auth0Error("Auth0 is not configured")
        cleaned = token.strip()
        if not cleaned:
            raise Auth0Error("Missing access or ID token")
        if len(cleaned) > 16384:
            raise Auth0Error("Auth0 token exceeds maximum allowed size")
        try:
            signing_key = self._jwks_client.get_signing_key_from_jwt(cleaned)
            decode_options: dict[str, Any] = {"require": ["exp", "iat", "sub", "iss"]}
            decode_kwargs: dict[str, Any] = {
                "algorithms": ["RS256"],
                "issuer": self.issuer,
                "options": decode_options,
            }
            if self.expected_audiences:
                decode_options["require"].append("aud")
                decode_kwargs["audience"] = self.expected_audiences
            else:
                decode_options["verify_aud"] = False
            claims = jwt.decode(cleaned, signing_key.key, **decode_kwargs)
        except Auth0Error:
            raise
        except Exception as exc:
            logger.warning("Auth0 JWT verification failed: %s", exc)
            raise Auth0Error(f"Invalid or expired Auth0 token: {exc}") from exc
        if expected_nonce:
            presented = str(claims.get("nonce") or "")
            if not presented or not hmac.compare_digest(presented, expected_nonce):
                raise Auth0Error("Auth0 ID token nonce mismatch")
        return claims


# --- Encrypted flow cookie ---------------------------------------------------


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
