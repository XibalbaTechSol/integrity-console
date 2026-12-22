import { BRIDGE_CREDENTIALS, ORACLE_URL } from '../config';
import { actorOf } from '../chain/v3';

// Mirrors integrity-oracle/backend/src/handlers.rs's response DTOs exactly —
// keep in sync with spec/ais-api/v1/openapi.yaml if that surface changes.

export interface AgentResponse {
    id: string;
    verification_tier: number;
    last_nonce: number;
    created_at: string;
    has_ed25519_key: boolean;
    has_eth_address: boolean;
    // (The Oracle still returns the v2 per-agent contract set until Phase 4 PR 4.6 removes it;
    // the console no longer reads it. The agent's on-chain identity is `onchain` below.)
    did_document: Record<string, unknown> | null;
    /** Registration v3: the synced `AgentRegistry` record, or null when not registered on-chain. */
    onchain?: OnchainRecordDto | null;
    /** An active on-chain record with a bound actor. */
    settlement_eligible?: boolean;
}

export interface Erc8004BindingDto {
    agent_id: string;
    chain_id: number;
    identity_registry_address: string;
    agent_token_id: string;
    registration_uri: string;
    registration_sha256: string;
    nft_owner_address: string;
    agent_wallet_address: string | null;
    binding_status: string;
    verified_at: string;
    last_checked_at: string;
}

export interface AgentSummary {
    id: string;
    /** Lowercase on-chain controller when the DID has a verified CORE binding. */
    controller?: string | null;
    /** Primary XNS handle (e.g. "xibalba.integrity"), read on-chain by the oracle. Prefer
     *  this over `name` for display — it's the protocol's own naming authority. `null` when
     *  the agent hasn't claimed one or XNS isn't deployed on this chain. */
    handle?: string | null;
    /** Legacy `alsoKnownAs` fallback from the DID document; nothing can write it. */
    name?: string | null;
    verification_tier: number;
    created_at: string;
}

export interface AisComponents {
    entropy: number;
    grounding: number;
    sacrifice: number;
    /** Null when no compliance evidence was observed in the window (not 0). */
    compliance: number | null;
}

export interface AisResponse {
    agent_id: string;
    scoring_profile: string;
    ais_base: number;
    ais_post_boost: number;
    ais: number;
    tier_ceiling: number;
    verification_tier: number;
    /** Null for legacy registry clones that predate on-chain tier enforcement. */
    onchain_assurance_tier: number | null;
    onchain_tier_ceiling: number | null;
    onchain_assurance_consistent: boolean | null;
    components: AisComponents;
    weights: Record<string, number>;
    zk_boost: number;
    zk_proof_verified: boolean;
    period_start: string;
    period_end: string;
    event_count: number;
    evidence_tier: string;
    data_sufficiency: 'no_events' | 'observed_events' | string;
    authoritative_input_source: string;
    proxy_axes: string[];
    missing_axes: string[];
    constraint_score: number;
    shadow_gate: {
        entropy_pass: boolean;
        grounding_pass: boolean;
        /** Null when compliance was not observed; never assume a pass. */
        compliance_pass: boolean | null;
        would_pass: boolean;
    };
    onchain_zk_boost_consistent: boolean | null;
    /** Removed from the Oracle response; do not rely on it. */
    settlement_eligible?: boolean;
}

export interface ComplianceResponse {
    agent_id: string;
    vertical: string;
    is_compliant: boolean;
    covered_entity: string | null;
}

export interface TransactionDto {
    id: string;
    type: string;
    asset: string;
    amount: string;
    usd: string | null;
    agent: string;
    status: string;
    time: string;
}

export interface AllowanceDto {
    agent: string;
    limit: string;
    spent: number;
    status: string;
}

export interface WalletResponse {
    agent_id: string;
    sovereign_agent: string;
    itk_balance: string;
    transaction_history: TransactionDto[] | null;
    allowances: AllowanceDto[] | null;
}

export interface LeaderboardEntryDto {
    agent_id: string;
    sovereign_agent: string;
    effective_score: string;
    realized_pnl: string | null;
}

export interface TelemetryEventDetailDto {
    id: string;
    agent_id: string;
    nonce: number;
    performance_variance: number;
    hgi_raw: number;
    gpu_hours_verified: number;
    flagged: boolean;
    zk_verified: boolean;
    leaf_hash: string;
    payload: unknown;
    merkle_root_id: string | null;
    leaf_index: number | null;
    created_at: string;
}

export interface AgentJudgeEvaluationDto {
    id: string;
    agent_id: string;
    run_id: string;
    judge_model: string;
    verdict: string;
    score: number | null;
    rationale_summary: string | null;
    telemetry_event_id: string | null;
    created_at: string;
}

export interface AisHistoryPoint {
    bucket_start: string;
    ais: number;
    entropy: number;
    grounding: number;
    sacrifice: number;
    compliance: number | null;
    zk_boost: number;
    event_count: number;
}

export interface VolumeBucket {
    bucket_start: string;
    count: number;
    flagged_count: number;
}

export interface OtelVolumeBucket {
    bucket_start: string;
    span_count: number;
}

/** Token + cost rollup from the oracle's OTLP metrics receiver (`otel_metrics`).
 *  `tokens` is keyed by the emitter's token `type` attribute, so a Claude Code agent
 *  yields input / output / cacheRead / cacheCreation — a breakdown the signed telemetry
 *  path cannot supply, because providers report cache tokens only in their own usage
 *  objects. */
export interface AgentUsageDto {
    agent_id: string;
    tokens: Record<string, number>;
    total_tokens: number;
    cost_usd_by_model: Record<string, number>;
    total_cost_usd: number;
    /** Always "unsigned_vendor": this arrives over the unauthenticated OTLP port and is
     *  NOT an AIS input. Render it, don't hide it. */
    evidence_tier: string;
    since: string;
}

export interface AgentEventDto {
    event_name: string | null;
    severity_text: string | null;
    body: string | null;
    attributes: Record<string, unknown>;
    trace_id: string | null;
    span_id: string | null;
    time: string;
    evidence_tier: string;
}

export interface RecentTraceDto {
    trace_id: string;
    name: string;
    start_time: string;
}

// Bucket granularity accepted by the oracle's history endpoints — see
// backend::handlers::parse_bucket_interval's allowlist.
export type HistoryBucket = '5m' | '15m' | '1h' | '6h' | '1d' | '1w';

export interface SpanTreeNode {
    id: string;
    agent_id: string;
    span_id: string;
    name: string;
    kind: string;
    status_code: string;
    start_time: string;
    end_time: string;
    duration_ms: number;
    attributes: Record<string, unknown>;
    children: SpanTreeNode[];
}

export interface TraceTreeResponse {
    trace_id: string;
    span_count: number;
    truncated: boolean;
    roots: SpanTreeNode[];
}

// backend::handlers::BaaDto — one SmartBAA agreement's live on-chain state.
export interface BaaDto {
    address: string;
    covered_entity: string;
    business_associate: string;
    agreement_hash: string;
    required_collateral: string; // decimal-string wei of $ITK
    status: 'Proposed' | 'Active' | 'Disputed' | 'Terminated' | 'Unknown';
}

// backend::handlers::BenchmarkDto — network-wide model/provider stability benchmark.
export interface BenchmarkDto {
    model_name: string;
    provider_name: string;
    simulated_ais: number;
    stability_metric: number; // 0-1
    grounding_metric: number; // 0-1
    sample_count: number;
}

// XNS (XibalbaNameService) resolution — backend::handlers::{get_xns_resolve,get_agent_handle}.
export interface XnsResolveDto {
    handle: string;
    sovereign_agent: string | null;
    did: string | null;
}

export interface AgentHandleDto {
    did: string;
    handle: string | null;
}

// Oracle-local XNS directory (backend::handlers -- xns_available/xns_resolve/xns_claim),
// distinct from the on-chain XnsResolveDto/resolveXns above. An agent can hold one of
// these without ever registering on-chain; every agent that completes full on-chain
// registration is required to hold exactly one (see migration 0022's header note).
/** On-chain XibalbaNameService status of a handle (backend::handlers::OnchainHandleStatus). */
export type XnsOnchainStatus = 'free' | 'taken' | 'not_deployed' | 'unverified';

export interface XnsAvailabilityDto {
    handle: string;
    /** True only when well-formed AND free in the Oracle directory AND free on-chain
     * (or XNS not deployed). `onchain: 'unverified'` always yields false. */
    available: boolean;
    /** Grammar check. Absent on Oracles that predate the dual-namespace check. */
    valid?: boolean;
    /** Free in the Oracle-local directory; null when malformed, absent on older Oracles. */
    directory_available?: boolean | null;
    /** On-chain status; null when malformed, absent on older Oracles. */
    onchain?: XnsOnchainStatus | null;
    /** Populated only when the handle is taken. */
    suggestions: string[];
}

export interface XnsHandleResolveDto {
    handle: string;
    agent_id: string;
}

export interface XnsHandleDto {
    agent_id: string;
    handle: string;
    claimed_at: string;
}

export interface ProvenanceEntryDto {
    id: string;
    agent_id: string;
    intent_type: string | null;
    leaf: string;
    root: string;
    tx_hash: string;
    decision: string | null;
    anchored_at: string;
    created_at: string | null;
}

export interface AgentTelemetrySummaryDto {
    agent_id: string;
    handle: string | null;
    event_count: number;
    flagged_count: number;
    zk_verified_count: number;
    last_event_at: string | null;
    allow_count: number;
    deny_count: number;
    last_decision_at: string | null;
}

export interface AuditLogEntryDto {
    id: string;
    agent_id: string | null;
    source: string;
    event_type: string;
    decision: string;
    reason_code: string | null;
    detail: string | null;
    intent_type?: string | null;
    metadata?: Record<string, unknown> | null;
    created_at: string;
}

// backend::handlers::get_audit_invocation_join: every durable audit row for one
// invocation id. Used to fill evidence that fell outside the per-agent reconciliation
// window (db::reconcile_agent_intent_outcome is capped at 200 rows).
export interface AuditInvocationDto {
    invocation_id: string;
    rows: Array<{
        id: string;
        agent_id: string | null;
        event_type: string;
        decision: string;
        intent_type?: string | null;
        metadata: { intended_state_hash?: string; invocation_id?: string; [key: string]: unknown };
        created_at: string;
    }>;
}

export interface IntentOutcomeDto {
    invocation_id: string | null;
    intended_state_hash: string | null;
    intent_type: string | null;
    intent_at: string | null;
    tool: string | null;
    outcome: string | null;
    outcome_at: string | null;
    status: 'reconciled' | 'intent_without_outcome' | 'outcome_without_intent' | 'duplicate_invocation' | 'correlation_conflict' | 'legacy_hash_only';
}

// backend::handlers::get_unregistered_agents — real "shadow AI" discovery: DIDs the
// oracle has telemetry/audit evidence for that never registered with the Oracle.
// See db::list_unregistered_agents' doc comment.
export interface UnregisteredAgentDto {
    agent_id: string;
    source: 'otel' | 'audit_log';
    first_seen: string;
}

// Server-Sent Event frames pushed over /v1/stream and /v1/agent/{id}/stream — mirrors
// backend::stream::StreamEvent's #[serde(tag = "type")] shape exactly.
export type StreamEvent =
    | { type: 'TelemetryEvent'; agent_id: string; event_id: string; flagged: boolean; created_at: string }
    | { type: 'OtelSpan'; agent_id: string; trace_id: string; span_id: string; name: string }
    | ({ type: 'AisUpdate' } & AisResponse);

class OracleError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

async function get<T>(path: string): Promise<T> {
    // Locally this talks to the real Oracle (permissive CORS, no credentials --
    // wildcard CORS and credentialed requests are incompatible). Hosted, the
    // same paths are served by the userapi bridges, which require the HttpOnly
    // session cookie; BRIDGE_CREDENTIALS is 'include' only in that mode.
    const res = await fetch(`${ORACLE_URL}${path}`, { credentials: BRIDGE_CREDENTIALS });
    if (!res.ok) {
        throw new OracleError(res.status, `Oracle request failed: ${res.status} ${path}`);
    }
    return res.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${ORACLE_URL}${path}`, {
        method: 'POST',
        credentials: BRIDGE_CREDENTIALS,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        // Surface the backend's message (e.g. the on-chain primitive-mismatch reason)
        // so a failed registration explains itself rather than just a status code.
        const detail = await res.text().catch(() => '');
        throw new OracleError(res.status, detail || `Oracle request failed: ${res.status} ${path}`);
    }
    return res.json();
}

// Registration v3 (backend::handlers::OffchainRegisterRequest). The proof is an Ed25519
// signature by the agent's own key; see services/agentRegistration.ts for how it is built.
export interface OffchainRegisterRequest {
    did: string;
    ed25519_pubkey_hex: string;
    /** Unix seconds; the Oracle accepts +/-300 s of its clock. */
    timestamp: number;
    signature: string;
    did_document: Record<string, unknown> | null;
    /** Optional XNS handle claimed in the same request. */
    handle?: string;
}

export interface OffchainRegisterResponse {
    agent_id: string;
    verification_tier: number;
    outcome: 'created' | 'already_registered' | 'key_attached';
    handle: string | null;
}

// backend::handlers::OnchainAttestationRequest. `actor` / `domain_id` omitted = zero
// (an existence-only record).
export interface OnchainAttestationRequest {
    guardian: string;
    actor?: string;
    domain_id?: string;
    uri: string;
    deadline: number;
    /** Ed25519 signature (hex) over the raw 32-byte EIP-712 `RegisterAgent` digest. */
    signature: string;
}

export interface OnchainAttestationResponse {
    agent_id: string;
    digest: string;
    /** 65-byte ECDSA signature over `digest`: the `proof` argument of `register`. */
    attestation: string;
    attester: string;
    proof_kind: number;
    chain_id: number;
    agent_registry: string;
    pubkey: string;
    guardian: string;
    actor: string;
    domain_id: string;
    uri: string;
    deadline: number;
}

// backend::handlers::OnchainRecordDto — the agent's AgentRegistry record as last synced.
export interface OnchainRecordDto {
    agent_id: string;
    chain_id: number;
    agent_registry: string;
    pubkey: string;
    guardian: string;
    actor: string | null;
    domain_id: string;
    uri: string;
    registered_at: number;
    retired_at: number | null;
    proof_kind: number;
    active: boolean;
    settlement_eligible: boolean;
    synced_block: number;
    synced_at: string;
}

// Verification Ladder (backend::verification / backend::kyc) — registration establishes
// only a tier-1 floor; DNS/GitHub (tier 2), TEE/KYC (tier 3) evidence raises it. Mirrors
// backend::db::IdentityVerificationRow exactly.
export interface IdentityVerificationRow {
    id: number;
    agent_id: string;
    method: string;
    tier_granted: number;
    subject: string;
    evidence: Record<string, unknown>;
    verified_at: string;
    expires_at: string | null;
    revoked_at: string | null;
    revoked_reason: string | null;
}

// 'dev_override' means the tier is ASSERTED by the oracle operator's local config
// (INTEGRITY_ALLOW_DEV_TIER_OVERRIDE), not proven by any evidence row — see
// backend::verification's dev-override module docs. Never render it like a real tier.
export type TierSource = 'verified' | 'dev_override';

export interface VerificationListResponse {
    agent_id: string;
    registration_tier: number;
    effective_tier: number;
    tier_source: TierSource;
    ais_ceiling: number;
    verifications: IdentityVerificationRow[];
}

// backend::handlers::KycChallengeResponse. The nonce/message_format describe what the
// agent's own KYC provider tooling must sign — the oracle never sees raw PII and the
// browser never holds the agent's DID Ed25519 key, so this challenge is informational,
// not something this UI signs itself.
export interface KycChallengeResponse {
    agent_id: string;
    provider: string;
    nonce: string;
    assurance_profile: string;
    message_format: string;
    expires_at: string;
}

// backend::kyc::KycReceipt — produced by the agent's own KYC provider integration
// (SDK/CLI), signed with the provider's configured Ed25519 key, then pasted/uploaded
// here. This client never constructs or signs one.
export interface KycReceipt {
    provider: string;
    opaque_subject_reference: string;
    assurance_profile: string;
    checks: {
        document_authenticity: boolean;
        biometric_liveness: boolean;
        sanctions_pep_screening: boolean;
    };
    verified_at: string;
    expires_at: string;
    nonce: string;
    signature: string;
}

// backend::handlers::VerificationResponse — shared by every verify/{method} endpoint.
export interface VerificationResponse {
    agent_id: string;
    method: string;
    subject: string;
    tier_granted: number;
    effective_tier: number;
    expires_at: string | null;
}

function historyQuery(bucket?: HistoryBucket, since?: string): string {
    const params = new URLSearchParams();
    if (bucket) params.set('bucket', bucket);
    if (since) params.set('since', since);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
}

export const oracle = {
    getAgent: (id: string) => get<AgentResponse>(`/v1/agent/${encodeURIComponent(id)}`),
    getErc8004: (id: string) => get<Erc8004BindingDto | null>(`/v1/agent/${encodeURIComponent(id)}/erc8004`),
    linkErc8004: (id: string, req: { chain_id: number; identity_registry_address: string; agent_token_id: string }) =>
        post<Erc8004BindingDto>(`/v1/agent/${encodeURIComponent(id)}/erc8004`, req),
    // Resolve an agent's on-chain SovereignAgent (its AgentRegistry actor) from its DID. The
    // dashboard keys agents by DID (Agent.eth_address actually holds the DID), so any on-chain
    // write that needs the real address must resolve it here rather than using that field.
    resolveSovereignAgent: async (id: string): Promise<string> => {
        const detail = await get<AgentResponse>(`/v1/agent/${encodeURIComponent(id)}`);
        const sa = actorOf(detail);
        if (!sa) throw new Error('Agent has no actor bound in AgentRegistry (register it on-chain first).');
        return sa;
    },
    // Registration v3: gasless off-chain registration, proven by the agent's Ed25519 key.
    registerOffchain: (req: OffchainRegisterRequest) =>
        post<OffchainRegisterResponse>('/v1/agent/register/offchain', req),
    // The Oracle's attestation over the EIP-712 RegisterAgent digest (the `proof` for register).
    onchainAttestation: (id: string, req: OnchainAttestationRequest) =>
        post<OnchainAttestationResponse>(`/v1/agent/${encodeURIComponent(id)}/onchain/attestation`, req),
    // Re-reads AgentRegistry.resolveDID and stores it; the chain, not the request, is the source.
    onchainSync: (id: string) => post<OnchainRecordDto>(`/v1/agent/${encodeURIComponent(id)}/onchain/sync`, {}),
    // Every real agent the oracle knows about — no client-side mock filter. Mock/seeded
    // agents are gated server-side via the /v1/protocol/settings mock_mode flag instead.
    listAgents: () => get<AgentSummary[]>('/v1/agents'),
    getAis: (id: string) => get<AisResponse>(`/v1/agent/${encodeURIComponent(id)}/ais`),
    getCompliance: (id: string, coveredEntity?: string) =>
        get<ComplianceResponse>(
            `/v1/agent/${encodeURIComponent(id)}/compliance${coveredEntity ? `?covered_entity=${coveredEntity}` : ''}`,
        ),
    getWallet: (id: string) => get<WalletResponse>(`/v1/agent/${encodeURIComponent(id)}/wallet`),
    // Real SmartBAA agreements where this agent is the business associate, enumerated
    // from SmartBAAFactory.BAACreated logs (backend::handlers::get_agent_baas).
    getAgentBaas: (id: string) => get<BaaDto[]>(`/v1/agent/${encodeURIComponent(id)}/baas`),
    // Real signed W3C AgentIntegrityCredential (backend::handlers::get_agent_vc).
    getAgentVc: (id: string) => get<Record<string, unknown>>(`/v1/agent/${encodeURIComponent(id)}/vc`),
    getLeaderboard: () => get<LeaderboardEntryDto[]>('/v1/leaderboard'),
    getTelemetrySummary: () => get<{ agents: AgentTelemetrySummaryDto[]; source: string }>('/v1/telemetry/summary'),
    getTelemetry: (id: string) => get<TelemetryEventDetailDto[]>(`/v1/agent/${encodeURIComponent(id)}/telemetry`),
    getTraces: (id: string) => get<AgentJudgeEvaluationDto[]>(`/v1/agent/${encodeURIComponent(id)}/traces`),

    getAisHistory: (id: string, bucket?: HistoryBucket, since?: string) =>
        get<AisHistoryPoint[]>(`/v1/agent/${encodeURIComponent(id)}/ais/history${historyQuery(bucket, since)}`),
    getTelemetryVolume: (id: string, bucket?: HistoryBucket, since?: string) =>
        get<VolumeBucket[]>(`/v1/agent/${encodeURIComponent(id)}/telemetry/volume${historyQuery(bucket, since)}`),
    getOtelVolume: (id: string, bucket?: HistoryBucket, since?: string) =>
        get<OtelVolumeBucket[]>(`/v1/agent/${encodeURIComponent(id)}/otel/volume${historyQuery(bucket, since)}`),
    // Historical trace discovery — previously the only way to find a trace_id was to
    // watch the live SSE stream while a tab was open, so any trace generated earlier
    // was invisible even though it's real, queryable data. See backend::handlers::get_recent_traces.
    getRecentTraces: (id: string, limit?: number) =>
        get<RecentTraceDto[]>(`/v1/agent/${encodeURIComponent(id)}/otel/traces${limit ? `?limit=${limit}` : ''}`),
    // Vendor OTLP readback: token/cost rollup and structured events. Populated by any
    // runtime exporting OTel to the oracle's :4317 receiver (e.g. Claude Code with
    // CLAUDE_CODE_ENABLE_TELEMETRY=1). Unsigned by definition — see AgentUsageDto.
    getUsage: (id: string, since?: string) =>
        get<AgentUsageDto>(`/v1/agent/${encodeURIComponent(id)}/usage${since ? `?since=${encodeURIComponent(since)}` : ''}`),
    getEvents: (id: string, limit?: number) =>
        get<AgentEventDto[]>(`/v1/agent/${encodeURIComponent(id)}/events${limit ? `?limit=${limit}` : ''}`),
    getTraceTree: (traceId: string) => get<TraceTreeResponse>(`/v1/traces/${encodeURIComponent(traceId)}`),

    // Real, durable audit trail backed by bcc_middleware's ALLOW/DENY reporting
    // (POST /v1/audit/ingest) merged with flagged telemetry — see
    // backend::handlers::get_audit_log. Omit agentId for the global feed.
    getAuditLog: (agentId?: string, limit?: number) => {
        const params = new URLSearchParams();
        if (agentId) params.set('agent_id', agentId);
        if (limit) params.set('limit', String(limit));
        const qs = params.toString();
        return get<AuditLogEntryDto[]>(`/v1/audit-log${qs ? `?${qs}` : ''}`);
    },
    getReconciliation: (agentId: string) =>
        get<IntentOutcomeDto[]>(`/v1/agent/${encodeURIComponent(agentId)}/reconciliation`),
    getAuditInvocation: (invocationId: string) =>
        get<AuditInvocationDto>(`/v1/audit/invocation/${encodeURIComponent(invocationId)}`),

    // Generic audit-log write, reused by the Guided System Test wizard's cross-system
    // fan-out (testResults.ts) so a dashboard-triggered test result is durably queryable
    // via getAuditLog above, the same as any other real audit_log row.
    ingestAudit: (entry: {
        agent_id?: string; source: string; event_type: string; decision: string;
        reason_code?: string; detail?: string; intent_type?: string; metadata?: Record<string, unknown>;
    }) => post<{ id: string }>('/v1/audit/ingest', entry),

    // Real "shadow AI" discovery (Shield vertical) — see UnregisteredAgentDto's comment.
    getUnregisteredAgents: () => get<UnregisteredAgentDto[]>('/v1/shield/unregistered-agents'),

    // The agent's real on-chain-anchored provenance chain (backend::handlers::
    // get_provenance) — each committed Merkle leaf + the on-chain anchor root/tx that
    // anchored it + the policy decision that produced it.
    getProvenance: (id: string) =>
        get<ProvenanceEntryDto[]>(`/v1/agent/${encodeURIComponent(id)}/provenance`),

    // Network-wide model/provider stability benchmarks (backend::handlers::get_benchmarks).
    getBenchmarks: () => get<BenchmarkDto[]>('/v1/benchmarks'),

    // XNS handle→SovereignAgent resolution, read live from the XibalbaNameService singleton
    // (backend::handlers::get_xns_resolve). Returns 400 (MissingSingleton) until the contract is deployed.
    resolveXns: (handle: string) =>
        get<XnsResolveDto>(`/v1/xns/resolve?handle=${encodeURIComponent(handle.replace(/^@/, ''))}`),
    // Reverse: the agent's primary XNS handle (backend::handlers::get_agent_handle).
    getAgentHandle: (id: string) => get<AgentHandleDto>(`/v1/agent/${encodeURIComponent(id)}/handle`),

    // XNS handle availability across BOTH namespaces (Oracle directory + on-chain
    // XibalbaNameService). Live-as-you-type; returns close suggestions free in both when the
    // handle is taken (backend::handlers::xns_available). Use services/xnsAvailability.ts.
    xnsAvailable: (handle: string) =>
        get<XnsAvailabilityDto>(`/v1/xns/available/${encodeURIComponent(handle)}`),
    // Resolve an Oracle-local handle to the agent that holds it (backend::handlers::xns_resolve).
    xnsResolveHandle: (handle: string) =>
        get<XnsHandleResolveDto>(`/v1/xns/handle/${encodeURIComponent(handle)}`),
    // Claim a handle for an agent -- 409 if taken (directory or on-chain), or if that agent
    // already holds a different one; 503 if on-chain XNS can't be checked (fail closed).
    xnsClaim: (agentId: string, handle: string) =>
        post<XnsHandleDto>('/v1/xns/claim', { agent_id: agentId, handle }),

    // EventSource doesn't take fetch-style options, so callers construct their own
    // `new EventSource(oracle.streamUrl(id))` — see hooks/useOracleStream.ts.
    streamUrl: (agentId?: string) => `${ORACLE_URL}${agentId ? `/v1/agent/${encodeURIComponent(agentId)}/stream` : '/v1/stream'}`,

    // Full verification ladder state: effective tier, its source (verified vs. an
    // operator's local dev override), the implied AIS ceiling, and every evidence row
    // (DNS/GitHub/TEE/KYC), including revoked ones for audit visibility.
    getVerifications: (id: string) =>
        get<VerificationListResponse>(`/v1/agent/${encodeURIComponent(id)}/verify`),
    // Issues a nonce for a trusted KYC provider (must be a key configured in the oracle's
    // KYC_PROVIDER_KEYS). 400s if the provider id isn't trusted.
    requestKycChallenge: (id: string, provider: string) =>
        post<KycChallengeResponse>(`/v1/agent/${encodeURIComponent(id)}/verify/kyc/challenge`, { provider }),
    // Verifies and persists a signed KYC receipt produced externally by the agent's own
    // provider tooling. Grants tier 3 on success.
    submitKycReceipt: (id: string, receipt: KycReceipt) =>
        post<VerificationResponse>(`/v1/agent/${encodeURIComponent(id)}/verify/kyc`, receipt),
};

export { OracleError };
