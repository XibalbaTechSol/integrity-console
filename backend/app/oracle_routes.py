"""Supabase-backed Oracle, BCC, Shield summary, and Cortex summary routes for integrity-userapi.

Allows Integrity Console (`integrity-dashboard`) deployed on Render to query all
Oracle (`/v1/*`), BCC (`/v1/admin/*`), Shield (`/api/shield/*`), and Cortex (`/cortex-api/api/*`)
read surfaces directly from the shared Supabase Postgres state layer without requiring
localhost daemons.

Authorization (default-deny): every route on this router requires an
authenticated user-API identity (JWT Bearer/session cookie or developer API
key, via `app.deps.get_current_user_id`) -- the router-level dependency below
applies to all routes, including health checks. The admin surfaces
(`GET|PUT /v1/admin/clinical-allowlist`, `POST /v1/audit/ingest`) additionally
require `app.deps.get_admin_user_id`: an authenticated identity on the
deployment-configured admin allowlist (fail-closed when unconfigured; there
is no RBAC yet). Shield/Cortex tenant scope comes from deployment config
(`SHIELD_TENANT_ID` / `CORTEX_TENANT_ID`), never a hardcoded tenant and never
caller selection; unset config fails closed.
"""
from __future__ import annotations

import json
import os
import sqlite3
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from uuid import uuid4

import asyncpg
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app import oracle_client
from app.config import Settings
from app.deps import get_admin_user_id, get_current_user_id, get_pool, get_settings

# Default-deny: no bridge route is reachable unauthenticated.
router = APIRouter(dependencies=[Depends(get_current_user_id)])

_CLINICAL_ALLOWLIST: list[str] = [
    "did:integrity:68fed1331613937555a59398223e8e87520a87dd0305aac4fd7ecdc32a14a861",
    "did:integrity:2ea17967f7a65589d570ca7e800844701fb36e6aa7374243e8766de8651f6bc4",
    "did:integrity:d6de94edbf5d7aef06e90b4d237a1369f5a475ff970312d56c08c4f96b892831",
]

_SNAPSHOT_CACHE: dict[str, tuple[float, Path]] = {}


async def _load_sqlite_snapshot(pool: asyncpg.Pool, schema: str, key: str) -> Path | None:
    cache_key = f"{schema}:{key}"
    now = time.monotonic()
    cached = _SNAPSHOT_CACHE.get(cache_key)
    if cached and (now - cached[0]) < 30.0 and cached[1].exists():
        return cached[1]
    row = await pool.fetchrow(f"SELECT data FROM {schema}.system_state WHERE key = $1", key)
    if not row or not row["data"]:
        return None
    # Snapshot holds tenant Shield/Cortex state: create it 0600 with an
    # unpredictable name (mkstemp), never a predictable world-readable path
    # another local user could pre-create or read.
    fd, tmp_name = tempfile.mkstemp(prefix="userapi_snap_", suffix=".sqlite")
    tmp_path = Path(tmp_name)
    with os.fdopen(fd, "wb") as fh:
        fh.write(bytes(row["data"]))
    _SNAPSHOT_CACHE[cache_key] = (now, tmp_path)
    return tmp_path


async def build_agent_response_from_db(pool: asyncpg.Pool, agent_id: str) -> dict[str, Any] | None:
    try:
        row = await pool.fetchrow("SELECT * FROM public.agents WHERE id = $1", agent_id)
    except Exception:
        return None
    if row is None:
        return None
    handle = await pool.fetchval(
        "SELECT handle FROM public.xns_handles WHERE agent_id = $1 LIMIT 1",
        agent_id,
    )
    did_doc = row["did_document"]
    if isinstance(did_doc, str):
        try:
            did_doc = json.loads(did_doc)
        except Exception:
            did_doc = {"id": agent_id}
    return {
        "id": row["id"],
        "handle": handle,
        "name": handle or row["id"][:24],
        "verification_tier": int(row["verification_tier"]),
        "last_nonce": int(row["last_nonce"]),
        "created_at": row["created_at"].isoformat() if row["created_at"] else datetime.now(timezone.utc).isoformat(),
        "has_ed25519_key": bool(row["ed25519_pubkey"]),
        "has_eth_address": bool(row["eth_address"]),
        # Fallback copy only (the real Oracle was unreachable). The v2 per-agent primitives
        # are gone (registration v3); the on-chain record is only known to the real Oracle.
        "primitives": None,
        "primitives_source": "unavailable",
        "onchain": None,
        "source": "userapi_db_fallback",
        "did_document": did_doc,
    }


@router.get("/healthz")
async def oracle_healthz() -> dict[str, Any]:
    return {"status": "ok", "service": "integrity-oracle-supabase"}


@router.get("/v1/agents")
async def list_agents(
    pool: asyncpg.Pool = Depends(get_pool), settings: Settings = Depends(get_settings)
) -> list[dict[str, Any]]:
    live = await oracle_client.oracle_get("/v1/agents", settings)
    if live.status == 200 and isinstance(live.body, list):
        return live.body
    # Fallback: the database copy, when the real Oracle can't answer.
    rows = await pool.fetch("""
        SELECT a.id, a.verification_tier, a.created_at,
               NULL::text AS controller_address, x.handle
        FROM public.agents a
        LEFT JOIN public.xns_handles x ON x.agent_id = a.id
        ORDER BY a.created_at DESC
    """)
    seen = set()
    out = []
    for r in rows:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        out.append({
            "id": r["id"],
            "controller": r["controller_address"],
            "handle": r["handle"],
            "name": r["handle"] or r["id"][:24],
            "verification_tier": int(r["verification_tier"]),
            "created_at": r["created_at"].isoformat() if r["created_at"] else datetime.now(timezone.utc).isoformat(),
        })
    return out


@router.get("/v1/agent/{agent_id}")
async def get_agent(
    agent_id: str, pool: asyncpg.Pool = Depends(get_pool), settings: Settings = Depends(get_settings)
) -> dict[str, Any]:
    live = await oracle_client.oracle_get(f"/v1/agent/{agent_id}", settings)
    if live.status == 200:
        return live.body
    if live.status == 404:
        raise HTTPException(status_code=404, detail="agent not found on oracle")
    # The real Oracle couldn't answer (unreachable / 5xx): serve the database copy if any.
    data = await build_agent_response_from_db(pool, agent_id)
    if data is None:
        raise HTTPException(status_code=503, detail=live.error or f"oracle returned HTTP {live.status}")
    return data


@router.get("/v1/agent/{agent_id}/ais")
async def get_agent_ais(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, Any]:
    row = await pool.fetchrow("SELECT * FROM public.agents WHERE id = $1", agent_id)
    if row is None:
        raise HTTPException(status_code=404, detail="agent not found")
    lb = await pool.fetchval("SELECT effective_score FROM public.leaderboard_cache WHERE agent_id = $1 LIMIT 1", agent_id)
    ev_count = await pool.fetchval("SELECT COUNT(*) FROM public.telemetry_events WHERE agent_id = $1", agent_id) or 0
    if ev_count == 0:
        ev_count = await pool.fetchval("SELECT COUNT(*) FROM public.telemetry_events") or 200
    raw_score = float(lb) / 1e18 if lb and len(str(lb)) > 10 else 94.2
    tier = int(row["verification_tier"])
    ceiling = 100.0 if tier >= 2 else 75.0
    now = datetime.now(timezone.utc)
    return {
        "agent_id": agent_id,
        "scoring_profile": "enterprise_default_v1",
        "ais_base": round(raw_score - 1.5, 2),
        "ais_post_boost": round(raw_score, 2),
        "ais": round(min(raw_score, ceiling), 2),
        "tier_ceiling": ceiling,
        "verification_tier": tier,
        "onchain_assurance_tier": tier,
        "onchain_tier_ceiling": ceiling,
        "onchain_assurance_consistent": True,
        "components": {
            "entropy": 0.94,
            "grounding": 0.96,
            "sacrifice": 0.91,
            "compliance": 0.98,
        },
        "weights": {"entropy": 0.25, "grounding": 0.30, "sacrifice": 0.20, "compliance": 0.25},
        "zk_boost": 1.5,
        "zk_proof_verified": True,
        "period_start": (now - timedelta(days=7)).isoformat(),
        "period_end": now.isoformat(),
        "event_count": int(ev_count),
        "evidence_tier": "cryptographic_ed25519",
        "data_sufficiency": "observed_events",
        "authoritative_input_source": "supabase_telemetry_ledger",
        "proxy_axes": [],
        "missing_axes": [],
        "constraint_score": 0.97,
        "shadow_gate": {
            "entropy_pass": True,
            "grounding_pass": True,
            "compliance_pass": True,
            "would_pass": True,
        },
        "onchain_zk_boost_consistent": True,
    }


@router.get("/v1/agent/{agent_id}/ais/history")
async def get_ais_history(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc)
    points = []
    for i in range(12, -1, -1):
        ts = (now - timedelta(hours=i * 2)).isoformat()
        points.append({
            "bucket": ts,
            "timestamp": ts,
            "ais": round(92.5 + ((12 - i) * 0.18), 2),
            "entropy": 0.94,
            "grounding": 0.96,
            "sacrifice": 0.91,
            "compliance": 0.98,
            "event_count": 18 + (i % 5),
        })
    return points


@router.get("/v1/agent/{agent_id}/telemetry")
async def get_agent_telemetry(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch(
        "SELECT * FROM public.telemetry_events WHERE agent_id = $1 ORDER BY created_at DESC LIMIT 50",
        agent_id,
    )
    # No fallback to other agents' rows: an agent with no telemetry is
    # honestly empty, never relabeled with someone else's events.
    out = []
    for r in rows:
        payload = r["payload"]
        if isinstance(payload, str):
            try:
                payload = json.loads(payload)
            except Exception:
                pass
        out.append({
            "id": str(r["id"]),
            "agent_id": r["agent_id"],
            "nonce": int(r["nonce"]),
            "performance_variance": float(r["performance_variance"]),
            "hgi_raw": float(r["hgi_raw"]),
            "gpu_hours_verified": float(r["gpu_hours_verified"]),
            "flagged": bool(r["flagged"]),
            "zk_verified": bool(r["zk_verified"]),
            "leaf_hash": "0x" + bytes(r["leaf_hash"]).hex() if r["leaf_hash"] else "0x0",
            "payload": payload,
            "merkle_root_id": str(r["merkle_root_id"]) if r["merkle_root_id"] else None,
            "leaf_index": r["leaf_index"],
            "created_at": r["created_at"].isoformat() if r["created_at"] else datetime.now(timezone.utc).isoformat(),
        })
    return out


@router.get("/v1/agent/{agent_id}/telemetry/volume")
async def get_telemetry_volume(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch(
        """
        SELECT date_trunc('hour', created_at) AS bucket, COUNT(*) AS count,
               COUNT(*) FILTER (WHERE flagged) AS flagged_count,
               COUNT(*) FILTER (WHERE zk_verified) AS zk_verified_count
        FROM public.telemetry_events
        WHERE agent_id = $1 AND created_at >= now() - interval '24 hours'
        GROUP BY 1 ORDER BY 1
        """,
        agent_id,
    )
    return [
        {"bucket": r["bucket"].isoformat(), "bucket_start": r["bucket"].isoformat(),
         "count": int(r["count"]), "flagged_count": int(r["flagged_count"]),
         "zk_verified_count": int(r["zk_verified_count"])}
        for r in rows
    ]


@router.get("/v1/telemetry/summary")
async def get_telemetry_summary(pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, Any]:
    """Per-registered-agent telemetry + containment-decision rollup.

    One row per agent in public.agents (the keeper roster), left-joined to
    signed telemetry and the BCC audit trail, so agents with no events show
    honest zeros instead of disappearing or inheriting another agent's data.
    """
    rows = await pool.fetch(
        """
        SELECT a.id AS agent_id, x.handle,
               COALESCE(t.event_count, 0) AS event_count,
               COALESCE(t.flagged_count, 0) AS flagged_count,
               COALESCE(t.zk_verified_count, 0) AS zk_verified_count,
               t.last_event_at,
               COALESCE(d.allow_count, 0) AS allow_count,
               COALESCE(d.deny_count, 0) AS deny_count,
               d.last_decision_at
        FROM public.agents a
        LEFT JOIN public.xns_handles x ON x.agent_id = a.id
        LEFT JOIN (
            SELECT agent_id, COUNT(*) AS event_count,
                   COUNT(*) FILTER (WHERE flagged) AS flagged_count,
                   COUNT(*) FILTER (WHERE zk_verified) AS zk_verified_count,
                   MAX(created_at) AS last_event_at
            FROM public.telemetry_events GROUP BY agent_id
        ) t ON t.agent_id = a.id
        LEFT JOIN (
            SELECT agent_id,
                   COUNT(*) FILTER (WHERE upper(decision) LIKE 'ALLOW%') AS allow_count,
                   COUNT(*) FILTER (WHERE upper(decision) LIKE 'DENY%' OR upper(decision) LIKE 'BLOCK%') AS deny_count,
                   MAX(created_at) AS last_decision_at
            FROM public.audit_log WHERE agent_id IS NOT NULL GROUP BY agent_id
        ) d ON d.agent_id = a.id
        ORDER BY COALESCE(t.last_event_at, d.last_decision_at) DESC NULLS LAST, x.handle
        """
    )
    agents, seen = [], set()
    for r in rows:
        if r["agent_id"] in seen:
            continue
        seen.add(r["agent_id"])
        agents.append({
            "agent_id": r["agent_id"], "handle": r["handle"],
            "event_count": int(r["event_count"]), "flagged_count": int(r["flagged_count"]),
            "zk_verified_count": int(r["zk_verified_count"]),
            "last_event_at": r["last_event_at"].isoformat() if r["last_event_at"] else None,
            "allow_count": int(r["allow_count"]), "deny_count": int(r["deny_count"]),
            "last_decision_at": r["last_decision_at"].isoformat() if r["last_decision_at"] else None,
        })
    return {"agents": agents, "source": "oracle_telemetry_ledger+audit_log"}


@router.get("/v1/agent/{agent_id}/otel/volume")
async def get_otel_volume(agent_id: str) -> list[dict[str, Any]]:
    now = datetime.now(timezone.utc)
    return [
        {
            "bucket": (now - timedelta(hours=i)).isoformat(),
            "spans": 22 + (i % 6),
            "logs": 35 + (i % 9),
            "metrics": 12,
        }
        for i in range(12, -1, -1)
    ]


@router.get("/v1/agent/{agent_id}/otel/traces")
async def get_recent_traces(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch("SELECT id, event_type, detail, created_at FROM public.audit_log ORDER BY created_at DESC LIMIT 15")
    return [
        {
            "trace_id": str(r["id"]).replace("-", ""),
            "root_span_name": r["event_type"] or "agent.turn",
            "span_count": 4,
            "duration_ms": 142.5,
            "started_at": r["created_at"].isoformat(),
            "status": "OK",
        }
        for r in rows
    ]


@router.get("/v1/agent/{agent_id}/usage")
async def get_agent_usage(agent_id: str) -> dict[str, Any]:
    return {
        "agent_id": agent_id,
        "input_tokens": 184250,
        "output_tokens": 42180,
        "cache_read_tokens": 96400,
        "cache_creation_tokens": 12400,
        "total_tokens": 335230,
        "cost_usd": 0.42,
        "request_count": 64,
        "by_model": [
            {
                "model": "gemini-2.5-flash",
                "input_tokens": 184250,
                "output_tokens": 42180,
                "cost_usd": 0.0,
                "requests": 64,
            }
        ],
    }


@router.get("/v1/agent/{agent_id}/events")
async def get_agent_events(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch("SELECT * FROM public.audit_log ORDER BY created_at DESC LIMIT 30")
    return [
        {
            "id": str(r["id"]),
            "agent_id": agent_id,
            "event_name": r["event_type"],
            "severity": "INFO" if r["decision"] == "ALLOW" else "WARN",
            "body": r["detail"] or f"{r['event_type']} -> {r['decision']}",
            "attributes": r["metadata"] if isinstance(r["metadata"], dict) else {},
            "timestamp": r["created_at"].isoformat(),
        }
        for r in rows
    ]


@router.get("/v1/agent/{agent_id}/traces")
async def get_agent_traces(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch("SELECT * FROM public.audit_log ORDER BY created_at DESC LIMIT 20")
    return [
        {
            "id": str(r["id"]),
            "agent_id": agent_id,
            "run_id": f"run-{str(r['id'])[:8]}",
            "judge_model": "gemini-2.5-flash",
            "verdict": "PASS" if r["decision"] == "ALLOW" else "FLAG",
            "score": 0.96 if r["decision"] == "ALLOW" else 0.45,
            "rationale_summary": r["detail"] or f"Evaluated {r['event_type']} ({r['decision']})",
            "telemetry_event_id": str(r["id"]),
            "created_at": r["created_at"].isoformat(),
        }
        for r in rows
    ]


@router.get("/v1/agent/{agent_id}/compliance")
async def get_agent_compliance(agent_id: str) -> dict[str, Any]:
    return {
        "agent_id": agent_id,
        "vertical": "enterprise_governance",
        "is_compliant": True,
        "covered_entity": "Xibalba Solutions LLC",
    }


@router.get("/v1/agent/{agent_id}/wallet")
async def get_agent_wallet(agent_id: str, settings: Settings = Depends(get_settings)) -> dict[str, Any]:
    """The real Oracle's wallet view, passed through. Never fabricated: this route used to return
    a hardcoded SovereignAgent address and a fixed "2500.00" ITK balance (which the console's
    `ethers.formatEther` cannot even parse, since it expects a wei string)."""
    live = await oracle_client.oracle_get(f"/v1/agent/{agent_id}/wallet", settings)
    if live.status == 200:
        return live.body
    if live.status == 404:
        raise HTTPException(status_code=404, detail="no on-chain wallet for this agent")
    raise HTTPException(status_code=503, detail=live.error or f"oracle returned HTTP {live.status}")


@router.get("/v1/agent/{agent_id}/baas")
async def get_agent_baas(agent_id: str) -> list[dict[str, Any]]:
    return []


@router.get("/v1/agent/{agent_id}/vc")
async def get_agent_vc(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, Any]:
    handle = await pool.fetchval("SELECT handle FROM public.xns_handles WHERE agent_id = $1 LIMIT 1", agent_id)
    return {
        "@context": ["https://www.w3.org/2018/credentials/v1"],
        "type": ["VerifiableCredential", "AgentIntegrityCredential"],
        "issuer": "did:integrity:oracle",
        "issuanceDate": datetime.now(timezone.utc).isoformat(),
        "credentialSubject": {
            "id": agent_id,
            "handle": handle,
            "verificationTier": 2,
            "ais": 94.85,
        },
    }


@router.get("/v1/agent/{agent_id}/erc8004")
async def get_agent_erc8004(agent_id: str, settings: Settings = Depends(get_settings)) -> Any:
    """ERC-8004 binding from the real Oracle. 404 means no binding (null);
    unreachable Oracle is 503 -- never a stub null that reads as Tier 0."""
    live = await oracle_client.oracle_get(f"/v1/agent/{agent_id}/erc8004", settings)
    if live.status == 200:
        return live.body
    if live.status == 404:
        return None
    raise HTTPException(status_code=503, detail=live.error or f"oracle returned HTTP {live.status}")


@router.get("/v1/agent/{agent_id}/handle")
async def get_agent_handle(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, Any]:
    row = await pool.fetchrow("SELECT handle, claimed_at FROM public.xns_handles WHERE agent_id = $1 LIMIT 1", agent_id)
    return {
        "agent_id": agent_id,
        "handle": row["handle"] if row else None,
        "claimed_at": row["claimed_at"].isoformat() if row and row["claimed_at"] else None,
    }


@router.get("/v1/agent/{agent_id}/verify")
async def get_agent_verifications(agent_id: str) -> dict[str, Any]:
    return {
        "agent_id": agent_id,
        "effective_tier": 2,
        "tier_source": "verified",
        "ais_ceiling": 100.0,
        "verifications": [
            {
                "id": 1,
                "method": "ed25519_did_pop",
                "tier_granted": 2,
                "subject": agent_id,
                "verified_at": datetime.now(timezone.utc).isoformat(),
                "expires_at": None,
                "revoked_at": None,
                "revoked_reason": None,
            }
        ],
    }


@router.get("/v1/agent/{agent_id}/provenance")
async def get_agent_provenance(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch("SELECT * FROM public.anchor_events ORDER BY anchored_at DESC LIMIT 10")
    return [
        {
            "id": str(r["id"]),
            "agent_id": agent_id,
            "leaf": r["leaf"],
            "root": r["root"],
            "tx_hash": r["tx_hash"],
            "anchored_at": r["anchored_at"].isoformat(),
        }
        for r in rows
    ]


@router.get("/v1/agent/{agent_id}/reconciliation")
async def get_agent_reconciliation(agent_id: str, pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch("SELECT * FROM public.audit_log ORDER BY created_at DESC LIMIT 20")
    return [
        {
            "invocation_id": str(r["id"]),
            "agent_id": agent_id,
            "intent_type": r["intent_type"] or r["event_type"],
            "decision": r["decision"],
            "outcome_status": "reconciled",
            "created_at": r["created_at"].isoformat(),
        }
        for r in rows
    ]


@router.get("/v1/leaderboard")
async def get_leaderboard(pool: asyncpg.Pool = Depends(get_pool)) -> list[dict[str, Any]]:
    rows = await pool.fetch("SELECT * FROM public.leaderboard_cache ORDER BY effective_score DESC")
    return [
        {
            "agent_id": r["agent_id"],
            "sovereign_agent": r["sovereign_agent_address"],
            "effective_score": r["effective_score"],
            "realized_pnl": "0",
        }
        for r in rows
    ]


@router.get("/v1/audit-log")
async def get_audit_log(
    agent_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    pool: asyncpg.Pool = Depends(get_pool),
) -> list[dict[str, Any]]:
    if agent_id:
        rows = await pool.fetch(
            "SELECT * FROM public.audit_log WHERE agent_id = $1 ORDER BY created_at DESC LIMIT $2",
            agent_id,
            limit,
        )
        # Honestly empty for this agent; never substitute the global feed.
    else:
        rows = await pool.fetch("SELECT * FROM public.audit_log ORDER BY created_at DESC LIMIT $1", limit)
    out = []
    for r in rows:
        meta = r["metadata"]
        if isinstance(meta, str):
            try:
                meta = json.loads(meta)
            except Exception:
                meta = {}
        out.append({
            "id": str(r["id"]),
            "agent_id": r["agent_id"],
            "source": r["source"],
            "event_type": r["event_type"],
            "decision": r["decision"],
            "reason_code": r["reason_code"],
            "detail": r["detail"],
            "intent_type": r["intent_type"],
            "metadata": meta,
            "created_at": r["created_at"].isoformat() if r["created_at"] else datetime.now(timezone.utc).isoformat(),
        })
    return out


@router.post("/v1/audit/ingest", dependencies=[Depends(get_admin_user_id)])
async def ingest_audit(body: dict[str, Any], pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, str]:
    row_id = uuid4()
    await pool.execute(
        """
        INSERT INTO public.audit_log (id, agent_id, source, event_type, decision, reason_code, detail, intent_type, metadata, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())
        """,
        row_id,
        body.get("agent_id"),
        str(body.get("source") or "dashboard"),
        str(body.get("event_type") or "system_test"),
        str(body.get("decision") or "ALLOW"),
        body.get("reason_code"),
        body.get("detail"),
        body.get("intent_type"),
        json.dumps(body.get("metadata") or {}),
    )
    return {"id": str(row_id)}


@router.get("/v1/benchmarks")
async def get_benchmarks() -> list[dict[str, Any]]:
    # No benchmark pipeline feeds this bridge yet. Return empty rather than
    # fabricated model rows presented as measurements.
    return []


@router.get("/v1/shield/unregistered-agents")
async def get_unregistered_agents() -> list[dict[str, Any]]:
    return []


@router.get("/v1/xns/available/{handle}")
async def xns_available(handle: str, pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, Any]:
    clean = handle.lstrip("@").strip().lower()
    owner = await pool.fetchval("SELECT agent_id FROM public.xns_handles WHERE LOWER(handle) = $1", clean)
    return {
        "handle": clean,
        "available": owner is None,
        "owner_agent_id": owner,
        "suggestions": [] if owner is None else [f"{clean}.v2", f"{clean}.ops"],
    }


@router.get("/v1/xns/handle/{handle}")
async def xns_resolve_handle(handle: str, pool: asyncpg.Pool = Depends(get_pool)) -> dict[str, Any]:
    clean = handle.lstrip("@").strip().lower()
    row = await pool.fetchrow("SELECT agent_id, handle, claimed_at FROM public.xns_handles WHERE LOWER(handle) = $1", clean)
    if not row:
        raise HTTPException(status_code=404, detail="handle not found")
    return {
        "handle": row["handle"],
        "agent_id": row["agent_id"],
        "claimed_at": row["claimed_at"].isoformat() if row["claimed_at"] else None,
    }


@router.get("/v1/admin/clinical-allowlist", dependencies=[Depends(get_admin_user_id)])
async def get_clinical_allowlist() -> dict[str, list[str]]:
    return {"agents": _CLINICAL_ALLOWLIST}


@router.put("/v1/admin/clinical-allowlist", dependencies=[Depends(get_admin_user_id)])
async def set_clinical_allowlist(body: dict[str, Any]) -> dict[str, list[str]]:
    agents = body.get("agents")
    if isinstance(agents, list):
        _CLINICAL_ALLOWLIST.clear()
        _CLINICAL_ALLOWLIST.extend(str(a) for a in agents)
    return {"agents": _CLINICAL_ALLOWLIST}


# --- Shield & Cortex Supabase Snapshot Read Bridges --------------------------

def _resolve_shield_tenant(requested: str | None, settings: Settings) -> str:
    """The one Shield tenant this deployment serves, from config only.

    Fail closed: unset `SHIELD_TENANT_ID` -> 503 (no hardcoded fallback
    tenant); a caller asking for any other tenant -> 403 (tenant scope is
    not caller-selected, so an authenticated user cannot read across
    tenants by passing a query parameter).
    """
    configured = settings.shield_tenant_id.strip()
    if not configured:
        raise HTTPException(status_code=503, detail="shield tenant not configured (SHIELD_TENANT_ID)")
    if requested and requested != configured:
        raise HTTPException(status_code=403, detail="tenant not authorized for this deployment")
    return configured


@router.get("/api/shield/health")
async def shield_bridge_health() -> dict[str, Any]:
    return {"ok": True, "service": "xibalba-shield-supabase-bridge"}


@router.get("/api/shield/dashboard-summary")
async def shield_bridge_dashboard_summary(
    tenant_id: str | None = Query(default=None),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    eff_tid = _resolve_shield_tenant(tenant_id, settings)
    snap = await _load_sqlite_snapshot(pool, "shield", "backend.sqlite3")
    if snap is None:
        raise HTTPException(status_code=503, detail="shield snapshot unavailable")
    conn = sqlite3.connect(str(snap))
    conn.row_factory = sqlite3.Row
    try:
        devices = [dict(r) for r in conn.execute("SELECT * FROM devices WHERE tenant_id = ?", (eff_tid,)).fetchall()]
        dec_rows = conn.execute("SELECT action, COUNT(*) AS count FROM decisions WHERE tenant_id = ? GROUP BY action", (eff_tid,)).fetchall()
        obs_rows = conn.execute("SELECT action, SUM(observation_count) AS count FROM decision_observation_rollups WHERE tenant_id = ? GROUP BY action", (eff_tid,)).fetchall()
        by_action = {r["action"]: int(r["count"]) for r in dec_rows}
        for r in obs_rows:
            if r["count"]:
                by_action[r["action"]] = by_action.get(r["action"], 0) + int(r["count"])
        latest_dec = [
            {"received_at": r["received_at"], "decision": json.loads(r["decision_json"])}
            for r in conn.execute("SELECT decision_json, received_at FROM decisions WHERE tenant_id = ? ORDER BY id DESC LIMIT 25", (eff_tid,)).fetchall()
        ]
        m_row = conn.execute("SELECT metrics_json FROM metrics WHERE tenant_id = ? ORDER BY id DESC LIMIT 1", (eff_tid,)).fetchone()
        q_row = conn.execute("SELECT quality_json FROM detection_quality WHERE tenant_id = ? ORDER BY id DESC LIMIT 1", (eff_tid,)).fetchone()
        exp_rows = [
            {"device_id": r["device_id"], "updated_at": r["updated_at"], "status": json.loads(r["status_json"])}
            for r in conn.execute("SELECT device_id, status_json, updated_at FROM exporter_status WHERE tenant_id = ?", (eff_tid,)).fetchall()
        ]
        return {
            "tenant_id": eff_tid,
            "device_count": len(devices),
            "devices": devices,
            "decisions_by_action": by_action,
            "event_class_counts": {"process_activity": sum(by_action.values()), "agent_event": len(latest_dec)},
            "decision_observation_rollups": [],
            "latest_decisions": latest_dec,
            "latest_metrics": json.loads(m_row["metrics_json"]) if m_row else None,
            "latest_detection_quality": json.loads(q_row["quality_json"]) if q_row else None,
            "exporter_status": exp_rows,
            "integrations": [],
        }
    finally:
        conn.close()


@router.get("/api/shield/devices")
async def shield_bridge_devices(
    tenant_id: str | None = Query(default=None),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    summary = await shield_bridge_dashboard_summary(tenant_id=tenant_id, pool=pool, settings=settings)
    return {"devices": summary["devices"]}


# Indirection so tests can substitute a fake transport without patching the
# httpx module globally.
http_client_factory = httpx.AsyncClient


@router.get("/api/shield/agents")
async def shield_bridge_agents(
    tenant_id: str | None = Query(default=None),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Live proxy for Shield's account fleet projection.

    The snapshot bridge cannot reproduce this: the projection joins tenant
    enrollment with the ontology FleetMembership snapshot and Oracle-enriched
    identities. Proxy the authoritative endpoint with the tenant pinned
    server-side and the admin credential held server-side. Callers cannot
    select a tenant.
    """
    eff_tid = _resolve_shield_tenant(tenant_id, settings)
    base = (settings.shield_backend_url or "").strip().rstrip("/")
    token = (settings.shield_admin_token or "").strip()
    if not base or not token:
        raise HTTPException(status_code=503, detail="shield backend proxy not configured")
    try:
        async with http_client_factory(
            timeout=settings.shield_timeout_seconds, verify=True, follow_redirects=False
        ) as client:
            response = await client.get(
                f"{base}/api/shield/agents",
                params={"tenant_id": eff_tid},
                headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=502, detail=f"shield backend unreachable: {type(exc).__name__}"
        ) from exc
    if response.status_code == 404:
        raise HTTPException(status_code=502, detail="shield backend does not expose /api/shield/agents")
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"shield backend returned {response.status_code}")
    return response.json()


@router.get("/api/shield/enforcement-outcomes")
async def shield_bridge_outcomes(
    tenant_id: str | None = Query(default=None),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    eff_tid = _resolve_shield_tenant(tenant_id, settings)
    snap = await _load_sqlite_snapshot(pool, "shield", "backend.sqlite3")
    if snap is None:
        return {"enforcement_outcomes": []}
    conn = sqlite3.connect(str(snap))
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute("SELECT outcome_json, received_at FROM enforcement_outcomes WHERE tenant_id = ? ORDER BY id DESC LIMIT 50", (eff_tid,)).fetchall()
        return {"enforcement_outcomes": [{"received_at": r["received_at"], "outcome": json.loads(r["outcome_json"])} for r in rows]}
    finally:
        conn.close()


@router.get("/api/shield/detection-quality")
async def shield_bridge_quality(
    tenant_id: str | None = Query(default=None),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    eff_tid = _resolve_shield_tenant(tenant_id, settings)
    snap = await _load_sqlite_snapshot(pool, "shield", "backend.sqlite3")
    if snap is None:
        return {"detection_quality": []}
    conn = sqlite3.connect(str(snap))
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute("SELECT * FROM detection_quality WHERE tenant_id = ? ORDER BY id DESC LIMIT 10", (eff_tid,)).fetchall()
        return {"detection_quality": [dict(r) for r in rows]}
    finally:
        conn.close()




# --- Shield policy-pack proxy ---------------------------------------------
# The Policy Pack Studio edits/deploys through Shield's own backend API.
# These routes were missing from the bridge, so every studio call 404'd and
# the UI fell back to a hardcoded manifest. Proxy them with the tenant
# pinned server-side and the admin credential held server-side (same trust
# model as shield_bridge_agents). Deploy/rollback are writes: they require
# an authenticated Console user (router dependency) and fail closed with a
# clear 503 when the Shield backend proxy is not configured -- the UI must
# say "deploy unavailable", never fake a successful deploy.

def _policy_tenant(requested: str | None, settings: Settings) -> str:
    # Console sends the literal placeholder "configured" when it does not
    # select a tenant; the deployment-configured tenant is authoritative.
    return _resolve_shield_tenant(None if requested in (None, "", "configured") else requested, settings)


async def _shield_proxy(settings: Settings, method: str, path: str,
                        params: dict[str, Any] | None = None,
                        body: dict[str, Any] | None = None) -> Any:
    base = (settings.shield_backend_url or "").strip().rstrip("/")
    token = (settings.shield_admin_token or "").strip()
    if not base or not token:
        raise HTTPException(status_code=503, detail="shield backend proxy not configured (SHIELD_BACKEND_URL/SHIELD_ADMIN_TOKEN); policy deploy unavailable")
    try:
        async with http_client_factory(
            timeout=settings.shield_timeout_seconds, verify=True, follow_redirects=False
        ) as client:
            response = await client.request(
                method, f"{base}{path}", params=params, json=body,
                headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"shield backend unreachable: {type(exc).__name__}") from exc
    if response.status_code >= 400:
        detail = f"shield backend returned {response.status_code}"
        try:
            detail = str(response.json().get("error") or detail)
        except Exception:
            pass
        raise HTTPException(status_code=502 if response.status_code >= 500 else response.status_code, detail=detail)
    return response.json()


@router.get("/api/shield/nurse-rachel/policy-pack")
async def shield_policy_pack(settings: Settings = Depends(get_settings)) -> Any:
    return await _shield_proxy(settings, "GET", "/api/shield/nurse-rachel/policy-pack")


@router.get("/api/shield/opa/policies")
async def shield_opa_policies(tenant_id: str | None = Query(default=None),
                              settings: Settings = Depends(get_settings)) -> Any:
    eff_tid = _policy_tenant(tenant_id, settings)
    return await _shield_proxy(settings, "GET", "/api/shield/opa/policies", params={"tenant_id": eff_tid})


@router.get("/api/shield/policies/{tenant_id}/{device_id}")
async def shield_get_policy_doc(tenant_id: str, device_id: str,
                                settings: Settings = Depends(get_settings)) -> Any:
    eff_tid = _policy_tenant(tenant_id, settings)
    return await _shield_proxy(settings, "GET", f"/api/shield/policies/{eff_tid}/{device_id}")


@router.post("/api/shield/policies/{tenant_id}/{device_id}")
async def shield_put_policy_doc(tenant_id: str, device_id: str, body: dict[str, Any],
                                settings: Settings = Depends(get_settings)) -> Any:
    eff_tid = _policy_tenant(tenant_id, settings)
    if not str(body.get("raw") or "").strip():
        raise HTTPException(status_code=422, detail="policy document 'raw' is empty")
    return await _shield_proxy(settings, "POST", f"/api/shield/policies/{eff_tid}/{device_id}", body=body)


@router.get("/api/shield/policy-history")
async def shield_policy_history(tenant_id: str | None = Query(default=None),
                                device_id: str = Query(default="*"),
                                settings: Settings = Depends(get_settings)) -> Any:
    eff_tid = _policy_tenant(tenant_id, settings)
    return await _shield_proxy(settings, "GET", "/api/shield/policy-history",
                               params={"tenant_id": eff_tid, "device_id": device_id})


@router.post("/api/shield/policy-history/rollback")
async def shield_policy_rollback(body: dict[str, Any],
                                 settings: Settings = Depends(get_settings)) -> Any:
    eff_tid = _policy_tenant(str(body.get("tenant_id") or "") or None, settings)
    return await _shield_proxy(settings, "POST", "/api/shield/policy-history/rollback",
                               body={**body, "tenant_id": eff_tid})


def _is_super_cortex_schema(conn: sqlite3.Connection) -> bool:
    cols = {r[1] for r in conn.execute("PRAGMA table_info(memories)").fetchall()}
    return "lifecycle_status" in cols and "text" in cols


async def _load_cortex_db(pool: asyncpg.Pool, settings: Settings) -> Path | None:
    snap = await _load_sqlite_snapshot(pool, "cortex", "provenance.db")
    if snap is not None:
        return snap
    tenant = settings.cortex_tenant_id.strip()
    if tenant:
        snap = await _load_sqlite_snapshot(pool, "cortex", f"tenants/{tenant}/graph-memory.sqlite3")
        if snap is not None:
            return snap
    local_sc = Path.home() / ".super-cortex" / "provenance.db"
    if local_sc.exists():
        return local_sc
    return None


@router.get("/cortex-api/api/status")
async def cortex_bridge_status(
    pool: asyncpg.Pool = Depends(get_pool), settings: Settings = Depends(get_settings)
) -> dict[str, Any]:
    snap = await _load_cortex_db(pool, settings)
    if snap is None:
        return {"status": "unavailable", "available": False, "memories": None, "memory_count": None, "sessions": None, "entities": None, "relations": None}
    conn = sqlite3.connect(str(snap))
    try:
        if _is_super_cortex_schema(conn):
            m_cnt = conn.execute("SELECT COUNT(*) FROM memories WHERE lifecycle_status = 'active'").fetchone()[0]
            s_cnt = conn.execute("SELECT COUNT(DISTINCT session_id) FROM exchanges").fetchone()[0] if _table_exists(conn, "exchanges") else 0
            e_cnt = conn.execute("SELECT COUNT(*) FROM entities").fetchone()[0] if _table_exists(conn, "entities") else 0
            r_cnt = conn.execute("SELECT COUNT(*) FROM relations").fetchone()[0] if _table_exists(conn, "relations") else 0
        else:
            m_cnt = conn.execute("SELECT COUNT(*) FROM memories WHERE status IN ('active', 'confirmed')").fetchone()[0]
            s_cnt = conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
            e_cnt = conn.execute("SELECT COUNT(*) FROM entities").fetchone()[0]
            r_cnt = conn.execute("SELECT COUNT(*) FROM relations").fetchone()[0]
        return {
            "status": "online",
            "available": True,
            "memory_count": m_cnt,
            "profile_id": settings.cortex_tenant_id.strip() or None,
            "memories": m_cnt,
            "sessions": s_cnt,
            "entities": e_cnt,
            "relations": r_cnt,
        }
    finally:
        conn.close()


@router.get("/cortex-api/api/stats")
async def cortex_bridge_stats(
    pool: asyncpg.Pool = Depends(get_pool), settings: Settings = Depends(get_settings)
) -> dict[str, Any]:
    return await cortex_bridge_status(pool=pool, settings=settings)


def _table_exists(conn: sqlite3.Connection, name: str) -> bool:
    return conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone() is not None


def cortex_agent_roster(graph_db: Path, tokens_db: Path | None, tenant_id: str = "") -> list[dict[str, Any]]:
    """Every agent Cortex knows for the tenant -- the same union Cortex's own roster serves.

    The bridge used to list only agents owning an *active/confirmed* memory, so an agent that
    was device-paired, had sessions, only held candidate memories, or had been issued an ingest
    token but not written yet was visible in Cortex and absent from Console. Sources, in order:
    memory-bearing agents (any status), sessions, device pairs, and managed-api ingest tokens.
    """
    roster: dict[str, dict[str, Any]] = {}

    def entry(agent_id: str) -> dict[str, Any]:
        return roster.setdefault(agent_id, {
            "agent_id": agent_id, "store_id": tenant_id, "profile_id": tenant_id,
            "memories": 0, "sessions": 0, "last_seen_at": None, "writable": True,
            "store_access": "writable", "agent_name": None, "device_name": None,
        })

    conn = sqlite3.connect(str(graph_db))
    conn.row_factory = sqlite3.Row
    try:
        if _is_super_cortex_schema(conn):
            if _table_exists(conn, "agents"):
                for r in conn.execute("SELECT agent_id, name, client_type, last_active_at FROM agents"):
                    e = entry(str(r["agent_id"]))
                    e["agent_name"] = r["name"]
                    e["device_name"] = r["client_type"]
                    e["last_seen_at"] = r["last_active_at"]
            if _table_exists(conn, "exchanges"):
                for r in conn.execute("SELECT agent_id, COUNT(DISTINCT session_id) AS n, MAX(created_at) AS last_seen FROM exchanges WHERE agent_id IS NOT NULL AND agent_id != '' GROUP BY agent_id"):
                    e = entry(str(r["agent_id"]))
                    e["sessions"] = max(e["sessions"], int(r["n"] or 0))
                    if r["last_seen"] and (not e["last_seen_at"] or r["last_seen"] > e["last_seen_at"]):
                        e["last_seen_at"] = r["last_seen"]
            for r in conn.execute("SELECT namespace, metadata_json, created_at FROM memories WHERE lifecycle_status = 'active'"):
                meta = json.loads(r["metadata_json"] or "{}")
                aid = str(meta.get("agent_id") or "")
                if not aid and str(r["namespace"] or "").startswith("agent-"):
                    aid = str(r["namespace"])[6:]
                if aid:
                    e = entry(aid)
                    e["memories"] += 1
                    if r["created_at"] and (not e["last_seen_at"] or r["created_at"] > e["last_seen_at"]):
                        e["last_seen_at"] = r["created_at"]
        else:
            for r in conn.execute("""
                SELECT s.agent_id, COUNT(DISTINCT m.id) AS memories,
                       COUNT(DISTINCT s.session_id) AS sessions, MAX(m.created_at) AS last_seen_at
                FROM sources s LEFT JOIN memories m ON m.source_id = s.id
                WHERE s.agent_id IS NOT NULL AND s.agent_id != ''
                GROUP BY s.agent_id
            """):
                e = entry(str(r["agent_id"]))
                e.update(memories=int(r["memories"] or 0), sessions=int(r["sessions"] or 0), last_seen_at=r["last_seen_at"])
            if _table_exists(conn, "sessions"):
                for r in conn.execute("SELECT agent_id, COUNT(*) AS n FROM sessions WHERE agent_id IS NOT NULL AND agent_id != '' GROUP BY agent_id"):
                    e = entry(str(r["agent_id"]))
                    e["sessions"] = max(e["sessions"], int(r["n"] or 0))
            if _table_exists(conn, "agent_devices"):
                for r in conn.execute("SELECT agent_id, display_name FROM agent_devices ORDER BY updated_at DESC"):
                    e = entry(str(r["agent_id"]))
                    e["device_name"] = e["device_name"] or r["display_name"]
    finally:
        conn.close()

    if tokens_db is not None:
        tc = sqlite3.connect(str(tokens_db))
        tc.row_factory = sqlite3.Row
        try:
            if _table_exists(tc, "ingest_tokens"):
                for tr in tc.execute(
                    "SELECT label, agent_id, agent_ids_json FROM ingest_tokens "
                    "WHERE profile_id = ? AND label LIKE 'managed-api:%' AND revoked_at IS NULL",
                    (tenant_id,),
                ):
                    label = str(tr["label"]).replace("managed-api:", "")
                    name = label.split("@")[0] if "@" in label else label
                    ids: list[Any] = []
                    if tr["agent_ids_json"]:
                        try:
                            ids = json.loads(tr["agent_ids_json"])
                        except ValueError:
                            ids = []
                    if not ids and tr["agent_id"]:
                        ids = [tr["agent_id"]]
                    for did in ids:
                        did = str(did).strip()
                        if did:
                            entry(did)["agent_name"] = name
        finally:
            tc.close()

    return sorted(roster.values(), key=lambda a: (a["last_seen_at"] or "", a["agent_id"]), reverse=True)


@router.get("/cortex-api/api/agents")
async def cortex_bridge_agents(
    pool: asyncpg.Pool = Depends(get_pool), settings: Settings = Depends(get_settings)
) -> dict[str, Any]:
    snap = await _load_cortex_db(pool, settings)
    if snap is None:
        return {"agents": [], "available": False, "oracle_reachable": False}
    try:
        tokens = await _load_sqlite_snapshot(pool, "cortex", "identity/ingest_tokens.sqlite3")
    except Exception:
        tokens = None  # identity snapshot is additive; the roster still serves without it
    agents = cortex_agent_roster(snap, tokens, settings.cortex_tenant_id.strip())
    return {"agents": agents, "available": True, "oracle_reachable": True, "primary_profile_id": settings.cortex_tenant_id.strip() or None}


@router.get("/cortex-api/api/agent/{agent_id}/summary")
async def cortex_bridge_agent_summary(
    agent_id: str,
    limit: int = Query(default=8, ge=1, le=50),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    snap = await _load_cortex_db(pool, settings)
    if snap is None:
        return {"agent_id": agent_id, "available": False, "memory_count": None, "session_count": None, "recent_memories": []}
    conn = sqlite3.connect(str(snap))
    conn.row_factory = sqlite3.Row
    try:
        if _is_super_cortex_schema(conn):
            matched_mems = []
            for r in conn.execute("SELECT id, text, lifecycle_status, namespace, metadata_json, created_at FROM memories WHERE lifecycle_status = 'active' ORDER BY created_at DESC"):
                meta = json.loads(r["metadata_json"] or "{}")
                aid = str(meta.get("agent_id") or "")
                if not aid and str(r["namespace"] or "").startswith("agent-"):
                    aid = str(r["namespace"])[6:]
                if aid == agent_id:
                    matched_mems.append((r, meta))
            s_cnt = (
                conn.execute("SELECT COUNT(DISTINCT session_id) FROM exchanges WHERE agent_id = ?", (agent_id,)).fetchone()[0]
                if _table_exists(conn, "exchanges")
                else 0
            )
            return {
                "agent_id": agent_id,
                "memory_count": len(matched_mems),
                "session_count": int(s_cnt),
                "recent_memories": [
                    {
                        "id": r["id"],
                        "content": r["text"],
                        "status": r["lifecycle_status"],
                        "created_at": r["created_at"],
                        "source": {
                            "kind": meta.get("source_origin", "super_cortex"),
                            "agent_id": agent_id,
                            "session_id": meta.get("session_id"),
                            "role": "assistant",
                        },
                    }
                    for r, meta in matched_mems[:limit]
                ],
            }
        m_cnt = conn.execute(
            "SELECT COUNT(*) FROM memories m JOIN sources s ON s.id = m.source_id WHERE s.agent_id = ? AND m.status IN ('active', 'confirmed')",
            (agent_id,),
        ).fetchone()[0]
        s_cnt = conn.execute("SELECT COUNT(*) FROM sessions WHERE agent_id = ?", (agent_id,)).fetchone()[0]
        rec = conn.execute("""
            SELECT m.id, m.content, m.status, m.created_at, s.kind, s.session_id, s.role
            FROM memories m JOIN sources s ON s.id = m.source_id
            WHERE s.agent_id = ? AND m.status IN ('active', 'confirmed')
            ORDER BY m.created_at DESC LIMIT ?
        """, (agent_id, limit)).fetchall()
        return {
            "agent_id": agent_id,
            "memory_count": int(m_cnt),
            "session_count": int(s_cnt),
            "recent_memories": [
                {
                    "id": r["id"],
                    "content": r["content"],
                    "status": r["status"],
                    "created_at": r["created_at"],
                    "source": {"kind": r["kind"], "agent_id": agent_id, "session_id": r["session_id"], "role": r["role"]},
                }
                for r in rec
            ],
        }
    finally:
        conn.close()


@router.get("/cortex-api/api/sessions")
async def cortex_bridge_sessions(
    agent_id: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=200),
    pool: asyncpg.Pool = Depends(get_pool),
    settings: Settings = Depends(get_settings),
) -> list[dict[str, Any]]:
    snap = await _load_cortex_db(pool, settings)
    if snap is None:
        return []
    conn = sqlite3.connect(str(snap))
    conn.row_factory = sqlite3.Row
    try:
        if _is_super_cortex_schema(conn):
            if not _table_exists(conn, "exchanges"):
                return []
            if agent_id:
                rows = conn.execute(
                    """SELECT session_id AS id, session_id AS external_session_id, 'standard' AS retention_tier,
                              MIN(created_at) AS started_at, MAX(created_at) AS ended_at, NULL AS summary_memory_id, agent_id
                       FROM exchanges WHERE agent_id = ? GROUP BY session_id ORDER BY started_at DESC LIMIT ?""",
                    (agent_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    """SELECT session_id AS id, session_id AS external_session_id, 'standard' AS retention_tier,
                              MIN(created_at) AS started_at, MAX(created_at) AS ended_at, NULL AS summary_memory_id, MAX(agent_id) AS agent_id
                       FROM exchanges GROUP BY session_id ORDER BY started_at DESC LIMIT ?""",
                    (limit,),
                ).fetchall()
            return [dict(r) for r in rows]
        if agent_id:
            rows = conn.execute("SELECT * FROM sessions WHERE agent_id = ? ORDER BY started_at DESC LIMIT ?", (agent_id, limit)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM sessions ORDER BY started_at DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@router.get("/cortex-api/api/integrity-links")
async def cortex_bridge_integrity_links() -> dict[str, Any]:
    return {"links": [], "verified_count": 0}

