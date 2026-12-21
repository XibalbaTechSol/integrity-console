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


__all__ = [
    "OntologyGuardUnavailable",
    "REGISTRATION_SHAPE",
    "validate_agent_registration",
]
