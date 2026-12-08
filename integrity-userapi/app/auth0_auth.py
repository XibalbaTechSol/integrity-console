"""Auth0 ID/Access-token verification and authorization URL generation for integrity-userapi."""

from __future__ import annotations

import logging
from typing import Any
import urllib.parse

import jwt
from jwt.jwks_client import PyJWKClient

logger = logging.getLogger(__name__)


class Auth0Error(RuntimeError):
    """Raised when Auth0 token verification or authorization fails."""


class Auth0Verifier:
    def __init__(
        self,
        domain: str,
        *,
        client_id: str = "",
        audience: str = "",
        jwks_client: PyJWKClient | None = None,
    ) -> None:
        self.domain = domain.strip().removeprefix("https://").removeprefix("http://").rstrip("/")
        self.client_id = client_id.strip()
        self.audience = audience.strip() or None
        self.configured = bool(self.domain and self.client_id)
        self.issuer = f"https://{self.domain}/" if self.domain else ""
        self.expected_audience = self.client_id or self.audience
        self.jwks_url = f"{self.issuer}.well-known/jwks.json" if self.issuer else ""
        self._jwks_client = jwks_client or (PyJWKClient(self.jwks_url, timeout=10) if self.jwks_url else None)

    def get_authorization_url(
        self,
        provider: str = "google",
        redirect_to: str = "",
        nonce: str = "integrity_auth0_nonce",
    ) -> str:
        if not self.configured:
            raise Auth0Error("Auth0 domain and client_id must be configured")
        provider_norm = provider.strip().lower()
        params: dict[str, str] = {
            "client_id": self.client_id,
            "response_type": "token id_token",
            "redirect_uri": redirect_to.strip(),
            "scope": "openid profile email",
            "nonce": nonce,
        }
        if provider_norm == "google":
            params["connection"] = "google-oauth2"
        elif provider_norm == "github":
            params["connection"] = "github"
        return f"https://{self.domain}/authorize?{urllib.parse.urlencode(params)}"

    def verify(self, token: str) -> dict[str, Any]:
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
            if self.expected_audience:
                decode_options["require"].append("aud")
                decode_kwargs["audience"] = self.expected_audience
            else:
                decode_options["verify_aud"] = False

            return jwt.decode(cleaned, signing_key.key, **decode_kwargs)
        except Exception as exc:
            logger.warning("Auth0 JWT verification failed: %s", exc)
            raise Auth0Error(f"Invalid or expired Auth0 token: {exc}") from exc
