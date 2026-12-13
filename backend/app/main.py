"""
integrity-userapi -- user accounts, developer API keys, agent ownership
pointers, and per-user demo run history for the Integrity Protocol.

Hard boundary (see README.md): this service NEVER calls a smart contract or
a chain RPC directly. The only outbound integration is `app/oracle_client.py`,
a plain HTTP client that fans out to integrity-oracle for anything
protocol/agent-related. Nothing here imports web3/alloy, and `user_agents`
stores only a DID pointer, never a cache of full agent state.
"""

from __future__ import annotations

import asyncio
import secrets
from urllib.parse import urlencode, urlsplit
from uuid import UUID

import asyncpg
import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from fastapi.middleware.cors import CORSMiddleware

from app import db, oracle_client, oracle_routes
from app.auth0_auth import (
    FLOW_COOKIE_NAME,
    FLOW_TTL_SECONDS,
    SUPPORTED_PROVIDERS as AUTH0_SUPPORTED_PROVIDERS,
    Auth0Error,
    Auth0Verifier,
    decode_flow_cookie,
    encode_flow_cookie,
    flow_cookie_header,
    pkce_pair,
)
from app.config import Settings, settings as default_settings
from app.deps import get_current_token, get_current_user_id, get_pool, get_settings
from app.login_limiter import LoginRateLimiter
from app.supabase_auth import SupabaseAuthVerifier
from app.schemas import (
    AddAgentRequest,
    ApiKeyCreateResponse,
    Auth0AuthRequest,
    ApiKeyResponse,
    DemoRunResponse,
    DemoRunUpdateRequest,
    GoogleAuthRequest,
    LoginRequest,
    OAuthProvidersResponse,
    OwnedAgentResponse,
    PolicyActivationRequest,
    PolicyPackCreateRequest,
    PolicyPackResponse,
    PolicyRevisionCreateRequest,
    PolicyRevisionResponse,
    RegisterRequest,
    SupabaseAuthRequest,
    TokenResponse,
    TransferRequest,
    TransferResponse,
    UserResponse,
    WalletResponse,
)
from app.security import (
    DecodedToken,
    create_access_token,
    generate_api_key,
    hash_password,
    session_cookie_header,
    verify_password,
)

app = FastAPI(title="integrity-userapi", version="0.1.0")
app.include_router(oracle_routes.router)

# integrity-dashboard (the browser dashboard, task #21) is a cross-origin caller by
# construction -- it's served by Vite on its own port (5173 dev / 5190 e2e),
# never the same origin as this API. To ensure security, CORS origins are explicitly
# restricted to trusted frontend domains instead of using a wildcard '*'.
app.add_middleware(
    CORSMiddleware,
    allow_origins=default_settings.cors_origins,
    # HttpOnly session cookies (see app/security.py's session_cookie_header) require this:
    # a fetch() from the dashboard only sends/receives the cookie with credentials: 'include',
    # which the browser refuses unless CORS explicitly allows credentials for the exact
    # origin (cors_origins is already an explicit list, never '*', which credentials mode
    # disallows anyway).
    allow_credentials=True,
    # Explicit lists, not "*": with credentialed requests a wildcard method/
    # header allowlist reflects whatever a caller asks for.
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)


@app.middleware("http")
async def _security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    if request.url.path not in ("/docs", "/redoc", "/openapi.json"):
        response.headers.setdefault(
            "Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'"
        )
    # Auth responses carry tokens (body + Set-Cookie); never let a shared
    # cache or the browser disk cache retain them.
    if request.url.path.startswith("/auth/"):
        response.headers["Cache-Control"] = "no-store"
    forwarded_proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip()
    if request.url.scheme == "https" or forwarded_proto == "https":
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )
    return response

# Process-local state, same accepted single-process tradeoff as
# bcc_middleware's AgentCircuitBreaker (see app/login_limiter.py docstring).
login_rate_limiter = LoginRateLimiter(
    failure_threshold=default_settings.login_failure_threshold,
    lockout_duration_seconds=default_settings.login_lockout_duration_seconds,
)


@app.on_event("startup")
async def _startup() -> None:
    # Skipped when a test harness has already attached a pool to app.state
    # (httpx's ASGITransport does not run lifespan events by default, so
    # tests set app.state.pool themselves before constructing the client --
    # see tests/conftest.py). Real deployments (uvicorn) always hit this.
    if getattr(app.state, "pool", None) is not None:
        return
    app.state.pool = await db.create_pool(default_settings.database_url)
    await db.run_migrations(app.state.pool)


@app.on_event("shutdown")
async def _shutdown() -> None:
    pool = getattr(app.state, "pool", None)
    if pool is not None:
        await pool.close()


@app.get("/health")
async def health() -> dict:
    return {"status": "online", "service": "integrity-userapi"}


# --- Auth -------------------------------------------------------------------


@app.post(
    "/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED
)
async def register(
    body: RegisterRequest,
    response: Response,
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    existing = await pool.fetchrow("SELECT id FROM users WHERE email = $1", body.email)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="email already registered"
        )

    hashed = hash_password(body.password)
    row = await pool.fetchrow(
        "INSERT INTO users (email, hashed_password) VALUES ($1, $2) RETURNING id",
        body.email,
        hashed,
    )
    token = create_access_token(user_id=str(row["id"]), settings=settings)
    # Same JWT as the response body, also set as an HttpOnly cookie -- see
    # app/security.py's session_cookie_header. The dashboard (and any other browser
    # client) authenticates via the cookie going forward; the body's access_token
    # remains for non-browser clients (CLI, API-key-style bearer use).
    response.headers.append("Set-Cookie", session_cookie_header(token, max_age=settings.jwt_expiry_minutes * 60))
    return TokenResponse(access_token=token)


@app.post("/auth/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    response: Response,
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    if login_rate_limiter.is_locked_out(body.email):
        remaining = int(login_rate_limiter.lockout_remaining_seconds(body.email))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"too many failed login attempts, try again in {remaining}s",
            headers={"Retry-After": str(remaining)},
        )

    row = await pool.fetchrow(
        "SELECT id, hashed_password FROM users WHERE email = $1", body.email
    )
    if row is None or not verify_password(body.password, row["hashed_password"]):
        login_rate_limiter.record_failure(body.email)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid email or password"
        )

    login_rate_limiter.record_success(body.email)
    token = create_access_token(user_id=str(row["id"]), settings=settings)
    response.headers.append("Set-Cookie", session_cookie_header(token, max_age=settings.jwt_expiry_minutes * 60))
    return TokenResponse(access_token=token)



async def _verify_google_credential(body: GoogleAuthRequest, settings: Settings) -> tuple[str, str]:
    """
    Verifies a Google credential (either ID token or authorization code).
    Returns (google_sub, email).
    """
    if body.id_token:
        async with httpx.AsyncClient(timeout=10.0, verify=True, follow_redirects=False) as client:
            # POST form body, never a query string: URLs are written to
            # proxy/access logs, which would persist the ID token.
            resp = await client.post(
                "https://oauth2.googleapis.com/tokeninfo",
                data={"id_token": body.id_token},
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid Google ID token",
                )
            data = resp.json()

        aud = data.get("aud")
        allowed_auds = {cid.strip() for cid in settings.google_client_id.split(",") if cid.strip()}
        if allowed_auds and aud not in allowed_auds:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google ID token audience mismatch",
            )

        sub = data.get("sub")
        email = data.get("email")
        email_verified = data.get("email_verified")
        if not sub or not email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google token missing user identity",
            )
        if email_verified not in (True, "true", "True", 1):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google email not verified",
            )
        return str(sub), str(email).strip().lower()

    elif body.code:
        if not settings.google_client_secret:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Google client secret not configured on server",
            )
        token_data: dict[str, str] = {
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "code": body.code,
            "grant_type": "authorization_code",
            "redirect_uri": body.redirect_uri or "postmessage",
        }
        if body.code_verifier:
            token_data["code_verifier"] = body.code_verifier

        async with httpx.AsyncClient(timeout=15.0, verify=True, follow_redirects=False) as client:
            resp = await client.post("https://oauth2.googleapis.com/token", data=token_data)
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Google token exchange failed",
                )
            tokens = resp.json()
            access_token = tokens.get("access_token")
            if not access_token:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="No access token returned from Google",
                )
            user_resp = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if user_resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Failed to retrieve Google user profile",
                )
            user_data = user_resp.json()

        sub = user_data.get("sub")
        email = user_data.get("email")
        email_verified = user_data.get("email_verified")
        if not sub or not email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google profile missing user identity",
            )
        if email_verified not in (True, "true", "True", 1):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google email not verified",
            )
        return str(sub), str(email).strip().lower()

    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either id_token or code must be provided",
        )


@app.post("/auth/google", response_model=TokenResponse)
async def google_auth(
    body: GoogleAuthRequest,
    response: Response,
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    google_sub, email = await _verify_google_credential(body, settings)

    # 1. Match by existing google_id
    row = await pool.fetchrow(
        "SELECT id, email FROM users WHERE google_id = $1", google_sub
    )

    if row is None:
        # 2. Match by email (link existing registered account)
        row = await pool.fetchrow(
            "SELECT id, email, google_id FROM users WHERE email = $1", email
        )
        if row is not None:
            await pool.execute(
                "UPDATE users SET google_id = $1 WHERE id = $2", google_sub, row["id"]
            )
        else:
            # 3. Create new user without password
            row = await pool.fetchrow(
                "INSERT INTO users (email, google_id) VALUES ($1, $2) RETURNING id",
                email,
                google_sub,
            )
            # Auto-provision app custodial wallet with dev faucet
            app_wallet_address = "0x" + secrets.token_hex(20)
            await pool.execute(
                """
                INSERT INTO user_wallets (user_id, app_wallet_address, itk_balance_wei)
                VALUES ($1, $2, $3)
                ON CONFLICT (user_id) DO NOTHING
                """,
                row["id"],
                app_wallet_address,
                _DEV_FAUCET_WEI,
            )

    token = create_access_token(user_id=str(row["id"]), settings=settings)
    response.headers.append("Set-Cookie", session_cookie_header(token, max_age=settings.jwt_expiry_minutes * 60))
    return TokenResponse(access_token=token)


@app.get("/auth/oauth/providers", response_model=OAuthProvidersResponse)
async def oauth_providers(settings: Settings = Depends(get_settings)) -> OAuthProvidersResponse:
    # Auth0 is the preferred broker when configured (unified identity with
    # Shield/Cortex); Supabase social remains the fallback and its routes
    # stay live either way.
    verifier = _auth0_verifier(settings)
    if verifier.flow_configured:
        return OAuthProvidersResponse(
            providers=[
                {"id": "google", "name": "Google", "broker": "auth0"},
                {"id": "github", "name": "GitHub", "broker": "auth0"},
            ],
            auth0_configured=True,
        )
    providers = []
    if settings.supabase_url:
        providers.extend([
            {"id": "google", "name": "Google", "broker": "supabase"},
            {"id": "github", "name": "GitHub", "broker": "supabase"},
        ])
    return OAuthProvidersResponse(providers=providers, auth0_configured=False)


@app.get("/auth/oauth/{provider}/authorize")
async def oauth_authorize(
    provider: str,
    redirect_to: str | None = None,
    settings: Settings = Depends(get_settings),
):
    provider_name = provider.lower()
    if provider_name not in {"google", "github"}:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unsupported OAuth provider: {provider}",
        )
    target_redirect = redirect_to or "https://integrity-console-test.onrender.com/auth"
    # Open-redirect guard: the post-OAuth landing must be on an origin this
    # deployment already trusts for credentialed CORS (the console), and
    # Supabase must be https (enforced in config; re-checked here so a
    # mutated settings object cannot downgrade it).
    redirect_parts = urlsplit(target_redirect)
    redirect_origin = f"{redirect_parts.scheme}://{redirect_parts.netloc}"
    if redirect_origin not in settings.cors_origins or redirect_parts.username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="redirect_to origin is not an allowed console origin",
        )
    if urlsplit(settings.supabase_url).scheme != "https" and "localhost" not in settings.supabase_url:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Supabase URL must use https")
    query = urlencode({"provider": provider_name, "redirect_to": target_redirect})
    auth_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/authorize?{query}"
    return RedirectResponse(auth_url, status_code=status.HTTP_303_SEE_OTHER)


@app.post("/auth/supabase", response_model=TokenResponse)
async def supabase_auth(
    body: SupabaseAuthRequest,
    response: Response,
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    try:
        verifier = SupabaseAuthVerifier(settings.supabase_url, audience=settings.supabase_jwt_audience)
        claims = verifier.verify(body.access_token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Supabase access token is invalid: {exc}",
        ) from exc

    email = claims.get("email")
    if not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Supabase token does not contain an email claim",
        )
    normalized_email = str(email).strip().lower()

    # 1. Match by email
    row = await pool.fetchrow(
        "SELECT id, email FROM users WHERE email = $1", normalized_email
    )

    if row is None:
        # 2. Create new user without password
        row = await pool.fetchrow(
            "INSERT INTO users (email) VALUES ($1) RETURNING id",
            normalized_email,
        )
        # Auto-provision app custodial wallet with dev faucet
        app_wallet_address = "0x" + secrets.token_hex(20)
        await pool.execute(
            """
            INSERT INTO user_wallets (user_id, app_wallet_address, itk_balance_wei)
            VALUES ($1, $2, $3)
            ON CONFLICT (user_id) DO NOTHING
            """,
            row["id"],
            app_wallet_address,
            _DEV_FAUCET_WEI,
        )

    token = create_access_token(user_id=str(row["id"]), settings=settings)
    response.headers.append("Set-Cookie", session_cookie_header(token, max_age=settings.jwt_expiry_minutes * 60))
    return TokenResponse(access_token=token)


# --- Auth0 Universal Login ---------------------------------------------------
#
# Unified human identity with xibalba-shield / super-cortex (same tenant,
# Google + GitHub connections), alongside -- not replacing -- the password,
# Google-direct, and Supabase paths above. Authorization-code + PKCE with a
# server callback (the super-cortex pattern); a verified Auth0 identity is
# exchanged for the same local JWT/session cookie as every other login.
# Unconfigured deployments fail closed with 503.


def _auth0_verifier(settings: Settings) -> Auth0Verifier:
    return Auth0Verifier(
        settings.auth0_domain,
        client_id=settings.auth0_client_id,
        client_secret=settings.auth0_client_secret,
        callback_url=settings.auth0_callback_url,
        audience=settings.auth0_audience,
    )


def _validated_console_redirect(
    redirect_to: str | None, settings: Settings
) -> str:
    """Post-login landing must be on a credentialed-CORS console origin
    (same open-redirect guard as the Supabase authorize route)."""
    target = redirect_to or "https://integrity-console-test.onrender.com/auth"
    parts = urlsplit(target)
    origin = f"{parts.scheme}://{parts.netloc}"
    if origin not in settings.cors_origins or parts.username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="redirect_to origin is not an allowed console origin",
        )
    return target


async def _login_from_auth0_claims(pool: asyncpg.Pool, claims: dict) -> str:
    """Resolve verified Auth0 claims to a local user id, creating/linking
    the account on first login. Repeat logins key on ``auth0_sub``; email
    linking/creation requires a verified email claim, so an unverified
    social email can never take over (or squat) a local account."""
    sub = str(claims.get("sub") or "").strip()
    email = str(claims.get("email") or "").strip().lower()
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Auth0 token missing subject",
        )
    row = await pool.fetchrow("SELECT id FROM users WHERE auth0_sub = $1", sub)
    if row is not None:
        return str(row["id"])
    if not email or claims.get("email_verified") not in (True, "true", "True", 1):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Auth0 identity has no verified email; cannot link or create a console account",
        )
    row = await pool.fetchrow("SELECT id, auth0_sub FROM users WHERE email = $1", email)
    if row is not None:
        if row["auth0_sub"] and row["auth0_sub"] != sub:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="email is already linked to a different Auth0 identity",
            )
        await pool.execute(
            "UPDATE users SET auth0_sub = $1 WHERE id = $2", sub, row["id"]
        )
        return str(row["id"])
    row = await pool.fetchrow(
        "INSERT INTO users (email, auth0_sub) VALUES ($1, $2) RETURNING id",
        email,
        sub,
    )
    # Auto-provision app custodial wallet with dev faucet (same as the
    # Google/Supabase first-login paths).
    await pool.execute(
        """
        INSERT INTO user_wallets (user_id, app_wallet_address, itk_balance_wei)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_id) DO NOTHING
        """,
        row["id"],
        "0x" + secrets.token_hex(20),
        _DEV_FAUCET_WEI,
    )
    return str(row["id"])


@app.get("/auth/auth0/{provider}/authorize")
async def auth0_authorize(
    provider: str,
    redirect_to: str | None = None,
    settings: Settings = Depends(get_settings),
):
    provider_name = provider.lower()
    if provider_name not in AUTH0_SUPPORTED_PROVIDERS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unsupported OAuth provider: {provider}",
        )
    verifier = _auth0_verifier(settings)
    if not verifier.flow_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auth0 SSO is not configured on this deployment",
        )
    target_redirect = _validated_console_redirect(redirect_to, settings)
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(24)
    code_verifier, code_challenge = pkce_pair()
    auth_url = verifier.get_authorization_url(
        provider_name, nonce=nonce, state=state, code_challenge=code_challenge
    )
    flow_cookie = encode_flow_cookie(
        {
            "state": state,
            "nonce": nonce,
            "code_verifier": code_verifier,
            "provider": provider_name,
            "redirect_to": target_redirect,
        },
        jwt_secret=settings.jwt_secret,
    )
    response = RedirectResponse(auth_url, status_code=status.HTTP_303_SEE_OTHER)
    response.headers.append(
        "Set-Cookie",
        flow_cookie_header(
            flow_cookie,
            max_age=FLOW_TTL_SECONDS,
            secure=urlsplit(settings.auth0_callback_url).scheme == "https",
        ),
    )
    return response


@app.get("/auth/auth0/callback")
async def auth0_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
):
    verifier = _auth0_verifier(settings)
    if not verifier.flow_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auth0 SSO is not configured on this deployment",
        )
    try:
        flow = decode_flow_cookie(
            request.cookies.get(FLOW_COOKIE_NAME), jwt_secret=settings.jwt_secret
        )
    except Auth0Error as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from exc
    # Re-validate the stored landing origin at completion time too: config
    # may have changed (or the cookie may predate a CORS tightening).
    target_redirect = _validated_console_redirect(
        str(flow.get("redirect_to") or ""), settings
    )
    clear_flow = flow_cookie_header(
        "",
        max_age=0,
        secure=urlsplit(settings.auth0_callback_url).scheme == "https",
    )
    separator = "&" if "?" in target_redirect else "?"
    if error or not code or not state or not secrets.compare_digest(
        state, str(flow.get("state") or "")
    ):
        # Generic failure marker only -- never reflect Auth0's
        # error_description (or the code/state) into the console URL.
        response = RedirectResponse(
            f"{target_redirect}{separator}auth0_error=login_failed",
            status_code=status.HTTP_303_SEE_OTHER,
        )
        response.headers.append("Set-Cookie", clear_flow)
        return response
    try:
        claims = await verifier.exchange_code(
            code,
            code_verifier=str(flow.get("code_verifier") or ""),
            expected_nonce=str(flow.get("nonce") or ""),
        )
        user_id = await _login_from_auth0_claims(pool, claims)
    except Auth0Error:
        response = RedirectResponse(
            f"{target_redirect}{separator}auth0_error=login_failed",
            status_code=status.HTTP_303_SEE_OTHER,
        )
        response.headers.append("Set-Cookie", clear_flow)
        return response
    token = create_access_token(user_id=user_id, settings=settings)
    response = RedirectResponse(
        f"{target_redirect}{separator}auth0=complete",
        status_code=status.HTTP_303_SEE_OTHER,
    )
    # Same HttpOnly session cookie as password login; the console confirms
    # it via GET /me before entering the dashboard. No token in the URL.
    response.headers.append(
        "Set-Cookie",
        session_cookie_header(token, max_age=settings.jwt_expiry_minutes * 60),
    )
    response.headers.append("Set-Cookie", clear_flow)
    return response


@app.post("/auth/auth0/session", response_model=TokenResponse)
async def auth0_session(
    body: Auth0AuthRequest,
    response: Response,
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Exchange an Auth0 ID/access token (obtained outside the server
    callback flow) for a local session -- mirrors Shield/Cortex
    ``/auth/auth0/session`` and this service's ``/auth/supabase``."""
    verifier = _auth0_verifier(settings)
    if not verifier.configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auth0 SSO is not configured on this deployment",
        )
    presented = (body.id_token or body.access_token or "").strip()
    if not presented:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="id_token or access_token is required",
        )
    try:
        claims = verifier.verify_token(presented)
    except Auth0Error as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)
        ) from exc
    user_id = await _login_from_auth0_claims(pool, claims)
    token = create_access_token(user_id=user_id, settings=settings)
    response.headers.append(
        "Set-Cookie",
        session_cookie_header(token, max_age=settings.jwt_expiry_minutes * 60),
    )
    return TokenResponse(access_token=token)


@app.get("/auth/auth0/logout")
async def auth0_logout(
    return_to: str | None = None,
    settings: Settings = Depends(get_settings),
):
    """Clear the local session cookie and hand off to Auth0 hosted logout.
    ``return_to`` must be an allowed console origin here AND in the Auth0
    application's Allowed Logout URLs. (Local JWT revocation stays with
    POST /auth/logout, which needs the presented token.)"""
    verifier = _auth0_verifier(settings)
    if not verifier.configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auth0 SSO is not configured on this deployment",
        )
    target = _validated_console_redirect(return_to, settings)
    response = RedirectResponse(
        verifier.get_logout_url(target), status_code=status.HTTP_303_SEE_OTHER
    )
    response.headers.append("Set-Cookie", session_cookie_header("", max_age=0))
    return response


@app.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response,
    token: DecodedToken = Depends(get_current_token),
    pool: asyncpg.Pool = Depends(get_pool),
) -> None:
    """Revokes the presented bearer token immediately -- see
    `revoked_tokens` (migrations/0002_jwt_revocation.sql) and
    `get_current_token`'s revocation check. Opportunistically sweeps
    already-expired revocation rows first, so this table stays bounded by
    "revoked tokens still inside their own exp window" without needing a
    separate cleanup job."""
    response.headers.append("Set-Cookie", session_cookie_header("", max_age=0))
    async with pool.acquire() as conn:
        async with conn.transaction():
            await conn.execute("DELETE FROM revoked_tokens WHERE expires_at < now()")
            await conn.execute(
                """
                INSERT INTO revoked_tokens (jti, user_id, expires_at)
                VALUES ($1, $2, $3)
                ON CONFLICT (jti) DO NOTHING
                """,
                UUID(token.jti),
                UUID(token.user_id),
                token.expires_at,
            )


@app.get("/me", response_model=UserResponse)
async def me(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> UserResponse:
    row = await pool.fetchrow(
        "SELECT id, email, created_at FROM users WHERE id = $1", UUID(user_id)
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="user not found"
        )
    return UserResponse(**dict(row))


# --- Custodial app wallet ------------------------------------------------------
#
# The honest "app-managed" counterpart to the dashboard's self-custodial MetaMask path:
# the userapi custodies a per-user app wallet and keeps an authoritative internal $ITK
# ledger. Transfers are real, transactional debits/credits (SELECT ... FOR UPDATE), not a
# faked number. New wallets get a dev faucet grant so the app-wallet flow is usable locally.

_DEV_FAUCET_WEI = 10_000 * 10**18

@app.get("/me/wallet", response_model=WalletResponse)
async def get_wallet(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> WalletResponse:
    row = await pool.fetchrow(
        "SELECT app_wallet_address, itk_balance_wei FROM user_wallets WHERE user_id = $1",
        UUID(user_id),
    )
    if row is None:
        address = "0x" + secrets.token_hex(20)
        row = await pool.fetchrow(
            """
            INSERT INTO user_wallets (user_id, app_wallet_address, itk_balance_wei)
            VALUES ($1, $2, $3)
            RETURNING app_wallet_address, itk_balance_wei
            """,
            UUID(user_id),
            address,
            _DEV_FAUCET_WEI,
        )
    return WalletResponse(
        app_wallet_address=row["app_wallet_address"],
        balance=float(int(row["itk_balance_wei"]) / 1e18),
    )


@app.post("/me/wallet/transfer", response_model=TransferResponse)
async def wallet_transfer(
    body: TransferRequest,
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> TransferResponse:
    amount_wei = int(round(body.amount * 1e18))
    async with pool.acquire() as conn:
        async with conn.transaction():
            bal = await conn.fetchval(
                "SELECT itk_balance_wei FROM user_wallets WHERE user_id = $1 FOR UPDATE",
                UUID(user_id),
            )
            if bal is None:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="no app wallet")
            if int(bal) < amount_wei:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="insufficient balance")
            new_bal = await conn.fetchval(
                "UPDATE user_wallets SET itk_balance_wei = itk_balance_wei - $2 WHERE user_id = $1 RETURNING itk_balance_wei",
                UUID(user_id),
                amount_wei,
            )
            # Credit the recipient iff it's another custodial app wallet (internal settlement);
            # an external 0x address is a debit only (funds leave the custodial ledger).
            await conn.execute(
                "UPDATE user_wallets SET itk_balance_wei = itk_balance_wei + $2 WHERE app_wallet_address = $1",
                body.recipient_address,
                amount_wei,
            )
    return TransferResponse(status="ok", new_balance=float(int(new_bal) / 1e18))


# --- API keys -----------------------------------------------------------------
#
# Minting and revoking a key are deliberately JWT-only (`get_current_token`,
# not `get_current_user_id`) even though API keys now authenticate most of
# this service (see app/deps.py). A `uak_...` key is meant for long-lived
# programmatic/agent use, not account-security management -- if it were
# allowed to mint further keys, a single leaked key could perpetuate itself
# past its own revocation. Listing keys stays open to either credential
# (read-only, no privilege-escalation risk).


@app.post(
    "/api-keys",
    response_model=ApiKeyCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_api_key(
    token: DecodedToken = Depends(get_current_token),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> ApiKeyCreateResponse:
    raw_key, key_hash = generate_api_key()
    row = await pool.fetchrow(
        """
        INSERT INTO api_keys (user_id, key_hash, ais_trust_ceiling)
        VALUES ($1, $2, $3)
        RETURNING id, created_at
        """,
        UUID(token.user_id),
        key_hash,
        settings.default_api_key_trust_ceiling,
    )
    return ApiKeyCreateResponse(
        id=row["id"],
        raw_key=raw_key,
        ais_trust_ceiling=settings.default_api_key_trust_ceiling,
        created_at=row["created_at"],
    )


@app.get("/api-keys", response_model=list[ApiKeyResponse])
async def list_api_keys(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> list[ApiKeyResponse]:
    rows = await pool.fetch(
        """
        SELECT id, ais_trust_ceiling, revoked_at, created_at
        FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC
        """,
        UUID(user_id),
    )
    return [ApiKeyResponse(**dict(row)) for row in rows]


@app.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: UUID,
    token: DecodedToken = Depends(get_current_token),
    pool: asyncpg.Pool = Depends(get_pool),
) -> None:
    result = await pool.execute(
        """
        UPDATE api_keys SET revoked_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
        """,
        key_id,
        UUID(token.user_id),
    )
    # asyncpg's execute() returns a tag string like "UPDATE 0" / "UPDATE 1".
    if result == "UPDATE 0":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="api key not found"
        )


# --- Agent ownership ----------------------------------------------------------


@app.get("/me/agents", response_model=list[OwnedAgentResponse])
async def list_my_agents(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> list[OwnedAgentResponse]:
    rows = await pool.fetch(
        "SELECT agent_did, added_at FROM user_agents WHERE user_id = $1 ORDER BY added_at DESC",
        UUID(user_id),
    )
    lookups = await asyncio.gather(
        *(oracle_client.fetch_agent(row["agent_did"], settings, pool=pool) for row in rows)
    )

    results: list[OwnedAgentResponse] = []
    for row, lookup in zip(rows, lookups):
        results.append(
            OwnedAgentResponse(
                agent_did=row["agent_did"],
                added_at=row["added_at"],
                live_data=lookup.live_data,
                error=lookup.error,
            )
        )
    return results


@app.post(
    "/me/agents", response_model=OwnedAgentResponse, status_code=status.HTTP_201_CREATED
)
async def add_my_agent(
    body: AddAgentRequest,
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> OwnedAgentResponse:
    row = await pool.fetchrow(
        """
        INSERT INTO user_agents (user_id, agent_did) VALUES ($1, $2)
        ON CONFLICT (user_id, agent_did) DO UPDATE SET agent_did = EXCLUDED.agent_did
        RETURNING agent_did, added_at
        """,
        UUID(user_id),
        body.agent_did,
    )
    lookup = await oracle_client.fetch_agent(row["agent_did"], settings, pool=pool)
    return OwnedAgentResponse(
        agent_did=row["agent_did"],
        added_at=row["added_at"],
        live_data=lookup.live_data,
        error=lookup.error,
    )


# --- Policy packs ------------------------------------------------------------


def _policy_revision(row: asyncpg.Record | None) -> PolicyRevisionResponse | None:
    if row is None:
        return None
    return PolicyRevisionResponse(
        id=row["id"], version=row["version"], rules=row["rules"], mode=row["mode"],
        change_note=row["change_note"], created_at=row["created_at"],
    )


async def _owned_policy_pack(pool: asyncpg.Pool, user_id: str, pack_id: UUID) -> asyncpg.Record:
    row = await pool.fetchrow(
        "SELECT * FROM policy_packs WHERE id = $1 AND user_id = $2", pack_id, UUID(user_id)
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="policy pack not found")
    return row


@app.get("/me/policy-packs", response_model=list[PolicyPackResponse])
async def list_policy_packs(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> list[PolicyPackResponse]:
    rows = await pool.fetch(
        "SELECT * FROM policy_packs WHERE user_id = $1 ORDER BY updated_at DESC", UUID(user_id)
    )
    result: list[PolicyPackResponse] = []
    for row in rows:
        revision = await pool.fetchrow(
            "SELECT * FROM policy_revisions WHERE pack_id = $1 ORDER BY version DESC LIMIT 1", row["id"]
        )
        result.append(PolicyPackResponse(**dict(row), latest_revision=_policy_revision(revision)))
    return result


@app.post("/me/policy-packs", response_model=PolicyPackResponse, status_code=status.HTTP_201_CREATED)
async def create_policy_pack(
    body: PolicyPackCreateRequest,
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> PolicyPackResponse:
    uid = UUID(user_id)
    if body.agent_did:
        owned = await pool.fetchval(
            "SELECT 1 FROM user_agents WHERE user_id = $1 AND agent_did = $2", uid, body.agent_did
        )
        if owned is None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="agent is not owned by this user")
    async with pool.acquire() as conn:
        async with conn.transaction():
            pack = await conn.fetchrow(
                """INSERT INTO policy_packs (user_id, name, description, agent_did)
                   VALUES ($1, $2, $3, $4) RETURNING *""",
                uid, body.name.strip(), body.description.strip(), body.agent_did,
            )
            revision = await conn.fetchrow(
                """INSERT INTO policy_revisions (pack_id, version, rules, change_note)
                   VALUES ($1, 1, $2::jsonb, $3) RETURNING *""",
                pack["id"], [rule.model_dump() for rule in body.rules], body.change_note.strip(),
            )
    return PolicyPackResponse(**dict(pack), latest_revision=_policy_revision(revision))


@app.post("/me/policy-packs/{pack_id}/revisions", response_model=PolicyPackResponse)
async def create_policy_revision(
    pack_id: UUID,
    body: PolicyRevisionCreateRequest,
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> PolicyPackResponse:
    await _owned_policy_pack(pool, user_id, pack_id)
    async with pool.acquire() as conn:
        async with conn.transaction():
            latest_version = await conn.fetchval(
                "SELECT version FROM policy_revisions WHERE pack_id = $1 ORDER BY version DESC LIMIT 1 FOR UPDATE", pack_id
            )
            version = (latest_version or 0) + 1
            await conn.execute(
                "INSERT INTO policy_revisions (pack_id, version, rules, change_note) VALUES ($1, $2, $3::jsonb, $4)",
                pack_id, version, [rule.model_dump() for rule in body.rules], body.change_note.strip(),
            )
            pack = await conn.fetchrow("UPDATE policy_packs SET updated_at = now() WHERE id = $1 RETURNING *", pack_id)
            revision = await conn.fetchrow(
                "SELECT * FROM policy_revisions WHERE pack_id = $1 AND version = $2", pack_id, version
            )
    return PolicyPackResponse(**dict(pack), latest_revision=_policy_revision(revision))


@app.post("/me/policy-packs/{pack_id}/activate", response_model=PolicyPackResponse)
async def activate_policy_pack(
    pack_id: UUID,
    body: PolicyActivationRequest,
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> PolicyPackResponse:
    pack = await _owned_policy_pack(pool, user_id, pack_id)
    revision = await pool.fetchrow(
        "SELECT * FROM policy_revisions WHERE pack_id = $1 ORDER BY version DESC LIMIT 1", pack_id
    )
    if revision is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="policy pack has no revision")
    # Activation is explicit. Observation is the default and enforcement is
    # represented in the durable record for the downstream BCC resolver.
    row = await pool.fetchrow(
        """UPDATE policy_packs SET active_revision = $2, mode = $3, updated_at = now()
           WHERE id = $1 RETURNING *""", pack_id, revision["version"], body.mode,
    )
    return PolicyPackResponse(**dict(row), latest_revision=_policy_revision(revision))


# --- Demo runs ------------------------------------------------------------------


@app.post(
    "/demo/run", response_model=DemoRunResponse, status_code=status.HTTP_201_CREATED
)
async def start_demo_run(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> DemoRunResponse:
    """Record a requested demo run (authenticated, owner-scoped).

    This service deliberately does NOT execute the demo itself: it used to
    shell out to `make demo`, a target that does not exist in this repo.
    The run stays `pending` until an external executor (console/demo)
    picks it up and reports transitions via PATCH /demo/runs/{run_id}.
    """
    row = await pool.fetchrow(
        """
        INSERT INTO demo_runs (user_id, status) VALUES ($1, 'pending')
        RETURNING id, status, started_at, finished_at, result_summary
        """,
        UUID(user_id),
    )
    return DemoRunResponse(**dict(row))


@app.get("/demo/runs", response_model=list[DemoRunResponse])
async def list_demo_runs(
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> list[DemoRunResponse]:
    rows = await pool.fetch(
        """
        SELECT id, status, started_at, finished_at, result_summary
        FROM demo_runs WHERE user_id = $1 ORDER BY started_at DESC
        """,
        UUID(user_id),
    )
    return [DemoRunResponse(**dict(row)) for row in rows]


@app.patch("/demo/runs/{run_id}", response_model=DemoRunResponse)
async def update_demo_run(
    run_id: UUID,
    body: DemoRunUpdateRequest,
    user_id: str = Depends(get_current_user_id),
    pool: asyncpg.Pool = Depends(get_pool),
) -> DemoRunResponse:
    """The completion-callback side of the demo_runs bridge: an actual
    executor (integrity-dashboard/demo's scenario engine, see its `main.py`
    module docstring) reports real status/result transitions back here.
    `finished_at` is stamped only on a terminal status (completed/failed);
    it stays null while transitioning through 'running'. Scoped to the
    owning user's own run, same ownership check as every other /demo/*
    and /api-keys/* mutation in this file -- a 404 (not 403) on mismatch
    or unknown id, so this endpoint doesn't leak which run ids exist for
    other users."""
    finished_at_clause = "now()" if body.status in ("completed", "failed") else "finished_at"
    row = await pool.fetchrow(
        f"""
        UPDATE demo_runs
        SET status = $1, result_summary = $2, finished_at = {finished_at_clause}
        WHERE id = $3 AND user_id = $4
        RETURNING id, status, started_at, finished_at, result_summary
        """,
        body.status,
        body.result_summary,
        run_id,
        UUID(user_id),
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="demo run not found")
    return DemoRunResponse(**dict(row))
