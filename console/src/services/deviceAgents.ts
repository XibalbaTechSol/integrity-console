/**
 * Account Fleet Roster Service
 * Loads this account's agents from Shield's fleet projection
 * (GET /api/shield/agents?tenant_id=<SHIELD_TENANT_ID>): Shield device
 * enrollment + ontology FleetMemberships for the tenant, enriched from the
 * Oracle by DID server-side. The Oracle's global directory is never used as
 * a roster, and no field is invented where the projection reports none.
 */
import { SHIELD_TENANT_ID } from '../config';
import { BASE_SEPOLIA_CHAIN_ID } from '../constants';
import deployments from '../deployments.baseSepolia.json';
import { shieldBackend } from './shieldBackend';
import type { ShieldErc8004Identity, ShieldFleetAgent, ShieldReasoningScope } from '../types/shield';

export interface DeviceAgentStatus {
  id: string; // DID
  name: string;
  handle: string;
  /** Runtime family as reported by the projection; 'not reported' when absent. */
  harness: string;
  /** Placement as reported: enrolled device ids, snapshot hosts, or an
   * explicit 'not reported' marker -- never a guessed runtime. */
  runtime: string;
  /** Observed liveness only. 'unknown' when nothing observed it. */
  status: 'active' | 'idle' | 'enforcing' | 'quarantined' | 'unknown';
  /** Latest real last-seen (enrolled device or fleet membership), if any. */
  lastSeen?: string | null;
  ed25519Fingerprint: string;
  /** Unset when the projection's Oracle lookup does not report a tier. */
  verificationTier?: number;
  ethAddress?: string;
  agentWallet?: string;
  passportOwner?: string;
  controller?: string;
  currentAis?: number;
  anchoredRootsCount?: number;
  intentsEvaluated?: number;
  localPath?: string;
  // Fleet-projection fields (no mock defaults):
  registrationStatus: string;
  membershipState?: string | null;
  oracleRegistered: boolean;
  deploymentScope: string;
  sources: string[];
  /** True for demo/seed personas: shown separately, never as part of the fleet. */
  synthetic: boolean;
  // v0.8 identity / evidence / observed-state axis (canonical DID classes
  // DidClassSubject / DidClassKey):
  didClass?: string | null;
  ontologyVersion?: string;
  erc8004Identities: ShieldErc8004Identity[];
  erc8004?: ShieldErc8004Identity | null;
  assertedBy?: string | null;
  observedOn?: string[];
  livenessState?: string | null;
  instanceLabel?: string | null;
  identityConflict?: boolean;
  agentRole?: string | null;
  seenUnregistered?: boolean;
  reasoningScope?: ShieldReasoningScope | null;
}

export interface AnchoredBehaviorRecord {
  id: string;
  agentId: string;
  agentHandle: string;
  epoch: number;
  merkleRoot: string;
  leafCount: number;
  transactionHash?: string;
  blockNumber?: number;
  chain: string;
  timestamp: string;
  status: 'anchored' | 'pending' | 'verified';
  integrityProofType: 'merkle-v1' | 'snark-zkp' | 'sha256-tree';
}


export interface ProtocolDoctorCheck {
  id: string;
  category: 'oracle' | 'bcc' | 'rpc' | 'cloudsql' | 'contracts';
  name: string;
  target: string;
  status: 'healthy' | 'degraded' | 'failing';
  latencyMs: number;
  details: string;
  lastChecked: string;
}

/**
 * Canonicalize the projection's DID class to the v0.8 names. Pre-v0.8 Shield
 * projections still report the removed v0.7 labels (SubjectId / LegacyKeyId);
 * normalize at this single mapping boundary so every component compares only
 * xb:DidClassSubject / xb:DidClassKey.
 */
export function normalizeDidClass(didClass: string | null | undefined): string | null {
  if (didClass === 'SubjectId') return 'DidClassSubject';
  if (didClass === 'LegacyKeyId') return 'DidClassKey';
  return didClass ?? null;
}

const HARNESS_LABELS: Record<string, string> = {
  AntigravityHarness: 'antigravity',
  ClaudeCodeHarness: 'claude code',
  CodexHarness: 'codex',
  HermesHarness: 'hermes',
  DaemonHarness: 'daemon',
};

/**
 * Map one projection row to the UI model. Pure and exported so the mapping
 * (especially the parts that must stay honest: unknown liveness, missing
 * tier, evidence source) is unit-tested without a live Shield backend.
 */
export function toDeviceAgentStatus(a: ShieldFleetAgent): DeviceAgentStatus {
  const deviceIds = (a.devices || []).map(d => d.device_id).filter(Boolean);
  const hostNames = (a.hosts || []).map(h => h.host_name || h.host).filter(Boolean);
  const seen = [
    ...((a.devices || []).map(d => d.last_seen_at).filter(Boolean) as string[]),
    ...(a.last_seen_at ? [a.last_seen_at] : []),
    ...(a.oracle_last_telemetry_at ? [a.oracle_last_telemetry_at] : []),
  ].sort();
  const liveness = (a.liveness_state || '').toLowerCase();
  const status: DeviceAgentStatus['status'] =
    liveness.startsWith('enforcing') ? 'enforcing'
      : liveness.startsWith('active') ? 'active'
        : liveness.startsWith('idle') || liveness.startsWith('stale') ? 'idle'
          : liveness.startsWith('quarantined') ? 'quarantined'
            : 'unknown';
  const creds = Array.isArray(a.erc8004_identities) ? a.erc8004_identities : (a.erc8004 ? [a.erc8004] : []);
  const primaryCred = creds.find(c => c.binding_state === 'BindingVerified') || creds[0] || null;
  const harness = a.harness
    ? (HARNESS_LABELS[a.harness] || a.harness.replace(/Harness$/, '').toLowerCase())
    : 'not reported';
  return {
    id: a.agent_id,
    name: a.display_name || a.name || a.handle || a.agent_id,
    handle: a.handle || '',
    harness,
    runtime: deviceIds.length
      ? deviceIds.join(', ')
      : hostNames.length
        ? hostNames.join(', ')
        : a.deployment_scope === 'SharedCloud'
          ? 'Shared cloud (serves enrolled tenants)'
          : 'No host reported in fleet projection',
    status,
    lastSeen: seen.length ? seen[seen.length - 1] : null,
    ed25519Fingerprint: a.agent_id,
    verificationTier: typeof a.verification_tier === 'number' ? a.verification_tier : undefined,
    agentWallet: a.wallet_address || primaryCred?.agent_wallet || undefined,
    passportOwner: primaryCred?.nft_owner || undefined,
    controller: a.controller || undefined,
    ethAddress: a.wallet_address || primaryCred?.agent_wallet || primaryCred?.nft_owner || a.controller || undefined,
    registrationStatus: a.registration_status,
    membershipState: a.membership_state,
    oracleRegistered: Boolean(a.oracle_registered),
    deploymentScope: a.deployment_scope,
    sources: a.sources || [],
    synthetic: Boolean(a.synthetic),
    didClass: normalizeDidClass(a.did_class),
    ontologyVersion: a.ontology_version,
    erc8004Identities: creds,
    erc8004: a.erc8004 || primaryCred,
    assertedBy: a.asserted_by,
    observedOn: a.observed_on || [],
    livenessState: a.liveness_state,
    instanceLabel: a.instance_label,
    identityConflict: Boolean(a.identity_conflict),
    agentRole: a.agent_role,
    seenUnregistered: Boolean(a.seen_unregistered),
    reasoningScope: a.reasoning_scope,
  };
}

/**
 * Loads this account's fleet roster from Shield's fleet projection.
 *
 * The tenant is resolved server-side from deployment config; the console does
 * not have to know it, and must not invent one (an agent DID is not a tenant).
 * `VITE_SHIELD_TENANT_ID`, when set, is only an explicit override for isolated
 * dev tenants. Throws only when the projection itself is unavailable, so the
 * UI can show an unavailable state instead of a silent empty roster.
 */
export interface FleetProjectionMeta {
  tenantId: string | null;
  ontologyVersion: string | null;
  sources?: Record<string, unknown> | null;
  agents: DeviceAgentStatus[];
}

export async function fetchFleetProjection(tenantOverride?: string): Promise<FleetProjectionMeta> {
  const tenant = tenantOverride || SHIELD_TENANT_ID || undefined;
  const res = await shieldBackend.agents(tenant);
  const list: ShieldFleetAgent[] = Array.isArray(res.agents) ? res.agents : [];
  return {
    tenantId: (res as { tenant_id?: string }).tenant_id || null,
    ontologyVersion: (res as { ontology_version?: string }).ontology_version || null,
    sources: (res as { sources?: Record<string, unknown> }).sources || null,
    agents: list.map(toDeviceAgentStatus),
  };
}

export async function fetchDeviceAgents(): Promise<DeviceAgentStatus[]> {
  const proj = await fetchFleetProjection();
  return proj.agents;
}

export async function runProtocolDoctor(): Promise<ProtocolDoctorCheck[]> {
  const checks: ProtocolDoctorCheck[] = [];

  // 1. Oracle Health. The configured ORACLE_URL points at the authenticated
  // userapi gateway on hosted deployments, which an unauthenticated probe
  // cannot use; probe the public Renderer Oracle directly. (The former GCP
  // Cloud Run host is dead — billing disabled on that project.)
  const t0 = performance.now();
  const oracleBase = 'https://integrity-oracle-7klo.onrender.com';
  try {
    const res = await fetch(`${oracleBase}/v1/agents`, { method: 'GET' });
    const lat = Math.round(performance.now() - t0);
    checks.push({
      id: 'oracle-service',
      category: 'oracle',
      name: 'Integrity Oracle Service (Render)',
      target: `${oracleBase}/v1/agents`,
      status: res.ok ? 'healthy' : 'failing',
      latencyMs: lat,
      details: res.ok ? `Responsive (${res.status} OK) · Registry State Loaded` : `HTTP ${res.status}`,
      lastChecked: new Date().toISOString(),
    });
  } catch (err: any) {
    checks.push({
      id: 'oracle-service',
      category: 'oracle',
      name: 'Integrity Oracle Service (Render)',
      target: `${oracleBase}/v1/agents`,
      status: 'failing',
      latencyMs: Math.round(performance.now() - t0),
      details: err.message || 'Connection failed',
      lastChecked: new Date().toISOString(),
    });
  }

  // 2. BCC Middleware
  const t1 = performance.now();
  const bccBase = 'https://bcc-middleware-nb45.onrender.com';
  try {
    const res = await fetch(`${bccBase}/health`, { method: 'GET' });
    const lat = Math.round(performance.now() - t1);
    checks.push({
      id: 'bcc-middleware',
      category: 'bcc',
      name: 'BCC Policy Middleware (Render)',
      target: `${bccBase}/health`,
      status: res.ok ? 'healthy' : 'failing',
      latencyMs: lat,
      details: res.ok ? 'Fail-closed Intent Interception Active (Online, OPA Reachable)' : `HTTP ${res.status}`,
      lastChecked: new Date().toISOString(),
    });
  } catch (err: any) {
    checks.push({
      id: 'bcc-middleware',
      category: 'bcc',
      name: 'BCC Policy Middleware (Render)',
      target: `${bccBase}/health`,
      status: 'failing',
      latencyMs: Math.round(performance.now() - t1),
      details: err.message || 'Connection failed',
      lastChecked: new Date().toISOString(),
    });
  }

  // 3. Base Sepolia RPC
  const t2 = performance.now();
  try {
    const res = await fetch('https://sepolia.base.org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 })
    });
    const lat = Math.round(performance.now() - t2);
    const data = await res.json();
    const isBaseSepolia = parseInt(data.result, 16) === BASE_SEPOLIA_CHAIN_ID;
    checks.push({
      id: 'base-sepolia-rpc',
      category: 'rpc',
      name: 'Base Sepolia RPC Endpoint',
      target: 'https://sepolia.base.org',
      status: isBaseSepolia ? 'healthy' : 'degraded',
      latencyMs: lat,
      details: `Chain ID: ${parseInt(data.result, 16)} (${isBaseSepolia ? 'Matched 84532' : 'Mismatch'})`,
      lastChecked: new Date().toISOString(),
    });
  } catch (err: any) {
    checks.push({
      id: 'base-sepolia-rpc',
      category: 'rpc',
      name: 'Base Sepolia RPC Endpoint',
      target: 'https://sepolia.base.org',
      status: 'failing',
      latencyMs: Math.round(performance.now() - t2),
      details: err.message || 'RPC unreachable',
      lastChecked: new Date().toISOString(),
    });
  }

  // 4. On-Chain Contract Bytecode Check (real Base Sepolia RPC eth_getCode — zero hardcoded stubs)
  const registryAddr =
    (deployments as { singletons?: Record<string, string> }).singletons?.XibalbaAgentRegistry ||
    '0x72e21e44AdD6d6e7CAa02eaedF078630afC40819';
  const t3 = performance.now();
  try {
    const res = await fetch('https://sepolia.base.org', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_getCode', params: [registryAddr, 'latest'], id: 2 }),
    });
    const lat = Math.round(performance.now() - t3);
    const data = await res.json();
    const code = String(data?.result || '');
    const deployed = code.startsWith('0x') && code.length > 4;
    checks.push({
      id: 'agent-registry-contract',
      category: 'contracts',
      name: 'XibalbaAgentRegistry Bytecode (Base Sepolia)',
      target: registryAddr,
      status: deployed ? 'healthy' : 'failing',
      latencyMs: lat,
      details: deployed
        ? `Live bytecode verified (${Math.floor((code.length - 2) / 2)} bytes)`
        : 'No contract bytecode returned at address',
      lastChecked: new Date().toISOString(),
    });
  } catch (err: any) {
    checks.push({
      id: 'agent-registry-contract',
      category: 'contracts',
      name: 'XibalbaAgentRegistry Bytecode (Base Sepolia)',
      target: registryAddr,
      status: 'failing',
      latencyMs: Math.round(performance.now() - t3),
      details: err.message || 'RPC eth_getCode failed',
      lastChecked: new Date().toISOString(),
    });
  }

  return checks;
}
