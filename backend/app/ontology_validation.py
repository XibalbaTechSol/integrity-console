"""v0.7 ontology guardrails for agent registration.

One vocabulary for the same actor across Shield, Cortex, Console and the Oracle:
an agent is an ``xb:Agent`` with exactly one canonical DID, one display name and
one tenant. The SDK and the Oracle already speak it; this module makes the
console refuse to submit a registration payload that the shared shapes reject,
instead of discovering the disagreement in a fleet listing later.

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
        from xibalba_ontology.adapters import agent_to_graph
    except ImportError as exc:  # pragma: no cover - environment dependent
        raise OntologyGuardUnavailable(
            "xibalba-ontology with the shacl extra is not installed"
        ) from exc
    from xibalba_ontology import ontology_version

    return ONTOLOGY_VERSION, ontology_version(), validate, agent_to_graph


def validate_agent_registration(payload: dict[str, Any]) -> dict[str, Any]:
    """Validate one registration payload against the shared v0.7 shape.

    ``payload`` accepts the adapter's aliases (``did``/``agent_did``,
    ``display_name``/``name``, ``tenant_id``) so the Oracle, SDK and console can
    pass their native records unchanged.
    """
    version, loaded_version, validate, agent_to_graph = _guard()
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
    """Validate one ERC-8004 passport binding against the v0.7 ``erc8004-binding`` shape."""
    import hashlib
    from rdflib import Graph, Literal
    from rdflib.namespace import RDF, XSD

    version, loaded_version, validate, _ = _guard()
    from xibalba_ontology.namespaces import XB, XBI, bind_all

    graph = Graph()
    bind_all(graph)

    subject_did = str(payload.get("subject_did") or payload.get("agent_id") or payload.get("did") or "").strip()
    if subject_did:
        subj_key = hashlib.sha256(subject_did.encode("utf-8")).hexdigest()[:16]
        subj_node = XBI[f"subject/{subj_key}"]
        graph.add((subj_node, RDF.type, XB.Subject))
    else:
        subj_node = None

    registry = str(
        payload.get("registry")
        or payload.get("identity_registry_address")
        or payload.get("registry_address")
        or ""
    ).strip()
    chain_id = payload.get("chain_id")
    token_id = payload.get("token_id")
    if token_id is None:
        token_id = payload.get("agent_token_id")

    ident_key = hashlib.sha256(f"{registry.lower()}:{chain_id}:{token_id}:{subject_did}".encode("utf-8")).hexdigest()[:16]
    ident_node = XBI[f"erc8004/{ident_key}"]
    graph.add((ident_node, RDF.type, XB.Erc8004Identity))
    if subj_node is not None:
        graph.add((ident_node, XB.hasSubject, subj_node))
    if registry:
        graph.add((ident_node, XB.erc8004Registry, Literal(registry, datatype=XSD.string)))
    if chain_id is not None and str(chain_id).strip() != "":
        try:
            graph.add((ident_node, XB.chainId, Literal(int(chain_id), datatype=XSD.nonNegativeInteger)))
        except (TypeError, ValueError):
            graph.add((ident_node, XB.chainId, Literal(str(chain_id), datatype=XSD.string)))
    if token_id is not None and str(token_id).strip() != "":
        try:
            graph.add((ident_node, XB.erc8004TokenId, Literal(int(token_id), datatype=XSD.nonNegativeInteger)))
        except (TypeError, ValueError):
            graph.add((ident_node, XB.erc8004TokenId, Literal(str(token_id), datatype=XSD.string)))

    raw_state = str(payload.get("binding_state") or payload.get("binding_status") or "").strip().lower()
    state_name = _BINDING_STATE_MAP.get(raw_state)
    if state_name:
        state_node = XB[state_name]
        graph.add((state_node, RDF.type, XB.BindingState))
        graph.add((ident_node, XB.bindingState, state_node))
    if payload.get("verified_at"):
        graph.add((ident_node, XB.verifiedAt, Literal(str(payload["verified_at"]).strip(), datatype=XSD.dateTime)))
    nft_owner = payload.get("nft_owner") or payload.get("nft_owner_address")
    if nft_owner:
        graph.add((ident_node, XB.nftOwner, Literal(str(nft_owner).strip(), datatype=XSD.string)))
    agent_wallet = payload.get("agent_wallet") or payload.get("agent_wallet_address")
    if agent_wallet:
        graph.add((ident_node, XB.agentWallet, Literal(str(agent_wallet).strip(), datatype=XSD.string)))
    if payload.get("registration_uri"):
        graph.add((ident_node, XB.registrationUri, Literal(str(payload["registration_uri"]).strip(), datatype=XSD.string)))
    if payload.get("registration_sha256"):
        graph.add((ident_node, XB.registrationSha256, Literal(str(payload["registration_sha256"]).strip(), datatype=XSD.string)))

    result = validate(graph, ERC8004_SHAPE, inference="none")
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
