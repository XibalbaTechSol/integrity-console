import { BRIDGE_CREDENTIALS, USERAPI_URL } from '../config';

export interface UpstreamMeta {
  upstream_url?: string;
  url?: string;
  source_target?: 'render' | 'local_fallback' | 'primary' | string;
  primary_url?: string;
  primary_state?: string;
  primary_detail?: string | null;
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
  cortex_outbox?: { outbox?: Record<string, number> } | Record<string, unknown> | null;
  hermes?: { hermes?: Record<string, unknown> } | Record<string, unknown> | null;
  opa?: {
    daemon_status?: string;
    evaluator_engine?: string;
    loaded_policy_count?: number;
    opa_url?: string;
    opa_version?: string;
    policies?: Array<Record<string, unknown>>;
    package_path?: string;
  } | null;
  exporter_status?: { exporter_status?: Array<Record<string, unknown>> } | Record<string, unknown> | null;
  enforcement_outcomes?: { enforcement_outcomes?: Array<Record<string, unknown>> } | Record<string, unknown> | null;
  detection_quality?: { detection_quality?: Array<Record<string, unknown>> } | Record<string, unknown> | null;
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

async function timedJsonFetch<T>(
  url: string,
  timeoutMs = 3500,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number | null; latency_ms: number; data: T | null; detail: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = performance.now();
  try {
    const res = await fetch(url, {
      ...init,
      headers: { Accept: 'application/json', ...(init?.headers || {}) },
      signal: controller.signal,
    });
    const latency_ms = Math.round(performance.now() - t0);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        latency_ms,
        data: null,
        detail: (data && (data.detail || data.error)) || `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, latency_ms, data: data as T, detail: null };
  } catch (err) {
    const latency_ms = Math.round(performance.now() - t0);
    const aborted = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: null,
      latency_ms,
      data: null,
      detail: aborted ? `Timed out after ${timeoutMs}ms` : (err instanceof Error ? err.message : String(err)),
    };
  } finally {
    clearTimeout(timer);
  }
}

export const isLoopbackUserApi = (): boolean => {
  try {
    const u = new URL(USERAPI_URL);
    return ['localhost', '127.0.0.1', '::1'].includes(u.hostname);
  } catch {
    return USERAPI_URL.startsWith('/');
  }
};

export interface TelemetrySample {
  ts: string;
  decisions: number | null;
  processEvents: number | null;
  bccDropped: number | null;
  bccPending: number | null;
  outboxDelivered: number | null;
  shieldLatencyMs: number | null;
  bccLatencyMs: number | null;
  blockNumber: number | null;
}

export async function fetchLiveChainHead(rpcUrl = 'https://sepolia.base.org'): Promise<{ blockNumber: number | null; latencyMs: number; error: string | null }> {
  const r = await timedJsonFetch<{ result?: string }>(rpcUrl, 4000, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 }),
  });
  if (!r.ok || !r.data?.result) {
    return { blockNumber: null, latencyMs: r.latency_ms, error: r.detail || 'RPC unavailable' };
  }
  const parsed = parseInt(r.data.result, 16);
  return { blockNumber: Number.isFinite(parsed) ? parsed : null, latencyMs: r.latency_ms, error: null };
}

export async function fetchLiveGasPrice(rpcUrl = 'https://sepolia.base.org'): Promise<{ gwei: number | null; latencyMs: number; error: string | null }> {
  const r = await timedJsonFetch<{ result?: string }>(rpcUrl, 4000, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_gasPrice', params: [], id: 3 }),
  });
  if (!r.ok || !r.data?.result) {
    return { gwei: null, latencyMs: r.latency_ms, error: r.detail || 'RPC unavailable' };
  }
  try {
    const wei = BigInt(r.data.result);
    const gwei = Number(wei) / 1e9;
    return { gwei: Number.isFinite(gwei) ? gwei : null, latencyMs: r.latency_ms, error: null };
  } catch {
    return { gwei: null, latencyMs: r.latency_ms, error: 'Invalid gasPrice hex' };
  }
}

function formatUnitsHex(hexVal: string, decimals = 18, precision = 4): string | null {
  try {
    const raw = BigInt(hexVal);
    const divisor = BigInt(10) ** BigInt(decimals);
    const whole = raw / divisor;
    const rem = raw % divisor;
    const frac = rem.toString().padStart(decimals, '0').slice(0, precision);
    return precision > 0 ? `${whole.toLocaleString()}.${frac}` : whole.toLocaleString();
  } catch {
    return null;
  }
}

export async function fetchEthBalance(
  address: string,
  rpcUrl = 'https://sepolia.base.org',
): Promise<{ eth: string | null; wei: string | null; error: string | null }> {
  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return { eth: null, wei: null, error: 'Invalid EVM address' };
  }
  const r = await timedJsonFetch<{ result?: string }>(rpcUrl, 4500, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_getBalance', params: [address, 'latest'], id: 4 }),
  });
  if (!r.ok || typeof r.data?.result !== 'string') {
    return { eth: null, wei: null, error: r.detail || 'RPC unavailable' };
  }
  return {
    eth: formatUnitsHex(r.data.result, 18, 5),
    wei: BigInt(r.data.result).toString(),
    error: null,
  };
}

export async function fetchErc20Balance(
  tokenAddress: string,
  ownerAddress: string,
  decimals = 18,
  rpcUrl = 'https://sepolia.base.org',
): Promise<{ formatted: string | null; raw: string | null; error: string | null }> {
  if (!/^0x[a-fA-F0-9]{40}$/.test(tokenAddress) || !/^0x[a-fA-F0-9]{40}$/.test(ownerAddress)) {
    return { formatted: null, raw: null, error: 'Invalid EVM address' };
  }
  const padded = ownerAddress.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const data = `0x70a08231${padded}`;
  const r = await timedJsonFetch<{ result?: string }>(rpcUrl, 4500, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [{ to: tokenAddress, data }, 'latest'],
      id: 5,
    }),
  });
  if (!r.ok || typeof r.data?.result !== 'string' || r.data.result === '0x') {
    return { formatted: null, raw: null, error: r.detail || 'RPC call returned empty' };
  }
  return {
    formatted: formatUnitsHex(r.data.result, decimals, 2),
    raw: BigInt(r.data.result).toString(),
    error: null,
  };
}

export async function verifyContractBytecode(
  address: string,
  rpcUrl = 'https://sepolia.base.org',
): Promise<{ deployed: boolean; bytes: number; latencyMs: number; error: string | null }> {
  const r = await timedJsonFetch<{ result?: string }>(rpcUrl, 4500, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_getCode', params: [address, 'latest'], id: 2 }),
  });
  if (!r.ok || typeof r.data?.result !== 'string') {
    return { deployed: false, bytes: 0, latencyMs: r.latency_ms, error: r.detail || 'RPC unavailable' };
  }
  const code = r.data.result;
  const deployed = code.startsWith('0x') && code.length > 4;
  return {
    deployed,
    bytes: deployed ? Math.floor((code.length - 2) / 2) : 0,
    latencyMs: r.latency_ms,
    error: null,
  };
}

const LIVE_RENDER_ORACLE_URL = 'https://integrity-oracle-7klo.onrender.com';
const LIVE_RENDER_BCC_URL = 'https://bcc-middleware-nb45.onrender.com';

// Transient last-known-good BCC cache (max 60s) used strictly when a subsequent
// 10s poll hits a timeout against a loaded local BCC daemon — always labeled `degraded`.
let lastGoodBccHealth: { data: BccHealthData; ts: number } | null = null;
let lastGoodBccSpool: { data: BccSpoolStatus; ts: number } | null = null;
const BCC_STALE_TTL_MS = 60_000;

/**
 * Assemble a 100% real live SystemSnapshot from the live Render Oracle +
 * same-origin local proxies (Shield :8435, BCC :8000, Super-Cortex :10055) +
 * live Base Sepolia RPC when the local UserAPI backend (:8090) is not running.
 * Zero mocks.
 */
export async function fetchLiveLocalSnapshot(tenantOverride?: string): Promise<SystemSnapshot> {
  const q = tenantOverride ? `?tenant_id=${encodeURIComponent(tenantOverride)}` : '';
  const [
    chainHead,
    renderOracleAgents,
    bccHealth,
    bccSpool,
    shHealth,
    shAgents,
    shSummary,
    shMesh,
    shOutbox,
    shHermes,
    shOpa,
    shExporter,
    shOutcomes,
    shTrace,
    shQuality,
    cxHealth,
    cxStatus,
  ] = await Promise.all([
    fetchLiveChainHead(),
    timedJsonFetch<OracleDirectoryAgent[]>(`${LIVE_RENDER_ORACLE_URL}/v1/agents`, 10000),
    timedJsonFetch<BccHealthData>('/api/bcc/health', 10000),
    timedJsonFetch<BccSpoolStatus>('/api/bcc/spool/status', 10000),
    timedJsonFetch<Record<string, unknown>>('/api/shield/health', 4500),
    timedJsonFetch<{ agents?: Array<Record<string, unknown>>; ontology_version?: string; tenant_id?: string; sources?: Record<string, unknown> }>(`/api/shield/agents${q}`, 5000),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/dashboard-summary${q}`, 6000),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/mesh/status${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/cortex-outbox${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/hermes-status${q}`, 4500),
    timedJsonFetch<ShieldSnapshot['opa']>(`/api/shield/opa/policies${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/exporter-status${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/enforcement-outcomes${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/decision-trace${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>(`/api/shield/detection-quality${q}`, 4500),
    timedJsonFetch<Record<string, unknown>>('/cortex-api/healthz', 6000),
    timedJsonFetch<CortexSnapshot['status']>('/cortex-api/api/status', 4000),
  ]);

  const now = Date.now();
  if (bccHealth.ok && bccHealth.data) lastGoodBccHealth = { data: bccHealth.data, ts: now };
  if (bccSpool.ok && bccSpool.data) lastGoodBccSpool = { data: bccSpool.data, ts: now };
  const bccHealthStale = !bccHealth.ok && lastGoodBccHealth && (now - lastGoodBccHealth.ts) <= BCC_STALE_TTL_MS;
  const bccSpoolStale = !bccSpool.ok && lastGoodBccSpool && (now - lastGoodBccSpool.ts) <= BCC_STALE_TTL_MS;
  const effectiveBccHealth = bccHealth.ok ? bccHealth.data : (bccHealthStale ? lastGoodBccHealth!.data : null);
  const effectiveBccSpool = bccSpool.ok ? bccSpool.data : (bccSpoolStale ? lastGoodBccSpool!.data : null);
  const bccState = bccHealth.ok
    ? (bccSpool.ok ? 'online' : 'degraded')
    : (bccHealthStale ? 'degraded' : 'offline');
  const bccDetail = bccHealth.ok
    ? (bccSpool.ok ? null : (bccSpoolStale ? 'Last live spool reading retained; current poll timed out' : bccSpool.detail))
    : (bccHealthStale ? 'Last live reading retained; current poll timed out' : bccHealth.detail);

  let cxAudit: CortexSnapshot['audit'] = null;
  let cxStrata: CortexSnapshot['strata'] = null;
  let cxSessions: CortexSnapshot['sessions'] = null;
  if (cxStatus.ok) {
    const [au, st, se] = await Promise.all([
      timedJsonFetch<CortexSnapshot['audit']>('/cortex-api/api/audit', 3000),
      timedJsonFetch<CortexSnapshot['strata']>('/cortex-api/api/v2/strata-snapshot', 3000),
      timedJsonFetch<CortexSnapshot['sessions']>('/cortex-api/api/sessions', 3000),
    ]);
    cxAudit = au.ok ? au.data : null;
    cxStrata = st.ok ? st.data : null;
    cxSessions = se.ok ? se.data : null;
  }

  const cortexState = !cxHealth.ok
    ? 'offline'
    : cxStatus.ok
      ? 'online'
      : 'degraded';

  const activeTenant = tenantOverride || shAgents.data?.tenant_id || (shSummary.data?.tenant_id as string | undefined) || null;
  const shAuthed = shAgents.ok || shSummary.ok || shOutbox.ok;

  const oracleAgentsList = renderOracleAgents.ok && Array.isArray(renderOracleAgents.data)
    ? renderOracleAgents.data
    : [];
  const oracleState = renderOracleAgents.ok
    ? 'online'
    : (chainHead.blockNumber != null ? 'degraded' : 'offline');
  const oracleDetail = renderOracleAgents.ok
    ? null
    : (renderOracleAgents.detail || 'Render Oracle unreachable; Base Sepolia RPC head may still be live.');

  return {
    ontology_version: '0.7.0',
    generated_at: new Date().toISOString(),
    cached: false,
    oracle: {
      upstream_url: LIVE_RENDER_ORACLE_URL,
      primary_url: LIVE_RENDER_ORACLE_URL,
      primary_state: renderOracleAgents.ok ? 'online' : 'offline',
      source_target: 'render',
      state: oracleState,
      ok: renderOracleAgents.ok,
      http_status: renderOracleAgents.status,
      latency_ms: renderOracleAgents.ok ? renderOracleAgents.latency_ms : chainHead.latencyMs,
      detail: oracleDetail,
      directory: (renderOracleAgents.ok || chainHead.blockNumber != null)
        ? {
            chain_id: 84532,
            block_number: chainHead.blockNumber ?? undefined,
            agents: oracleAgentsList,
          }
        : null,
      leaderboard: [],
      audit_log: [],
      unregistered_agents: [],
    },
    bcc: {
      upstream_url: 'http://127.0.0.1:8000',
      primary_url: LIVE_RENDER_BCC_URL,
      source_target: 'local_fallback',
      state: bccState,
      ok: bccHealth.ok || Boolean(bccHealthStale),
      http_status: bccHealth.status,
      latency_ms: bccHealth.latency_ms,
      detail: bccDetail,
      health: effectiveBccHealth,
      spool: effectiveBccSpool,
    },
    shield: {
      upstream_url: 'http://127.0.0.1:8435',
      primary_url: 'https://xibalba-shield.onrender.com',
      source_target: 'local_fallback',
      tenant_id: activeTenant,
      state: shHealth.ok ? 'online' : 'offline',
      ok: shHealth.ok,
      http_status: shHealth.status,
      latency_ms: shHealth.latency_ms,
      detail: shHealth.ok ? null : shHealth.detail,
      auth_state: shHealth.ok ? (shAuthed ? 'authenticated' : 'public_only') : 'unavailable',
      agents: shAgents.data,
      summary: shSummary.data,
      mesh: shMesh.data,
      decision_trace: shTrace.data,
      cortex_outbox: shOutbox.data,
      hermes: shHermes.data,
      opa: shOpa.data,
      exporter_status: shExporter.data,
      enforcement_outcomes: shOutcomes.data,
      detection_quality: shQuality.data,
    },
    cortex: {
      upstream_url: 'http://127.0.0.1:10055',
      primary_url: 'https://cortex-managed-pilot.onrender.com',
      source_target: 'local_fallback',
      state: cortexState,
      ok: cxHealth.ok,
      http_status: cxHealth.status,
      latency_ms: cxHealth.latency_ms,
      detail: !cxHealth.ok
        ? cxHealth.detail
        : !cxStatus.ok
          ? `Health OK, /api/status ${cxStatus.detail || 'unavailable'}`
          : null,
      auth_state: cxStatus.ok ? 'authenticated' : cxHealth.ok ? 'public_only' : 'unavailable',
      status: cxStatus.data,
      audit: cxAudit,
      strata: cxStrata,
      sessions: cxSessions,
    },
  };
}

export const systemSnapshotApi = {
  getSystemSnapshot: async (refresh = false, tenantOverride?: string): Promise<SystemSnapshot> => {
    try {
      return await apiGet<SystemSnapshot>(`/api/system/snapshot${refresh ? '?refresh=1' : ''}`);
    } catch (err) {
      if (isLoopbackUserApi()) {
        return fetchLiveLocalSnapshot(tenantOverride);
      }
      throw err;
    }
  },
  getOracleDirectorySnapshot: async (refresh = false): Promise<OracleDirectorySnapshot> => {
    try {
      return await apiGet<OracleDirectorySnapshot>(`/v1/agents/snapshot${refresh ? '?refresh=1' : ''}`);
    } catch (err) {
      if (isLoopbackUserApi()) {
        const r = await timedJsonFetch<OracleDirectoryAgent[]>(`${LIVE_RENDER_ORACLE_URL}/v1/agents`, 10000);
        if (r.ok && Array.isArray(r.data)) {
          return {
            agents: r.data,
            schema_version: 'render.v1.agents',
          };
        }
        return { agents: [], schema_version: 'unavailable' };
      }
      throw err;
    }
  },
  getOracleAgentBundle: async (did: string, refresh = false): Promise<OracleAgentBundle> => {
    try {
      return await apiGet<OracleAgentBundle>(`/v1/agent/${encodeURIComponent(did)}/bundle${refresh ? '?refresh=1' : ''}`);
    } catch (err) {
      if (isLoopbackUserApi()) {
        const encoded = encodeURIComponent(did);
        const r = await timedJsonFetch<Record<string, unknown>>(`${LIVE_RENDER_ORACLE_URL}/v1/agent/${encoded}`, 10000);
        if (r.ok && r.data) {
          return {
            ontology_version: '0.7.0',
            generated_at: new Date().toISOString(),
            did,
            encoded_did: encoded,
            state: 'online',
            ok: true,
            agent: r.data,
          };
        }
        return {
          ontology_version: '0.7.0',
          generated_at: new Date().toISOString(),
          did,
          encoded_did: encoded,
          state: 'offline',
          ok: false,
          detail: r.detail || `Render Oracle (${LIVE_RENDER_ORACLE_URL}) unreachable.`,
        };
      }
      throw err;
    }
  },
  getOracleSubject: async (subject: string): Promise<Record<string, unknown>> => {
    try {
      return await apiGet<Record<string, unknown>>(`/v1/subject/${encodeURIComponent(subject)}`);
    } catch (err) {
      if (isLoopbackUserApi()) {
        const encoded = encodeURIComponent(subject);
        const r = await timedJsonFetch<Record<string, unknown>>(`${LIVE_RENDER_ORACLE_URL}/v1/subject/${encoded}`, 10000);
        if (r.ok && r.data) {
          return {
            ok: true,
            state: 'online',
            subject,
            ...r.data,
          };
        }
        return {
          ok: false,
          state: 'offline',
          subject,
          detail: r.detail || `Render Oracle (${LIVE_RENDER_ORACLE_URL}) unreachable.`,
        };
      }
      throw err;
    }
  },
  getOracleTrace: (traceId: string) =>
    apiGet<Record<string, unknown>>(`/v1/traces/${encodeURIComponent(traceId)}`),
  getBccHealth: async (refresh = false): Promise<UpstreamMeta & { health?: BccHealthData | null }> => {
    try {
      return await apiGet<UpstreamMeta & { health?: BccHealthData | null }>(`/api/bcc/health${refresh ? '?refresh=1' : ''}`);
    } catch (err) {
      if (!isLoopbackUserApi()) throw err;
      const r = await timedJsonFetch<BccHealthData>('/api/bcc/health', 10000);
      return {
        upstream_url: 'http://127.0.0.1:8000',
        source_target: 'local_fallback',
        state: r.ok ? 'online' : 'offline',
        ok: r.ok,
        http_status: r.status,
        latency_ms: r.latency_ms,
        detail: r.detail,
        health: r.data,
      };
    }
  },
  getBccSpoolStatus: async (): Promise<UpstreamMeta & { spool?: BccSpoolStatus | null }> => {
    try {
      return await apiGet<UpstreamMeta & { spool?: BccSpoolStatus | null }>('/api/bcc/spool/status');
    } catch (err) {
      if (!isLoopbackUserApi()) throw err;
      const r = await timedJsonFetch<BccSpoolStatus>('/api/bcc/spool/status', 10000);
      return {
        upstream_url: 'http://127.0.0.1:8000',
        source_target: 'local_fallback',
        state: r.ok ? 'online' : 'offline',
        ok: r.ok,
        http_status: r.status,
        latency_ms: r.latency_ms,
        detail: r.detail,
        spool: r.data,
      };
    }
  },
  getBccSpoolReceipts: async (limit = 20): Promise<UpstreamMeta & { receipts: Array<Record<string, unknown>> }> => {
    try {
      return await apiGet<UpstreamMeta & { receipts: Array<Record<string, unknown>> }>(`/api/bcc/spool/receipts?limit=${limit}`);
    } catch (err) {
      if (!isLoopbackUserApi()) throw err;
      const r = await timedJsonFetch<{ receipts?: Array<Record<string, unknown>> }>(`/api/bcc/spool/receipts?limit=${limit}`, 10000);
      return {
        upstream_url: 'http://127.0.0.1:8000',
        source_target: 'local_fallback',
        state: r.ok ? 'online' : 'offline',
        ok: r.ok,
        http_status: r.status,
        latency_ms: r.latency_ms,
        detail: r.detail,
        receipts: Array.isArray(r.data?.receipts) ? r.data.receipts : [],
      };
    }
  },
  verifyBccToken: async (payload: { token: string; agent_id: string; nonce: number; intended_state_hash: string }) => {
    try {
      return await apiSend<{ valid: boolean }>('POST', '/api/bcc/verify-token', payload);
    } catch (err) {
      if (!isLoopbackUserApi()) throw err;
      const res = await fetch('/api/bcc/verify-token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.detail || data?.error || `HTTP ${res.status}`);
      return data as { valid: boolean };
    }
  },
  bccAdminAllowlist: () => apiGet<{ agents: string[] }>('/api/bcc/admin/clinical-allowlist'),
  bccAdminReputationSync: () => apiSend<Record<string, unknown>>('POST', '/api/bcc/admin/reputation/sync'),
  bccAdminAnchorFlush: () => apiSend<Record<string, unknown>>('POST', '/api/bcc/admin/anchor/flush'),
  bccAdminSpoolRetry: () => apiSend<Record<string, unknown>>('POST', '/api/bcc/admin/spool/retry'),
  getShieldSnapshot: (refresh = false) =>
    apiGet<ShieldSnapshot>(`/api/shield/snapshot${refresh ? '?refresh=1' : ''}`),
  getCortexSnapshot: (refresh = false) =>
    apiGet<CortexSnapshot>(`/cortex-api/api/snapshot${refresh ? '?refresh=1' : ''}`),
};
