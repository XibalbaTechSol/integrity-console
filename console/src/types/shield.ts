/** One agent in GET /api/shield/agents -- the account-scoped fleet projection
 * (tenant enrollment + ontology FleetMembership snapshot, Oracle-enriched by DID).
 * Mirrors shield/backend/fleet_projection.py's projected dict (unified ontology,
 * v0.8 axis: subject / identity / principal / instance / evidence). */
export interface ShieldReasoningScope {
    tenants: string[];
    hosts: string[];
    surfaces: string[];
    source: string;
    derived: boolean;
}

export interface ShieldErc8004Identity {
    registry: string;
    chain_id: number;
    token_id: string;
    binding_state: 'BindingVerified' | 'BindingPending' | 'BindingRevoked' | string;
    binding_status?: string | null;
    verified_at?: string | null;
    last_checked_at?: string | null;
    nft_owner?: string | null;
    agent_wallet?: string | null;
    registration_uri?: string | null;
    registration_sha256?: string | null;
    source?: string;
}

export interface ShieldFleetAgent {
    agent_id: string;
    did: string;
    handle: string | null;
    name: string | null;
    display_name: string;
    /** Product name bound to the host/device it actually runs on. */
    instance_label: string;
    /** One DID claiming two hosts is an identity defect (runsOn is functional). */
    identity_conflict: boolean;
    /** Present for SharedCloud only: the union of memberships it reasons over. */
    reasoning_scope: ShieldReasoningScope | null;
    wallet_address: string | null;
    controller: string | null;
    oracle_registered: boolean;
    seen_unregistered: boolean;
    registration_status: string;
    membership_state: string | null;
    deployment_scope: string;
    devices: Array<{
        device_id: string;
        device_role: string | null;
        agent_label: string | null;
        registration_status: string | null;
        memory_scope: string | null;
        last_seen_at: string | null;
    }>;
    hosts: Array<{ host: string; host_name: string | null }>;
    memory_scope: string | null;
    enrolled_at: string | null;
    last_seen_at: string | null;
    /** DidClassSubject (durable) or DidClassKey (non-rotatable key pointer).
     * Pre-v0.8 projections may still report SubjectId / LegacyKeyId; the
     * console normalizes those to the v0.8 names in deviceAgents.ts. */
    did_class: string | null;
    /** Ontology version reported by the projection (e.g. "0.8.0"). */
    ontology_version?: string;
    /** ERC-8004 passport credentials bound to this subject (never filtered). */
    erc8004_identities?: ShieldErc8004Identity[];
    /** Primary ERC-8004 passport credential, or null when absent. */
    erc8004?: ShieldErc8004Identity | null;
    /** Evidence that produced this row, e.g. local-control-plane or shield-store. */
    asserted_by: string | null;
    observed_on: string[];
    liveness_state: string | null;
    /** Oracle verification tier, enriched server-side by DID; absent if Oracle unreachable. */
    verification_tier?: number | null;
    /** Newest Oracle telemetry timestamp for this DID, enriched server-side. */
    oracle_last_telemetry_at?: string | null;
    liveness_source?: string | null;
    harness: string | null;
    agent_role: string | null;
    available_agents: string[];
    source: string;
    sources: string[];
    synthetic: boolean;
}

export interface ShieldDevice {
    tenant_id: string;
    device_id: string;
    device_role: string;
    policy_version: string | null;
    policy_hash: string | null;
    last_seen_at: string | null;
    enrolled_at: string;
    agent_label?: string;
    /** Canonical agent identity returned by Shield's enriched device record. */
    integrity_agent_id?: string | null;
    agent_id?: string | null;
    device_agent_pair?: {
        pair_id: string;
        device_id: string;
        shield_agent_id: string;
        memory_namespace: string;
        binding: string;
    } | null;
}

// One row of a device's agent-binding audit trail (GET /api/shield/devices/{id}/agent-bindings).
// A device has exactly one current binding (unbound_at null); earlier rows are history.
export interface ShieldAgentBinding {
    id: number;
    tenant_id: string;
    device_id: string;
    agent_id: string;
    registration_status: string;
    bound_at: string;
    unbound_at: string | null;
}

export interface ShieldDecisionAction {
    action: string;
    severity?: string;
    reason?: string;
}

export interface ShieldDecisionRecord {
    invocation_id?: string;
    class?: string;
    device_id?: string;
    time?: string;
    event_ref?: { class?: string; event_id?: string };
    rule?: { rule_id?: string; name?: string; version?: string };
    decision?: ShieldDecisionAction;
    export?: { attempted?: boolean; event_exported?: boolean; decision_exported?: boolean; authorized?: boolean; invocation_id?: string };
    policy?: { version?: string; hash?: string };
    synthetic?: boolean;
}

export interface ShieldDecision {
    decision: ShieldDecisionRecord;
    received_at: string;
}

export interface ShieldDashboardSummary {
    tenant_id: string;
    device_count: number;
    decisions_by_action: Record<string, number>;
    devices: ShieldDevice[];
    latest_decisions: ShieldDecision[];
    latest_metrics: Record<string, unknown> | null;
    integrations: ShieldIntegration[];
    exporter_status: ShieldExporterStatus[];
}

export interface ShieldExporterStatus {
    device_id: string;
    status: {
        did_registered?: boolean;
        bcc_middleware?: string;
        oracle_readback?: string;
        synthetic?: boolean;
        opa?: { healthy?: boolean; last_checked_at?: string | null; last_error?: string | null };
        policy?: { healthy?: boolean; active_policy_version?: string; active_policy_hash?: string; last_error?: string | null };
        endpoint_posture?: 'compliant' | 'noncompliant' | 'unknown' | string;
        sensors?: { attached?: boolean; lost_events?: number; last_event_at?: string | null };
        exporter?: { export_failures?: number; queue_depth?: number | null };
    };
    updated_at?: string;
}

export interface ShieldIntegration {
    integration_id: string;
    kind: string;
    config: Record<string, unknown>;
    created_at?: string;
}

export interface ShieldEnrollment {
    tenant_id: string;
    device_id: string;
    device_token: string;
    device_config: Record<string, unknown>;
}

export interface ShieldPolicyBundle {
    policy_version: string;
    policy_hash: string;
    rules: number;
}

export interface ShieldPolicyPackManifest {
    name: string;
    version: string;
    pack_format?: string;
    decision_contract?: string;
    entrypoint?: string;
    pack_hash: string;
    signer_key?: string;
    signature?: string;
    event_classes?: string[];
    controls?: Record<string, unknown>;
}

export interface ShieldPolicyHistoryEntry {
    id: number;
    device_id: string;
    policy_version: string;
    policy_hash: string;
    created_at: string;
}

export interface ShieldOpaStatus {
    healthy: boolean;
    active_policy_version?: string;
    active_policy_hash?: string;
    last_error?: string | null;
}

// shield/backend/store.py's enforcement_outcomes table -- "what actually happened when a
// decision's chosen action was carried out" (forward-link counterpart to a ShieldDecision,
// keyed by the same event_id). Real per-device execution results, not a decision itself.
export interface ShieldEnforcementOutcome {
    received_at: string;
    outcome: {
        event_id: string;
        agent_id?: string;
        action: string;
        completed: boolean;
        escalated: boolean;
        [key: string]: unknown;
    };
}

// shield/backend/store.py's detection_quality table -- Shield's own detection-rate/precision/
// false-positive/containment-latency scorecard per device, computed from real recorded
// decisions, not a fabricated demo metric.
export interface ShieldDetectionQuality {
    device_id: string;
    received_at: string;
    quality: {
        aggregate: {
            shield_adr: number | null;
            precision: number | null;
            blocking_false_positive_rate: number | null;
            mean_time_to_contain_sec: number | null;
        };
        synthetic?: boolean;
        [key: string]: unknown;
    };
}

export interface ShieldSeedResult {
    tenant_id: string;
    device_id: string;
    device_token: string;
    device_config: Record<string, unknown>;
    policy_hash: string;
    seeded_decisions: number;
}
