"""The v0.8 ontology guardrail for agent registration.

One shared vocabulary for the same actor across Shield, Cortex, Console and the
Oracle: exactly one current DID and one display name. Tenancy is no longer an
agent->tenant edge (``xb:withinTenant`` was removed in v0.8); it is
``xb:FleetMembership``, checked separately from registration. These tests pin
the accept/reject behaviour the /agent-registration/validate endpoint exposes.
"""

from __future__ import annotations

import pytest

from app.ontology_validation import (
    OntologyGuardUnavailable,
    validate_agent_registration,
    validate_erc8004_binding,
)

SUBJECT_DID = "did:integrity:agent:jjszoehypxtdwcye536ybwyzhy"
LEGACY_DID = "did:integrity:" + "a" * 64


def _validate(payload: dict) -> dict:
    try:
        return validate_agent_registration(payload)
    except OntologyGuardUnavailable as exc:  # optional extra not installed
        pytest.skip(str(exc))


def test_subject_did_with_tenant_conforms() -> None:
    result = _validate(
        {"did": SUBJECT_DID, "display_name": "Nurse Rachel", "tenant_id": "jacob-v-universe-org"}
    )
    assert result["conforms"] is True
    assert result["shape"] == "agent-registration"
    assert result["ontology_version"] == "0.8.0"
    assert result["reasons"] == []


def test_legacy_key_did_still_conforms() -> None:
    result = _validate({"agent_did": LEGACY_DID, "name": "Shield Local", "tenant": "tenant-a"})
    assert result["conforms"] is True


def test_malformed_did_and_missing_fields_are_rejected() -> None:
    result = _validate({"did": "not-a-did", "display_name": "", "tenant_id": ""})
    assert result["conforms"] is False
    paths = {reason["path"] for reason in result["reasons"]}
    # v0.8: the DID constraint is xb:currentDid; xb:did/xb:withinTenant are gone.
    assert any(path.endswith("#currentDid") for path in paths)
    assert any(path.endswith("#displayName") for path in paths)
    assert not any(path.endswith("#withinTenant") for path in paths)


def test_tenant_is_not_required_by_registration_shape() -> None:
    """v0.8: tenancy is FleetMembership, not a registration property."""
    result = _validate({"did": SUBJECT_DID, "display_name": "No Tenant"})
    assert result["conforms"] is True


def _validate_erc8004(payload: dict) -> dict:
    try:
        return validate_erc8004_binding(payload)
    except OntologyGuardUnavailable as exc:
        pytest.skip(str(exc))


def test_erc8004_verified_binding_conforms() -> None:
    result = _validate_erc8004(
        {
            "subject_did": SUBJECT_DID,
            "chain_id": 84532,
            "identity_registry_address": "0x8004A818BFB912233c491871b3d84c89A494BD9e",
            "agent_token_id": "11430",
            "binding_status": "verified",
            "verified_at": "2026-12-19T21:24:37Z",
            "nft_owner_address": "0xa36b464bc67fbc22dbd4e2b1b355c838374a9026",
            "registration_sha256": "c" * 64,
        }
    )
    assert result["conforms"] is True
    assert result["shape"] == "erc8004-binding"
    assert result["ontology_version"] == "0.8.0"


def test_erc8004_verified_without_timestamp_rejected() -> None:
    result = _validate_erc8004(
        {
            "subject_did": SUBJECT_DID,
            "chain_id": 84532,
            "registry": "0x8004A818BFB912233c491871b3d84c89A494BD9e",
            "token_id": "11430",
            "binding_state": "BindingVerified",
        }
    )
    assert result["conforms"] is False
    assert result["reasons"]
