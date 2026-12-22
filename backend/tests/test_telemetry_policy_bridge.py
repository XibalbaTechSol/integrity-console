"""Telemetry summary + Shield policy proxy: honest-empty / fail-closed behavior."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import oracle_routes


@pytest.mark.asyncio
async def test_policy_proxy_fails_closed_when_unconfigured() -> None:
    settings = SimpleNamespace(shield_backend_url="", shield_admin_token="", shield_timeout_seconds=5)
    with pytest.raises(HTTPException) as exc:
        await oracle_routes._shield_proxy(settings, "GET", "/api/shield/nurse-rachel/policy-pack")
    assert exc.value.status_code == 503
    assert "unavailable" in exc.value.detail


@pytest.mark.asyncio
async def test_policy_deploy_rejects_empty_raw_before_proxy() -> None:
    settings = SimpleNamespace(
        shield_backend_url="https://shield.example", shield_admin_token="t",
        shield_timeout_seconds=5, shield_tenant_id="tenant-a",
    )
    with pytest.raises(HTTPException) as exc:
        await oracle_routes.shield_put_policy_doc("tenant-a", "*", {"raw": "  "}, settings=settings)
    assert exc.value.status_code == 422
