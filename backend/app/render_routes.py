"""Live Render proxy routes for the entire Integrity Protocol ecosystem.

Unifies read access (and admin-gated BCC ops) for `integrity-console`:
  - Integrity Oracle   (https://integrity-oracle-7klo.onrender.com)
  - BCC Middleware     (https://bcc-middleware-nb45.onrender.com)
  - Xibalba Shield     (https://xibalba-shield.onrender.com)
  - Super-Cortex       (https://cortex-managed-pilot.onrender.com)

Authorization: router-level default-deny (`Depends(get_current_user_id)`).
Admin BCC routes additionally require `Depends(get_admin_user_id)` and fail
closed with HTTP 503 if `BCC_ADMIN_TOKEN` is unset.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from app.config import Settings
from app.deps import get_admin_user_id, get_current_user_id, get_settings
from app.render_proxy import (
    AGENT_CACHE_TTL,
    STATUS_CACHE_TTL,
    cache_get,
    cache_set,
    encode_did,
    safe_get,
    safe_get_with_fallback,
    safe_request,
)

# Default-deny: every Render proxy route requires an authenticated user.
router = APIRouter(dependencies=[Depends(get_current_user_id)])

# Indirection so tests can inject httpx.MockTransport cleanly.
http_client_factory = httpx.AsyncClient


def _now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _require_bcc_admin_headers(settings: Settings) -> dict[str, str]:
    token = (settings.bcc_admin_token or "").strip()
    if not token:
        raise HTTPException(
            status_code=503,
            detail="BCC admin token not configured (BCC_ADMIN_TOKEN)",
        )
    return {"Authorization": f"Bearer {token}"}


def _shield_headers(settings: Settings) -> dict[str, str]:
    token = (settings.shield_admin_token or "").strip()
    return {"Authorization": f"Bearer {token}"} if token else {}


def _cortex_headers(settings: Settings) -> dict[str, str]:
    key = (settings.cortex_api_key or "").strip()
    return {"Authorization": f"Bearer {key}"} if key else {}


# --- Integrity Oracle (Render) -----------------------------------------------

@router.get("/v1/oracle/health")
async def oracle_live_health(
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = settings.oracle_url.rstrip("/")
    fb_base = (settings.oracle_fallback_url or "").strip().rstrip("/")
    key = ("oracle_health", base, fb_base)
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}
    res, fb_meta = await safe_get_with_fallback(
        f"{base}/healthz",
        f"{fb_base}/healthz" if fb_base else "",
        timeout=settings.upstream_timeout_seconds,
        allow_plain_ok=True,
        client_factory=http_client_factory,
    )
    payload = {**res.to_meta(), **fb_meta, "cached": False}
    cache_set(key, STATUS_CACHE_TTL, payload)
    return payload


@router.get("/v1/agents/snapshot")
async def oracle_agents_snapshot(
    tenant: str | None = Query(default=None),
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = settings.oracle_url.rstrip("/")
    key = ("oracle_snapshot", base, tenant or "")
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}
    params = {"tenant": tenant} if tenant else None
    res = await safe_get(
        f"{base}/v1/agents/snapshot",
        params=params,
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if not res.ok:
        raise HTTPException(
            status_code=503 if res.state != "not_found" else 404,
            detail=res.detail or "Oracle snapshot unavailable",
        )
    data = res.data if isinstance(res.data, dict) else {"agents": []}
    payload = {**data, "upstream_state": res.state, "cached": False}
    cache_set(key, STATUS_CACHE_TTL, payload)
    return payload


@router.get("/v1/agent/{agent_id}/anchoring-coverage")
async def oracle_anchoring_coverage(
    agent_id: str,
    settings: Settings = Depends(get_settings),
) -> Any:
    base = settings.oracle_url.rstrip("/")
    encoded = encode_did(agent_id)
    res = await safe_get(
        f"{base}/v1/agent/{encoded}/anchoring-coverage",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if res.ok:
        return res.data
    raise HTTPException(status_code=404 if res.state == "not_found" else 503, detail=res.detail or "Anchoring coverage unavailable")


@router.get("/v1/subject/{subject}")
async def oracle_subject(
    subject: str,
    settings: Settings = Depends(get_settings),
) -> Any:
    base = settings.oracle_url.rstrip("/")
    encoded = encode_did(subject)
    res = await safe_get(
        f"{base}/v1/subject/{encoded}",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if res.ok:
        return res.data
    raise HTTPException(status_code=404 if res.state == "not_found" else 503, detail=res.detail or "Subject unavailable")


@router.get("/v1/traces/{trace_id}")
async def oracle_trace_tree(
    trace_id: str,
    settings: Settings = Depends(get_settings),
) -> Any:
    base = settings.oracle_url.rstrip("/")
    res = await safe_get(
        f"{base}/v1/traces/{encode_did(trace_id)}",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if res.ok:
        return res.data
    raise HTTPException(status_code=404 if res.state == "not_found" else 503, detail=res.detail or "Trace unavailable")


@router.get("/v1/audit/invocation/{invocation_id}")
async def oracle_audit_invocation(
    invocation_id: str,
    settings: Settings = Depends(get_settings),
) -> Any:
    base = settings.oracle_url.rstrip("/")
    res = await safe_get(
        f"{base}/v1/audit/invocation/{encode_did(invocation_id)}",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if res.ok:
        return res.data
    raise HTTPException(status_code=404 if res.state == "not_found" else 503, detail=res.detail or "Invocation join unavailable")


@router.get("/v1/audit/intent/{intended_state_hash}")
async def oracle_audit_intent(
    intended_state_hash: str,
    settings: Settings = Depends(get_settings),
) -> Any:
    base = settings.oracle_url.rstrip("/")
    res = await safe_get(
        f"{base}/v1/audit/intent/{encode_did(intended_state_hash)}",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if res.ok:
        return res.data
    raise HTTPException(status_code=404 if res.state == "not_found" else 503, detail=res.detail or "Intent join unavailable")


@router.get("/v1/agent/{agent_id}/bundle")
async def oracle_agent_bundle(
    agent_id: str,
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Consolidated per-DID Oracle view (always percent-encoding the DID)."""
    base = settings.oracle_url.rstrip("/")
    clean = str(agent_id or "").strip()
    key = ("oracle_bundle", base, clean)
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}
    encoded = encode_did(clean)
    timeout = settings.upstream_timeout_seconds
    agent_r, ais_r, verify_r, erc_r, cov_r, prov_r = await asyncio.gather(
        safe_get(f"{base}/v1/agent/{encoded}", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{base}/v1/agent/{encoded}/ais", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{base}/v1/agent/{encoded}/verify", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{base}/v1/agent/{encoded}/erc8004", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{base}/v1/agent/{encoded}/anchoring-coverage", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{base}/v1/agent/{encoded}/provenance", timeout=timeout, client_factory=http_client_factory),
    )
    payload = {
        "ontology_version": "0.7.0",
        "generated_at": _now_iso(),
        "cached": False,
        "did": clean,
        "encoded_did": encoded,
        "state": agent_r.state if agent_r.ok else (ais_r.state if ais_r.ok else agent_r.state),
        "ok": agent_r.ok,
        "detail": agent_r.detail if not agent_r.ok else None,
        "agent": agent_r.data if agent_r.ok else None,
        "ais": ais_r.data if ais_r.ok else None,
        "verify": verify_r.data if verify_r.ok else None,
        "erc8004": erc_r.data if erc_r.ok else None,
        "anchoring_coverage": cov_r.data if cov_r.ok else None,
        "provenance": prov_r.data if prov_r.ok else None,
        "sources": {
            "agent": agent_r.to_meta(),
            "ais": ais_r.to_meta(),
            "verify": verify_r.to_meta(),
            "erc8004": erc_r.to_meta(),
            "anchoring_coverage": cov_r.to_meta(),
            "provenance": prov_r.to_meta(),
        },
    }
    cache_set(key, AGENT_CACHE_TTL, payload)
    return payload


# --- BCC Middleware (Bounded Context Constraints, Render) --------------------

@router.get("/api/bcc/health")
async def bcc_health(
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = settings.bcc_middleware_url.rstrip("/")
    fb_base = (settings.bcc_fallback_url or "").strip().rstrip("/")
    key = ("bcc_health", base, fb_base)
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}
    res, fb_meta = await safe_get_with_fallback(
        f"{base}/health",
        f"{fb_base}/health" if fb_base else "",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    payload = {**res.to_meta(), **fb_meta, "health": res.data if res.ok else None, "cached": False}
    cache_set(key, STATUS_CACHE_TTL, payload)
    return payload


@router.get("/api/bcc/spool/status")
async def bcc_spool_status(settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    base = settings.bcc_middleware_url.rstrip("/")
    fb_base = (settings.bcc_fallback_url or "").strip().rstrip("/")
    res, fb_meta = await safe_get_with_fallback(
        f"{base}/v1/audit/spool/status",
        f"{fb_base}/v1/audit/spool/status" if fb_base else "",
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    return {**res.to_meta(), **fb_meta, "spool": res.data if res.ok else None}


@router.get("/api/bcc/spool/receipts")
async def bcc_spool_receipts(
    limit: int = Query(default=20, ge=1, le=200),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = settings.bcc_middleware_url.rstrip("/")
    fb_base = (settings.bcc_fallback_url or "").strip().rstrip("/")
    res, fb_meta = await safe_get_with_fallback(
        f"{base}/v1/audit/spool/receipts",
        f"{fb_base}/v1/audit/spool/receipts" if fb_base else "",
        params={"limit": limit},
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    receipts = res.data.get("receipts", []) if res.ok and isinstance(res.data, dict) else []
    return {**res.to_meta(), **fb_meta, "receipts": receipts}


@router.post("/api/bcc/verify-token")
async def bcc_verify_token(
    body: dict[str, Any],
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = settings.bcc_middleware_url.rstrip("/")
    res = await safe_request(
        "POST",
        f"{base}/v1/bcc/verify_token",
        json_body=body,
        timeout=settings.upstream_timeout_seconds,
        client_factory=http_client_factory,
    )
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "BCC verify_token unavailable")


@router.get("/api/bcc/admin/clinical-allowlist", dependencies=[Depends(get_admin_user_id)])
async def bcc_admin_get_allowlist(settings: Settings = Depends(get_settings)) -> Any:
    headers = _require_bcc_admin_headers(settings)
    base = settings.bcc_middleware_url.rstrip("/")
    res = await safe_get(f"{base}/v1/admin/clinical-allowlist", headers=headers, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "BCC admin endpoint unavailable")


@router.put("/api/bcc/admin/clinical-allowlist", dependencies=[Depends(get_admin_user_id)])
async def bcc_admin_put_allowlist(body: dict[str, Any], settings: Settings = Depends(get_settings)) -> Any:
    headers = _require_bcc_admin_headers(settings)
    base = settings.bcc_middleware_url.rstrip("/")
    res = await safe_request("PUT", f"{base}/v1/admin/clinical-allowlist", headers=headers, json_body=body, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "BCC admin endpoint unavailable")


@router.post("/api/bcc/admin/reputation/sync", dependencies=[Depends(get_admin_user_id)])
async def bcc_admin_reputation_sync(settings: Settings = Depends(get_settings)) -> Any:
    headers = _require_bcc_admin_headers(settings)
    base = settings.bcc_middleware_url.rstrip("/")
    res = await safe_request("POST", f"{base}/v1/reputation/sync", headers=headers, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "BCC reputation sync unavailable")


@router.post("/api/bcc/admin/anchor/flush", dependencies=[Depends(get_admin_user_id)])
async def bcc_admin_anchor_flush(settings: Settings = Depends(get_settings)) -> Any:
    headers = _require_bcc_admin_headers(settings)
    base = settings.bcc_middleware_url.rstrip("/")
    res = await safe_request("POST", f"{base}/v1/bcc/anchor/flush", headers=headers, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "BCC anchor flush unavailable")


@router.post("/api/bcc/admin/spool/retry", dependencies=[Depends(get_admin_user_id)])
async def bcc_admin_spool_retry(settings: Settings = Depends(get_settings)) -> Any:
    headers = _require_bcc_admin_headers(settings)
    base = settings.bcc_middleware_url.rstrip("/")
    res = await safe_request("POST", f"{base}/v1/audit/spool/retry", headers=headers, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "BCC spool retry unavailable")


# --- Shield Snapshot (Render) ------------------------------------------------

@router.get("/api/shield/snapshot")
async def shield_live_snapshot(
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = (settings.shield_backend_url or "").strip().rstrip("/")
    fb_base = (settings.shield_fallback_url or "").strip().rstrip("/")
    if not base and not fb_base:
        return {
            "upstream_url": "",
            "state": "offline",
            "ok": False,
            "detail": "SHIELD_BACKEND_URL not configured",
            "auth_state": "unavailable",
        }
    tenant = settings.shield_tenant_id.strip()
    key = ("shield_snapshot", base, fb_base, tenant)
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}

    timeout = settings.upstream_timeout_seconds
    primary_base = base or fb_base
    secondary_base = fb_base if base else ""
    health_r, fb_meta = await safe_get_with_fallback(
        f"{primary_base}/api/shield/health",
        f"{secondary_base}/api/shield/health" if secondary_base else "",
        timeout=timeout,
        client_factory=http_client_factory,
    )
    active_base = (
        secondary_base
        if fb_meta.get("source_target") == "local_fallback" and secondary_base
        else primary_base
    )
    card_r = await safe_get(f"{active_base}/.well-known/agent.json", timeout=timeout, client_factory=http_client_factory)

    auth_headers = _shield_headers(settings)
    agents_data = None
    summary_data = None
    mesh_data = None
    commissioning_data = None
    trace_data = None
    cortex_outbox_data = None
    hermes_data = None
    opa_data = None
    exporter_data = None
    outcomes_data = None
    quality_data = None
    auth_state = "public_only" if health_r.ok else "unavailable"

    if auth_headers and tenant and health_r.ok:
        params = {"tenant_id": tenant}
        (
            agents_r,
            summary_r,
            mesh_r,
            comm_r,
            trace_r,
            outbox_r,
            hermes_r,
            opa_r,
            exporter_r,
            outcomes_r,
            quality_r,
        ) = await asyncio.gather(
            safe_get(f"{active_base}/api/shield/agents", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/dashboard-summary", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/mesh/status", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/commissioning-metrics", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/decision-trace", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/cortex-outbox", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/hermes-status", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/opa/policies", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/exporter-status", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/enforcement-outcomes", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/shield/detection-quality", headers=auth_headers, params=params, timeout=timeout, client_factory=http_client_factory),
        )
        if any(r.ok for r in (agents_r, summary_r, mesh_r)):
            auth_state = "authenticated"
        elif any(r.state == "auth_required" for r in (agents_r, summary_r)):
            auth_state = "auth_required"
        agents_data = agents_r.data if agents_r.ok else None
        summary_data = summary_r.data if summary_r.ok else None
        mesh_data = mesh_r.data if mesh_r.ok else None
        commissioning_data = comm_r.data if comm_r.ok else None
        trace_data = trace_r.data if trace_r.ok else None
        cortex_outbox_data = outbox_r.data if outbox_r.ok else None
        hermes_data = hermes_r.data if hermes_r.ok else None
        opa_data = opa_r.data if opa_r.ok else None
        exporter_data = exporter_r.data if exporter_r.ok else None
        outcomes_data = outcomes_r.data if outcomes_r.ok else None
        quality_data = quality_r.data if quality_r.ok else None

    payload = {
        "ontology_version": "0.7.0",
        "generated_at": _now_iso(),
        "cached": False,
        "upstream_url": active_base,
        **fb_meta,
        "primary_url": primary_base,
        "tenant_id": tenant or None,
        "state": health_r.state,
        "ok": health_r.ok,
        "latency_ms": health_r.latency_ms,
        "detail": health_r.detail,
        "auth_state": auth_state,
        "health": health_r.data if health_r.ok else None,
        "agent_card": card_r.data if card_r.ok else None,
        "agents": agents_data,
        "summary": summary_data,
        "mesh": mesh_data,
        "commissioning": commissioning_data,
        "decision_trace": trace_data,
        "cortex_outbox": cortex_outbox_data,
        "hermes": hermes_data,
        "opa": opa_data,
        "exporter_status": exporter_data,
        "enforcement_outcomes": outcomes_data,
        "detection_quality": quality_data,
    }
    cache_set(key, STATUS_CACHE_TTL, payload)
    return payload


@router.get("/api/shield/mesh/status")
async def shield_mesh_status_proxy(settings: Settings = Depends(get_settings)) -> Any:
    base = (settings.shield_backend_url or "").strip().rstrip("/")
    headers = _shield_headers(settings)
    if not base or not headers:
        raise HTTPException(status_code=503, detail="Shield proxy credentials not configured")
    params = {"tenant_id": settings.shield_tenant_id.strip()} if settings.shield_tenant_id.strip() else None
    res = await safe_get(f"{base}/api/shield/mesh/status", headers=headers, params=params, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "Shield mesh status unavailable")


@router.get("/api/shield/commissioning-metrics")
async def shield_commissioning_proxy(settings: Settings = Depends(get_settings)) -> Any:
    base = (settings.shield_backend_url or "").strip().rstrip("/")
    headers = _shield_headers(settings)
    if not base or not headers:
        raise HTTPException(status_code=503, detail="Shield proxy credentials not configured")
    params = {"tenant_id": settings.shield_tenant_id.strip()} if settings.shield_tenant_id.strip() else None
    res = await safe_get(f"{base}/api/shield/commissioning-metrics", headers=headers, params=params, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "Shield commissioning metrics unavailable")


@router.get("/api/shield/decision-trace")
async def shield_decision_trace_proxy(settings: Settings = Depends(get_settings)) -> Any:
    base = (settings.shield_backend_url or "").strip().rstrip("/")
    headers = _shield_headers(settings)
    if not base or not headers:
        raise HTTPException(status_code=503, detail="Shield proxy credentials not configured")
    params = {"tenant_id": settings.shield_tenant_id.strip()} if settings.shield_tenant_id.strip() else None
    res = await safe_get(f"{base}/api/shield/decision-trace", headers=headers, params=params, timeout=settings.upstream_timeout_seconds, client_factory=http_client_factory)
    if res.ok:
        return res.data
    raise HTTPException(status_code=503, detail=res.detail or "Shield decision trace unavailable")


# --- Super-Cortex Snapshot (Render) ------------------------------------------

@router.get("/cortex-api/api/snapshot")
async def cortex_live_snapshot(
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    base = (settings.cortex_url or "").strip().rstrip("/")
    fb_base = (settings.cortex_fallback_url or "").strip().rstrip("/")
    if not base and not fb_base:
        return {
            "upstream_url": "",
            "state": "offline",
            "ok": False,
            "detail": "CORTEX_URL not configured",
            "auth_state": "unavailable",
        }
    key = ("cortex_snapshot", base, fb_base, bool(settings.cortex_api_key.strip()).__str__())
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}

    timeout = settings.upstream_timeout_seconds
    sub_timeout = min(timeout, 4.0)
    primary_base = base or fb_base
    secondary_base = fb_base if base else ""
    health_r, fb_meta = await safe_get_with_fallback(
        f"{primary_base}/healthz",
        f"{secondary_base}/healthz" if secondary_base else "",
        timeout=sub_timeout,
        client_factory=http_client_factory,
    )
    active_base = (
        secondary_base
        if fb_meta.get("source_target") == "local_fallback" and secondary_base
        else primary_base
    )
    card_r = await safe_get(
        f"{active_base}/.well-known/agent-card.json",
        timeout=sub_timeout,
        client_factory=http_client_factory,
    )

    auth_headers = _cortex_headers(settings)
    status_data = None
    audit_data = None
    strata_data = None
    agents_data = None
    sessions_data = None
    actions_data = None
    analytics_data = None
    auth_state = "public_only" if health_r.ok else "unavailable"
    sub_detail: str | None = None
    state = health_r.state

    if auth_headers and health_r.ok:
        st_r, au_r, str_r, ag_r, se_r, ac_r, an_r = await asyncio.gather(
            safe_get(f"{active_base}/api/status", headers=auth_headers, timeout=sub_timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/audit", headers=auth_headers, timeout=sub_timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/v2/strata-snapshot", headers=auth_headers, timeout=sub_timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/agents", headers=auth_headers, timeout=sub_timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/sessions", headers=auth_headers, timeout=sub_timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/actions", headers=auth_headers, params={"limit": 30}, timeout=sub_timeout, client_factory=http_client_factory),
            safe_get(f"{active_base}/api/analytics/summary", headers=auth_headers, timeout=sub_timeout, client_factory=http_client_factory),
        )
        if any(r.ok for r in (st_r, au_r, ag_r)):
            auth_state = "authenticated"
        elif any(r.state == "auth_required" for r in (st_r, ag_r)):
            auth_state = "auth_required"
        if not st_r.ok and auth_state != "auth_required":
            state = "degraded"
            sub_detail = st_r.detail or "Cortex /api/status timed out or failed"
        status_data = st_r.data if st_r.ok else None
        audit_data = au_r.data if au_r.ok else None
        strata_data = str_r.data if str_r.ok else None
        agents_data = ag_r.data if ag_r.ok else None
        sessions_data = se_r.data if se_r.ok else None
        actions_data = ac_r.data if ac_r.ok else None
        analytics_data = an_r.data if an_r.ok else None

    payload = {
        "ontology_version": "0.7.0",
        "generated_at": _now_iso(),
        "cached": False,
        "upstream_url": active_base,
        **fb_meta,
        "primary_url": primary_base,
        "state": state,
        "ok": health_r.ok,
        "latency_ms": health_r.latency_ms,
        "detail": sub_detail or health_r.detail,
        "auth_state": auth_state,
        "health": health_r.data if health_r.ok else None,
        "agent_card": card_r.data if card_r.ok else None,
        "status": status_data,
        "audit": audit_data,
        "strata": strata_data,
        "agents": agents_data,
        "sessions": sessions_data,
        "actions": actions_data,
        "analytics": analytics_data,
    }
    cache_set(key, STATUS_CACHE_TTL, payload)
    return payload


# --- Unified System Snapshot (Render 4-Component Matrix) ---------------------

@router.get("/api/system/snapshot")
async def system_snapshot(
    refresh: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    o_base = settings.oracle_url.rstrip("/")
    o_fb = (settings.oracle_fallback_url or "").strip().rstrip("/")
    b_base = settings.bcc_middleware_url.rstrip("/")
    b_fb = (settings.bcc_fallback_url or "").strip().rstrip("/")
    key = ("system_snapshot", o_base, o_fb, b_base, b_fb, settings.shield_backend_url, settings.shield_fallback_url, settings.cortex_url, settings.cortex_fallback_url)
    if not refresh:
        cached = cache_get(key)
        if cached is not None:
            return {**cached, "cached": True}

    timeout = settings.upstream_timeout_seconds
    (
        (o_health, o_fb_meta),
        (b_health, b_fb_meta),
        shield_snap,
        cortex_snap,
    ) = await asyncio.gather(
        safe_get_with_fallback(
            f"{o_base}/healthz",
            f"{o_fb}/healthz" if o_fb else "",
            timeout=timeout,
            allow_plain_ok=True,
            client_factory=http_client_factory,
        ),
        safe_get_with_fallback(
            f"{b_base}/health",
            f"{b_fb}/health" if b_fb else "",
            timeout=timeout,
            client_factory=http_client_factory,
        ),
        shield_live_snapshot(refresh=refresh, settings=settings),
        cortex_live_snapshot(refresh=refresh, settings=settings),
    )

    o_active = o_fb if o_fb_meta.get("source_target") == "local_fallback" and o_fb else o_base
    b_active = b_fb if b_fb_meta.get("source_target") == "local_fallback" and b_fb else b_base

    o_snap, o_board, o_audit, o_unreg, b_spool = await asyncio.gather(
        safe_get(f"{o_active}/v1/agents/snapshot", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{o_active}/v1/leaderboard", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{o_active}/v1/audit-log", params={"limit": 15}, timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{o_active}/v1/shield/unregistered-agents", timeout=timeout, client_factory=http_client_factory),
        safe_get(f"{b_active}/v1/audit/spool/status", timeout=timeout, client_factory=http_client_factory),
    )

    snap_data = o_snap.data if o_snap.ok and isinstance(o_snap.data, dict) else None
    oracle_state = o_health.state if o_health.ok else o_snap.state
    if o_health.ok and not o_snap.ok:
        oracle_state = "degraded"
    bcc_state = b_health.state
    if b_health.ok and not b_spool.ok:
        bcc_state = "degraded"

    payload = {
        "ontology_version": "0.7.0",
        "generated_at": _now_iso(),
        "cached": False,
        "oracle": {
            "upstream_url": o_active,
            **o_fb_meta,
            "primary_url": o_base,
            "state": oracle_state,
            "ok": o_health.ok,
            "latency_ms": o_health.latency_ms,
            "detail": o_health.detail or (o_snap.detail if not o_snap.ok else None),
            "directory": snap_data,
            "leaderboard": o_board.data if o_board.ok and isinstance(o_board.data, list) else [],
            "audit_log": o_audit.data if o_audit.ok and isinstance(o_audit.data, list) else [],
            "unregistered_agents": o_unreg.data if o_unreg.ok and isinstance(o_unreg.data, list) else [],
        },
        "bcc": {
            "upstream_url": b_active,
            **b_fb_meta,
            "primary_url": b_base,
            "state": bcc_state,
            "ok": b_health.ok,
            "latency_ms": b_health.latency_ms,
            "detail": b_health.detail or (b_spool.detail if not b_spool.ok else None),
            "health": b_health.data if b_health.ok else None,
            "spool": b_spool.data if b_spool.ok else None,
        },
        "shield": shield_snap,
        "cortex": cortex_snap,
    }
    cache_set(key, STATUS_CACHE_TTL, payload)
    return payload
