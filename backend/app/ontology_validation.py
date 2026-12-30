"""v0.8 ontology guardrails for agent registration.

One vocabulary for the same actor across Shield, Cortex, Console and the Oracle:
an agent is an ``xb:Agent`` (which IS its ``xb:Subject``) with exactly one
current DID and one display name. Tenancy is not an agent->tenant edge any
more: it is ``xb:FleetMembership``, checked by the agent-registered
precondition, not by the registration shape. The SDK and the Oracle already
speak it; this module makes the console refuse to submit a registration
payload that the shared shapes reject, instead of discovering the disagreement
in a fleet listing later.

The import of ``xibalba_ontology`` is lazy so the user API still starts when the
optional guardrail extra is not installed; callers get a classified 503 rather
than a crash.
"""

from __future__ import annotations

from typing import Any

#: Shape that gates every agent registration payload.
REGISTRATION_SHAPE = "agent-registration"
#: Shape that gates every ERC-8004 passport binding.
ERC8004_SHAPE = "erc8004-binding"

_BINDING_STATE_MAP: dict[str, str] = {
    "verified": "BindingVerified",
    "bindingverified": "BindingVerified",
    "pending": "BindingPending",
    "stale": "BindingPending",
    "bindingpending": "BindingPending",
    "revoked": "BindingRevoked",
    "transfer_conflict": "BindingRevoked",
    "transferconflict": "BindingRevoked",
    "bindingrevoked": "BindingRevoked",
}


class OntologyGuardUnavailable(RuntimeError):
    """The ontology package or its SHACL extra is not installed."""


def _guard():
    try:
        from xibalba_ontology import ONTOLOGY_VERSION, validate
        from xibalba_ontology.adapters import agent_to_graph, erc8004_to_graph
    except ImportError as exc:  # pragma: no cover - environment dependent
        raise OntologyGuardUnavailable(
            "xibalba-ontology with the shacl extra is not installed"
        ) from exc
    from xibalba_ontology import ontology_version

    return ONTOLOGY_VERSION, ontology_version(), validate, agent_to_graph, erc8004_to_graph


def validate_agent_registration(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate one registration payload against the shared v0.8 shape.

    ``payload`` accepts the canonical adapter's aliases (``did``/``agent_did``/
    ``current_did``, ``display_name``/``name``) so the Oracle, SDK and console
    can pass their native records unchanged. The adapter maps ``did`` onto
    ``xb:currentDid`` + an ``xb:Identity`` credential; a ``tenant_id`` in the
    payload is accepted for call-site compatibility but emits no agent->tenant
    edge (tenancy is FleetMembership, not a registration property).
    """
    version, loaded_version, validate, agent_to_graph, _ = _guard()
    graph = agent_to_graph(payload)
    result = validate(graph, REGISTRATION_SHAPE)
    return {
        "conforms": result.conforms,
        "shape": result.shape,
        "ontology_version": version,
        "loaded_ontology_version": loaded_version,
        "reasons": result.reasons(),
    }


def validate_erc8004_binding(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate one ERC-8004 passport binding against the v0.8 ``erc8004-binding`` shape.

    The graph is built by the canonical ``erc8004_to_graph`` adapter (v0.8):
    the passport's subject is the agent node itself (Agent IS Subject, with
    ``xb:currentDid`` + Identity credential), never a separate subject node.
    This wrapper only normalizes the console API's payload aliases onto the
    adapter's field names (``identity_registry_address`` -> ``registry``,
    ``agent_token_id`` -> ``token_id``, ``nft_owner_address`` -> ``nft_owner``,
    ``binding_status``/stale/transfer_conflict -> canonical binding states).
    """
    version, loaded_version, validate, _, erc8004_to_graph = _guard()

    def _first(*names: str) -> Any:
        for name in names:
            value = payload.get(name)
            if value is not None and str(value).strip() != "":
                return value
        return None

    subject_did = _first("subject_did", "agent_id", "did", "current_did", "currentDid")
    registry = _first(
        "registry", "identity_registry_address", "registry_address",
        "erc8004_registry", "erc8004Registry",
    )
    chain_id = _first("chain_id", "chainId", "chain")
    token_id = _first("token_id", "agent_token_id", "erc8004_token_id", "erc8004TokenId", "tokenId")

    # The canonical adapter int-coerces chain/token. A non-numeric value is a
    # datatype violation of the shape, not a 500: report it as a nonconform
    # reason with the same envelope SHACL failures use.
    for field, value, term in (
        ("chain_id", chain_id, "chainId"),
        ("token_id", token_id, "erc8004TokenId"),
    ):
        if value is not None:
            try:
                int(value)
            except (TypeError, ValueError):
                return {
                    "conforms": False,
                    "shape": ERC8004_SHAPE,
                    "ontology_version": version,
                    "loaded_ontology_version": loaded_version,
                    "reasons": [
                        {
                            "shape": ERC8004_SHAPE,
                            "focus_node": "",
                            "path": f"https://ontology.xibalba.solutions/ns#{term}",
                            "message": f"{field} must be a non-negative integer",
                        }
                    ],
                }

    raw_state = str(
        payload.get("binding_state") or payload.get("binding_status") or payload.get("bindingState") or ""
    ).strip().lower()
    state_name = _BINDING_STATE_MAP.get(raw_state)
    if not state_name:
        # A missing/unknown binding state is a shape violation (bindingState
        # minCount 1), not the canonical adapter's pending default: the
        # console guard has always refused stateless bindings.
        return {
            "conforms": False,
            "shape": ERC8004_SHAPE,
            "ontology_version": version,
            "loaded_ontology_version": loaded_version,
            "reasons": [
                {
                    "shape": ERC8004_SHAPE,
                    "focus_node": "",
                    "path": "https://ontology.xibalba.solutions/ns#bindingState",
                    "message": (
                        "binding_state must be one of verified, pending or revoked "
                        "(aliases: stale, transfer_conflict)"
                    ),
                }
            ],
        }

    normalized: dict[str, Any] = {}
    if subject_did is not None:
        normalized["subject_did"] = str(subject_did).strip()
    if registry is not None:
        normalized["registry"] = str(registry).strip()
    if chain_id is not None:
        normalized["chain_id"] = chain_id
    if token_id is not None:
        normalized["token_id"] = token_id
    if state_name:
        normalized["binding_state"] = state_name
    for field in ("verified_at", "registration_uri", "registration_sha256"):
        if payload.get(field):
            normalized[field] = str(payload[field]).strip()
    nft_owner = _first("nft_owner", "nft_owner_address", "owner")
    if nft_owner is not None:
        normalized["nft_owner"] = str(nft_owner).strip()
    agent_wallet = _first("agent_wallet", "agent_wallet_address", "wallet")
    if agent_wallet is not None:
        normalized["agent_wallet"] = str(agent_wallet).strip()

    graph = erc8004_to_graph(normalized)
    result = validate(graph, ERC8004_SHAPE)
    return {
        "conforms": result.conforms,
        "shape": result.shape,
        "ontology_version": version,
        "loaded_ontology_version": loaded_version,
        "reasons": result.reasons(),
    }


__all__ = [
    "ERC8004_SHAPE",
    "OntologyGuardUnavailable",
    "REGISTRATION_SHAPE",
    "validate_agent_registration",
    "validate_erc8004_binding",
]
