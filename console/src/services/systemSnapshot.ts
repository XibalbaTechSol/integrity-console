import { BRIDGE_CREDENTIALS, USERAPI_URL } from '../config';

export interface UpstreamMeta {
  upstream_url?: string;
  url?: string;
  state: string;
  ok: boolean;
  http_status?: number | null;
  latency_ms?: number | null;
  detail?: string | null;
  cached?: boolean;
}

export interface OracleDirectoryAgent {
  id: string;
  controller?: string | null;
  handle?: string | null;
  name?: string | null;
  verification_tier?: number | null;
  created_at?: string | null;
  erc8004_binding_status?: string | null;
  tenant_id?: string | null;
}

export interface OracleDirectorySnapshot {
  schema_version?: string;
  finalized?: boolean;
  chain_id?: number;
  generated_at?: string;
  block_number?: number;
  finalized_block_number?: number;
  finalized_block_hash?: string;
  snapshot_id?: string;
  agents: OracleDirectoryAgent[];
}

export interface BccHealthData {
  status?: string;
  opa_reachable?: boolean;
  chain_reachable?: boolean;
  pending_batch_size?: number;
  mode?: string;
  policy?: { engine?: string; pack?: string | null; pack_error?: string | null };
  receipts?: { enabled?: boolean };
}

export interface BccSpoolStatus {
  pending?: number;
  oldest_pending_age_seconds?: number | null;
  max_rows?: number;
  dropped_total?: number;
}

export interface ShieldSnapshot extends UpstreamMeta {
  auth_state?: 'authenticated' | 'public_only' | 'auth_required' | 'unavailable';
  tenant_id?: string | null;
  agent_card?: Record<string, unknown> | null;
  agents?: { agents?: Array<Record<string, unknown>>; ontology_version?: string; sources?: Record<string, unknown> } | null;
  summary?: Record<string, unknown> | null;
  mesh?: Record<string, unknown> | null;
  commissioning?: Record<string, unknown> | null;
  decision_trace?: Record<string, unknown> | null;
}

export interface CortexSnapshot extends UpstreamMeta {
  auth_state?: 'authenticated' | 'public_only' | 'auth_required' | 'unavailable';
  agent_card?: Record<string, unknown> | null;
  status?: {
    status?: string;
    chain_valid?: boolean;
    event_count?: number;
    head_hash?: string;
    actor_did?: string;
    scope_count?: number;
    agent_count?: number;
    memories?: number;
    sessions?: number;
    entities?: number;
    relations?: number;
  } | null;
  audit?: {
    status?: string;
    chain_valid?: boolean;
    event_count?: number;
    head_hash?: string;
    ais_invariants?: Record<string, number>;
    events?: Array<Record<string, unknown>>;
    merkle_roots?: Array<Record<string, unknown>>;
  } | null;
  strata?: {
    counts?: Record<string, number>;
    active_legal_holds_count?: number;
    namespaces?: Array<Record<string, unknown>>;
  } | null;
  agents?: { agents?: Array<Record<string, unknown>> } | null;
  sessions?: { sessions?: Array<Record<string, unknown>> } | null;
  actions?: { actions?: Array<Record<string, unknown>> } | null;
  analytics?: Record<string, unknown> | null;
}

export interface SystemSnapshot {
  ontology_version: string;
  generated_at: string;
  cached?: boolean;
  oracle: UpstreamMeta & {
    directory?: OracleDirectorySnapshot | null;
    leaderboard?: Array<{ agent_id: string; sovereign_agent?: string; effective_score?: string | number; realized_pnl?: number | null }>;
    audit_log?: Array<Record<string, unknown>>;
    unregistered_agents?: Array<{ agent_id: string; source?: string; first_seen?: string }>;
  };
  bcc: UpstreamMeta & {
    health?: BccHealthData | null;
    spool?: BccSpoolStatus | null;
  };
  shield: ShieldSnapshot;
  cortex: CortexSnapshot;
}

export interface OracleAgentBundle {
  ontology_version: string;
  generated_at: string;
  did: string;
  encoded_did: string;
  state: string;
  ok: boolean;
  detail?: string | null;
  agent?: Record<string, unknown> | null;
  ais?: {
    ais?: number;
    verification_tier?: number;
    tier_ceiling?: number;
    evidence_tier?: string;
    components?: Record<string, number>;
    closed_loop_reward?: {
      control_zone?: string;
      r_total?: number;
      gated_by_compliance?: boolean;
    };
  } | null;
  verify?: Record<string, unknown> | null;
  erc8004?: Record<string, unknown> | Array<Record<string, unknown>> | null;
  anchoring_coverage?: {
    executions_observed?: number;
    executions_anchored?: number;
    executions_unanchored?: number;
    executions_conflicted?: number;
    coverage_ratio?: number | null;
    witness_complete?: boolean;
  } | null;
  provenance?: Array<Record<string, unknown>> | null;
  sources?: Record<string, UpstreamMeta>;
}

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${USERAPI_URL}${path}`, {
    headers: { Accept: 'application/json' },
    credentials: BRIDGE_CREDENTIALS,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

async function apiSend<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${USERAPI_URL}${path}`, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    credentials: BRIDGE_CREDENTIALS,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.detail || data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const systemSnapshotApi = {
  getSystemSnapshot: (refresh = false) =>
    apiGet<SystemSnapshot>(`/api/system/snapshot${refresh ? '?refresh=1' : ''}`),
  getOracleDirectorySnapshot: (refresh = false) =>
    apiGet<OracleDirectorySnapshot>(`/v1/agents/snapshot${refresh ? '?refresh=1' : ''}`),
  getOracleAgentBundle: (did: string, refresh = false) =>
    apiGet<OracleAgentBundle>(`/v1/agent/${encodeURIComponent(did)}/bundle${refresh ? '?refresh=1' : ''}`),
  getOracleSubject: (subject: string) =>
    apiGet<Record<string, unknown>>(`/v1/subject/${encodeURIComponent(subject)}`),
  getOracleTrace: (traceId: string) =>
    apiGet<Record<string, unknown>>(`/v1/traces/${encodeURIComponent(traceId)}`),
  getBccHealth: (refresh = false) =>
    apiGet<UpstreamMeta & { health?: BccHealthData | null }>(`/api/bcc/health${refresh ? '?refresh=1' : ''}`),
  getBccSpoolStatus: () =>
    apiGet<UpstreamMeta & { spool?: BccSpoolStatus | null }>('/api/bcc/spool/status'),
  getBccSpoolReceipts: (limit = 20) =>
    apiGet<UpstreamMeta & { receipts: Array<Record<string, unknown>> }>(`/api/bcc/spool/receipts?limit=${limit}`),
  verifyBccToken: (payload: { token: string; agent_id: string; nonce: number; intended_state_hash: string }) =>
    apiSend<{ valid: boolean }>('POST', '/api/bcc/verify-token', payload),
  bccAdminAllowlist: () => apiGet<{ agents: string[] }>('/api/bcc/admin/clinical-allowlist'),
  bccAdminReputationSync: () => apiSend<Record<string, unknown>>('POST', '/api/bcc/admin/reputation/sync'),
  bccAdminAnchorFlush: () => apiSend<Record<string, unknown>>('POST', '/api/bcc/admin/anchor/flush'),
  bccAdminSpoolRetry: () => apiSend<Record<string, unknown>>('POST', '/api/bcc/admin/spool/retry'),
  getShieldSnapshot: (refresh = false) =>
    apiGet<ShieldSnapshot>(`/api/shield/snapshot${refresh ? '?refresh=1' : ''}`),
  getCortexSnapshot: (refresh = false) =>
    apiGet<CortexSnapshot>(`/cortex-api/api/snapshot${refresh ? '?refresh=1' : ''}`),
};
