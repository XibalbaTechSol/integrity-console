"""The v0.7 ontology guardrail for agent registration.

One shared vocabulary for the same actor across Shield, Cortex, Console and the
Oracle: a canonical DID, one display name, one tenant. These tests pin the
accept/reject behaviour the /agent-registration/validate endpoint exposes.
"""

from __future__ import annotations

import pytest

from app.ontology_validation import (
    OntologyGuardUnavailable,
    validate_agent_registration,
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
    assert result["ontology_version"] == "0.7.0"
    assert result["reasons"] == []


def test_legacy_key_did_still_conforms() -> None:
    result = _validate({"agent_did": LEGACY_DID, "name": "Shield Local", "tenant": "tenant-a"})
    assert result["conforms"] is True


def test_malformed_did_and_missing_fields_are_rejected() -> None:
    result = _validate({"did": "not-a-did", "display_name": "", "tenant_id": ""})
    assert result["conforms"] is False
    paths = {reason["path"] for reason in result["reasons"]}
    assert any(path.endswith("#did") for path in paths)
    assert any(path.endswith("#displayName") for path in paths)
    assert any(path.endswith("#withinTenant") for path in paths)


def test_tenant_is_required() -> None:
    result = _validate({"did": SUBJECT_DID, "display_name": "No Tenant"})
    assert result["conforms"] is False
    assert any(reason["path"].endswith("#withinTenant") for reason in result["reasons"])
