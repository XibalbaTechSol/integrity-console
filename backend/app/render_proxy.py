"""Resilient classified HTTP proxy helper for Render-deployed Integrity services.

Handles real-world Render edge and lifecycle behavior without crashing on HTML
or leaking raw upstream bodies:
  - ``online``       - HTTP 200 with valid JSON (or text ``"ok"`` for ``/healthz``)
  - ``rate_limited`` - HTTP 429 or Cloudflare challenge HTML
  - ``suspended``    - HTTP 503 with ``"Service Suspended"``
  - ``auth_required``- HTTP 401 / 403
  - ``not_found``    - HTTP 404
  - ``offline``      - network error, timeout, or other non-2xx status

Includes in-memory TTL caching (60s status/snapshot, 30s per-agent detail) so
UI navigation does not burst upstream Render services.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

import httpx

STATUS_CACHE_TTL = 60.0
AGENT_CACHE_TTL = 30.0

_CACHE: dict[tuple[str, ...], tuple[float, dict[str, Any]]] = {}


def clear_proxy_cache() -> None:
    _CACHE.clear()


def encode_did(did: str) -> str:
    return quote(str(did or "").strip(), safe="")


@dataclass(frozen=True)
class ClassifiedResponse:
    state: str
    ok: bool
    http_status: int | None
    latency_ms: int | None
    url: str
    data: Any = None
    detail: str | None = None

    def to_meta(self) -> dict[str, Any]:
        return {
            "state": self.state,
            "ok": self.ok,
            "http_status": self.http_status,
            "latency_ms": self.latency_ms,
            "url": self.url,
            "detail": self.detail,
        }


def _looks_like_cloudflare(text: str) -> bool:
    sample = text[:2048].lower()
    return (
        "just a moment" in sample
        or "challenges.cloudflare.com" in sample
        or "cf-browser-verification" in sample
    )


def _looks_like_suspended(text: str) -> bool:
    sample = text[:2048].lower()
    return "service suspended" in sample or "this service has been suspended" in sample


def classify_response(
    url: str,
    status_code: int,
    content_type: str,
    text: str,
    latency_ms: int | None,
    *,
    allow_plain_ok: bool = False,
) -> ClassifiedResponse:
    ct = (content_type or "").lower()
    if status_code == 429 or _looks_like_cloudflare(text):
        return ClassifiedResponse(
            state="rate_limited",
            ok=False,
            http_status=status_code,
            latency_ms=latency_ms,
            url=url,
            detail="Upstream edge rate-limited (HTTP 429)"
            if status_code == 429
            else f"Upstream edge challenge received (HTTP {status_code})",
        )
    if status_code == 503 and _looks_like_suspended(text):
        return ClassifiedResponse(
            state="suspended",
            ok=False,
            http_status=status_code,
            latency_ms=latency_ms,
            url=url,
            detail="Render service suspended (HTTP 503)",
        )
    if status_code in (401, 403):
        return ClassifiedResponse(
            state="auth_required",
            ok=False,
            http_status=status_code,
            latency_ms=latency_ms,
            url=url,
            detail=f"Authentication required (HTTP {status_code})",
        )
    if status_code == 404:
        return ClassifiedResponse(
            state="not_found",
            ok=False,
            http_status=status_code,
            latency_ms=latency_ms,
            url=url,
            detail="Resource not found (HTTP 404)",
        )
    if 200 <= status_code < 300:
        if allow_plain_ok and text.strip().lower() == "ok" and "json" not in ct:
            return ClassifiedResponse(
                state="online",
                ok=True,
                http_status=status_code,
                latency_ms=latency_ms,
                url=url,
                data={"status": "ok"},
            )
        if "html" in ct and "json" not in ct:
            return ClassifiedResponse(
                state="offline",
                ok=False,
                http_status=status_code,
                latency_ms=latency_ms,
                url=url,
                detail="Upstream returned HTML instead of JSON",
            )
        try:
            import json

            parsed = json.loads(text) if text.strip() else {}
        except ValueError:
            return ClassifiedResponse(
                state="offline",
                ok=False,
                http_status=status_code,
                latency_ms=latency_ms,
                url=url,
                detail="Upstream returned invalid JSON",
            )
        return ClassifiedResponse(
            state="online",
            ok=True,
            http_status=status_code,
            latency_ms=latency_ms,
            url=url,
            data=parsed,
        )
    return ClassifiedResponse(
        state="offline",
        ok=False,
        http_status=status_code,
        latency_ms=latency_ms,
        url=url,
        detail=f"Upstream returned HTTP {status_code}",
    )


def cache_get(key: tuple[str, ...]) -> dict[str, Any] | None:
    entry = _CACHE.get(key)
    if entry is None:
        return None
    expires_at, payload = entry
    if time.monotonic() >= expires_at:
        _CACHE.pop(key, None)
        return None
    return dict(payload)


def cache_set(key: tuple[str, ...], ttl: float, payload: dict[str, Any]) -> None:
    _CACHE[key] = (time.monotonic() + ttl, dict(payload))


async def safe_get(
    url: str,
    *,
    headers: dict[str, str] | None = None,
    params: dict[str, Any] | None = None,
    timeout: float = 8.0,
    allow_plain_ok: bool = False,
    client_factory: Any = httpx.AsyncClient,
) -> ClassifiedResponse:
    merged_headers = {
        "Accept": "application/json, text/plain;q=0.5",
        "User-Agent": "integrity-console-proxy/0.7",
        **(headers or {}),
    }
    started = time.monotonic()
    try:
        async with client_factory(timeout=timeout, verify=True, follow_redirects=False) as client:
            resp = await client.get(url, headers=merged_headers, params=params)
        latency_ms = int((time.monotonic() - started) * 1000)
        return classify_response(
            url,
            resp.status_code,
            resp.headers.get("content-type", ""),
            resp.text,
            latency_ms,
            allow_plain_ok=allow_plain_ok,
        )
    except httpx.HTTPError as exc:
        latency_ms = int((time.monotonic() - started) * 1000)
        return ClassifiedResponse(
            state="offline",
            ok=False,
            http_status=None,
            latency_ms=latency_ms,
            url=url,
            detail=f"{type(exc).__name__}: {str(exc)[:140]}",
        )


def _is_render_url(url: str) -> bool:
    return "onrender.com" in (url or "").lower()


async def safe_get_with_fallback(
    primary_url: str,
    fallback_url: str,
    *,
    headers: dict[str, str] | None = None,
    params: dict[str, Any] | None = None,
    timeout: float = 8.0,
    allow_plain_ok: bool = False,
    client_factory: Any = httpx.AsyncClient,
) -> tuple[ClassifiedResponse, dict[str, Any]]:
    """Try primary URL first; only fall back when primary fails and fallback is set."""
    primary = await safe_get(
        primary_url,
        headers=headers,
        params=params,
        timeout=timeout,
        allow_plain_ok=allow_plain_ok,
        client_factory=client_factory,
    )
    if primary.ok or not (fallback_url or "").strip():
        return primary, {
            "source_target": "render" if _is_render_url(primary_url) else "primary",
            "primary_url": primary_url,
            "primary_state": primary.state,
            "primary_detail": primary.detail,
        }
    fb = await safe_get(
        fallback_url,
        headers=headers,
        params=params,
        timeout=timeout,
        allow_plain_ok=allow_plain_ok,
        client_factory=client_factory,
    )
    if fb.ok:
        return fb, {
            "source_target": "local_fallback",
            "primary_url": primary_url,
            "primary_state": primary.state,
            "primary_detail": primary.detail,
        }
    return primary, {
        "source_target": "render" if _is_render_url(primary_url) else "primary",
        "primary_url": primary_url,
        "primary_state": primary.state,
        "primary_detail": f"{primary.detail or primary.state} (fallback also {fb.state})",
    }


async def safe_request(
    method: str,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    json_body: Any = None,
    timeout: float = 8.0,
    client_factory: Any = httpx.AsyncClient,
) -> ClassifiedResponse:
    merged_headers = {
        "Accept": "application/json",
        "User-Agent": "integrity-console-proxy/0.7",
        **(headers or {}),
    }
    started = time.monotonic()
    try:
        async with client_factory(timeout=timeout, verify=True, follow_redirects=False) as client:
            resp = await client.request(method, url, headers=merged_headers, json=json_body)
        latency_ms = int((time.monotonic() - started) * 1000)
        return classify_response(
            url,
            resp.status_code,
            resp.headers.get("content-type", ""),
            resp.text,
            latency_ms,
        )
    except httpx.HTTPError as exc:
        latency_ms = int((time.monotonic() - started) * 1000)
        return ClassifiedResponse(
            state="offline",
            ok=False,
            http_status=None,
            latency_ms=latency_ms,
            url=url,
            detail=f"{type(exc).__name__}: {str(exc)[:140]}",
        )
