"""
Runtime configuration for integrity-userapi, via pydantic-settings.

Every knob is read from the environment (with `.env` support for local dev).
This package's one architectural rule shows up here too: there is no
`RPC_URL` / `CHAIN_ID` / `DEPLOYMENTS_FILE` setting anywhere in this file --
this service never talks to a chain directly. The only cross-service knob
is `oracle_url`, used exclusively to proxy read-only HTTP calls to
integrity-oracle (e.g. GET /v1/agent/{id}) for `GET /me/agents`.
"""

from __future__ import annotations

import ipaddress
import logging
import secrets
from urllib.parse import parse_qs, urlsplit

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


def _generate_jwt_secret() -> str:
    logger.warning(
        "JWT_SECRET environment variable not set. Generated a random temporary secret. "
        "User sessions will not persist across app restarts!"
    )
    return secrets.token_urlsafe(32)


def _is_loopback_host(host: str) -> bool:
    if host in {"localhost", "host.docker.internal"}:
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _require_tls_url(name: str, value: str, *, allow_insecure: bool = False) -> None:
    """Fail closed on plaintext service URLs outside loopback/docker-host.

    A remote http:// oracle/Supabase URL would send bridge traffic (and, for
    Supabase, the authorize redirect) unencrypted and unauthenticated.
    Private-network deployments that genuinely terminate elsewhere must opt
    in explicitly (ALLOW_INSECURE_ORACLE_URL=1), never silently.
    """
    if not value:
        return
    parts = urlsplit(value)
    host = parts.hostname or ""
    if not host or parts.username or parts.password:
        raise ValueError(f"{name} must be a URL with a host and no embedded credentials")
    if parts.scheme == "https":
        return
    if parts.scheme == "http" and (_is_loopback_host(host) or allow_insecure):
        return
    raise ValueError(
        f"{name} must use https:// outside loopback (got scheme={parts.scheme!r} host={host!r}); "
        "set the explicit ALLOW_INSECURE_* opt-in only for a trusted private network"
    )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- Postgres (user data only -- accounts, api keys, ownership pointers, demo runs) ---
    database_url: str = (
        "postgresql://integrity:integrity_dev_only@localhost:5432/integrity_userapi"
    )

    # --- integrity-oracle, called over HTTP only -- never a direct chain RPC/web3 dep here ---
    oracle_url: str = "http://localhost:8080"
    oracle_timeout_seconds: float = 5.0
    # Explicit opt-ins for plaintext on a trusted private network only.
    allow_insecure_oracle_url: bool = False
    allow_insecure_database_url: bool = False

    # --- JWT auth ---
    jwt_secret: str = Field(default_factory=_generate_jwt_secret)
    jwt_algorithm: str = "HS256"
    jwt_expiry_minutes: int = 60 * 24  # 24h

    @field_validator("cors_origins")
    @classmethod
    def _validate_cors_origins(cls, value: list[str]) -> list[str]:
        # Credentials are allowed (session cookie), so a wildcard origin or a
        # plaintext non-loopback origin must never reach CORSMiddleware.
        for origin in value:
            parts = urlsplit(origin)
            host = parts.hostname or ""
            if origin == "*" or not host or parts.path not in ("", "/") or parts.query or parts.fragment:
                raise ValueError(f"invalid CORS origin: {origin!r}")
            if parts.scheme == "http" and not _is_loopback_host(host):
                raise ValueError(f"CORS origin must use https outside loopback: {origin!r}")
            if parts.scheme not in ("http", "https"):
                raise ValueError(f"CORS origin scheme must be http/https: {origin!r}")
        return value

    @model_validator(mode="after")
    def _validate_secure_transfer_urls(self) -> "Settings":
        _require_tls_url("ORACLE_URL", self.oracle_url, allow_insecure=self.allow_insecure_oracle_url)
        _require_tls_url("BCC_MIDDLEWARE_URL", self.bcc_middleware_url)
        _require_tls_url("CORTEX_URL", self.cortex_url)
        _require_tls_url("SHIELD_BACKEND_URL", self.shield_backend_url)
        _require_tls_url("ORACLE_FALLBACK_URL", self.oracle_fallback_url)
        _require_tls_url("BCC_FALLBACK_URL", self.bcc_fallback_url)
        _require_tls_url("SHIELD_FALLBACK_URL", self.shield_fallback_url)
        _require_tls_url("CORTEX_FALLBACK_URL", self.cortex_fallback_url)
        parts = urlsplit(self.database_url)
        host = parts.hostname or ""
        if parts.scheme not in ("postgresql", "postgres") or not host:
            raise ValueError("DATABASE_URL must be a postgresql:// URL with a host")
        if not _is_loopback_host(host) and not self.allow_insecure_database_url:
            sslmode = (parse_qs(parts.query).get("sslmode") or [""])[0].lower()
            if sslmode not in ("require", "verify-ca", "verify-full"):
                raise ValueError(
                    "DATABASE_URL to a non-loopback host must set sslmode=require "
                    "(or verify-ca/verify-full); set ALLOW_INSECURE_DATABASE_URL=1 "
                    "only for a trusted private network"
                )
        return self

    @model_validator(mode="after")
    def _warn_if_insecure_jwt_secret(self) -> "Settings":
        if "jwt_secret" not in self.model_fields_set:
            logger.warning(
                "JWT_SECRET not provided in environment! "
                "A random secret was generated. This is insecure for production as "
                "restarts will invalidate all active sessions."
            )
        return self

    # --- API keys ---
    # Default AIS trust ceiling stamped onto every newly-issued developer API key.
    # 300 per integrity-dashboard's old "API Key Generation" convention (that
    # section no longer exists in integrity-dashboard/README.md as of this
    # writing -- grepped the whole repo, nothing defines it today -- so this
    # value is carried forward from the task spec as an honestly-documented
    # assumption, not something re-derived from a live source in this repo).
    default_api_key_trust_ceiling: int = 300

    # --- Admin authorization (app/deps.py:get_admin_user_id) ---
    # There is no RBAC/roles table yet, so the strongest available admin gate
    # is an explicit deployment-configured allowlist: a request to an admin
    # bridge route (clinical allowlist, audit ingest) must authenticate as a
    # user (JWT session or that user's developer API key) whose email or user
    # id appears here. Both default EMPTY and empty means nobody is admin --
    # fail closed, never "any authenticated user". Set via ADMIN_USER_EMAILS
    # / ADMIN_USER_IDS as comma-separated values (or a JSON list).
    admin_user_emails: list[str] = []
    admin_user_ids: list[str] = []

    @field_validator("admin_user_emails", "admin_user_ids", mode="before")
    @classmethod
    def _split_csv(cls, value: object) -> object:
        if isinstance(value, str):
            return [part.strip() for part in value.split(",") if part.strip()]
        return value

    # --- Hosted bridge tenants (app/oracle_routes.py) ---
    # The Shield/Cortex snapshots are single-tenant deployment state. The
    # tenant served is deployment configuration, never a hardcoded default
    # and never caller-selected: empty (unset) fails closed with 503 on the
    # tenant-scoped bridge reads. Set SHIELD_TENANT_ID / CORTEX_TENANT_ID in
    # the deployment environment.
    shield_tenant_id: str = ""
    cortex_tenant_id: str = ""

    # --- Render-deployed ecosystem components (read over HTTPS only) ---
    bcc_middleware_url: str = "https://bcc-middleware-nb45.onrender.com"
    bcc_admin_token: str = ""
    cortex_url: str = "https://cortex-managed-pilot.onrender.com"
    cortex_api_key: str = ""
    upstream_timeout_seconds: float = 8.0

    # Optional explicit local/secondary fallback URLs (empty in production so
    # Render remains the sole target unless an operator opts in). Loopback
    # http:// is permitted; remote URLs must use https://.
    oracle_fallback_url: str = ""
    bcc_fallback_url: str = ""
    shield_fallback_url: str = ""
    cortex_fallback_url: str = ""

    # Live Shield control plane for bridge routes the snapshot cannot model
    # (the account fleet projection). Server-side only: the browser never
    # holds the Shield admin token.
    shield_backend_url: str = "https://xibalba-shield.onrender.com"
    shield_admin_token: str = ""
    shield_timeout_seconds: float = 20.0

    # --- App ---
    app_name: str = "integrity-userapi"

    # --- Auth0 Universal Login (shared xibalba-auth0 package) ---
    # The ONLY identity broker: same tenant + shared application credentials
    # as xibalba-shield / super-cortex, Google (google-oauth2) + GitHub
    # connections; agent identity stays did:integrity. Defaults are the
    # shared tenant/application (public identifiers); AUTH0_CLIENT_SECRET is
    # read from the environment by the package at exchange time. The
    # callback URL is this service's own /auth/auth0/callback and must be
    # registered in the Auth0 application's Allowed Callback URLs; without
    # it the Auth0 flow routes fail closed (503). AUTH0_AUDIENCE is optional.
    auth0_domain: str = "dev-17fzdbemoh2eupfy.us.auth0.com"
    auth0_client_id: str = "7uamhKbNtiFU8hJhXjkG21Lmp4g1j9rk"
    auth0_callback_url: str = ""
    auth0_audience: str = ""

    @field_validator("auth0_domain")
    @classmethod
    def _validate_auth0_domain(cls, value: str) -> str:
        domain = value.strip().removeprefix("https://").removeprefix("http://").rstrip("/")
        if domain and any(c in domain for c in "/@:?# "):
            raise ValueError("AUTH0_DOMAIN must be a bare hostname")
        return domain

    @field_validator("auth0_callback_url")
    @classmethod
    def _validate_auth0_callback_url(cls, value: str) -> str:
        # Auth0 redirects the browser (with the authorization code) here:
        # https outside loopback, no embedded credentials.
        _require_tls_url("AUTH0_CALLBACK_URL", value.strip())
        return value.strip()

    # --- CORS ---
    # 4173 is the local Vite preview port and 5173 is `npm run dev`'s default;
    # 5174 is the isolated validation port; 5190 covers an
    # alternate local port already in use elsewhere; 5189 is what
    # integrity-dashboard/playwright.config.ts's webServer boots for the real-backend e2e suite
    # (`npm run test-e2e`) — 127.0.0.1 and localhost are distinct CORS origins even though they
    # resolve to the same host, so both forms of each validation port are listed.
    cors_origins: list[str] = [
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:5190",
        "http://localhost:5192",
        "http://localhost:5189",
        "http://127.0.0.1:5189",
        "http://localhost:5193",
        "http://127.0.0.1:5193",
        "http://localhost:14173",
        "http://127.0.0.1:14173",
        "https://integrity-console-test-d8q0.onrender.com",
    ]


settings = Settings()
