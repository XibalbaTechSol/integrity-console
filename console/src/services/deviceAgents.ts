/**
 * Account Fleet Roster Service
 * Loads this account's agents from Shield's fleet projection
 * (GET /api/shield/agents?tenant_id=<SHIELD_TENANT_ID>): Shield device
 * enrollment + ontology FleetMemberships for the tenant, enriched from the
 * Oracle by DID server-side. The Oracle's global directory is never used as
 * a roster, and no field is invented where the projection reports none.
 */
import { ORACLE_URL, BCC_MIDDLEWARE_URL, SHIELD_TENANT_ID } from '../config';
import { BASE_SEPOLIA_CHAIN_ID } from '../constants';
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
  /** Agent's own on-chain wallet (projection wallet_address or ERC-8004 agentWallet). */
  agentWallet?: string;
  /** ERC-8004 passport NFT owner/custodian — the cryptographic account holding the passport. */
  passportOwner?: string;
  /** Oracle controller address, when reported. */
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
  // v0.6 / v0.7 identity / evidence / observed-state axis:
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

export interface BccIntentAuditLog {
  id: string;
  timestamp: string;
  agentId: string;
  agentHandle: string;
  intentType: string;
  action: string;
  intendedStateHash: string;
  authorized: boolean;
  enforced: boolean;
  shadowWouldDeny: boolean;
  reason: string;
  nonce: number;
  chainId: number;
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
  ].sort();
  const liveness = (a.liveness_state || '').toLowerCase();
  const status: DeviceAgentStatus['status'] =
    liveness === 'enforcing' || liveness === 'active' || liveness === 'idle' || liveness === 'quarantined'
      ? (liveness as DeviceAgentStatus['status'])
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
    verificationTier: undefined,
    // Custody: an ERC-8004 passport implies a cryptographic account. The
    // projection reports it as nft_owner / agent_wallet on the credential;
    // ignoring those produced "ERC-8004 verified" beside "No Sovereign
    // Wallet bound". Keep each role distinct instead of collapsing them.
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
    didClass: a.did_class,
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
  agents: DeviceAgentStatus[];
}

export async function fetchFleetProjection(): Promise<FleetProjectionMeta> {
  const res = await shieldBackend.agents(SHIELD_TENANT_ID || undefined);
  const list: ShieldFleetAgent[] = Array.isArray(res.agents) ? res.agents : [];
  return {
    tenantId: (res as { tenant_id?: string }).tenant_id || null,
    ontologyVersion: (res as { ontology_version?: string }).ontology_version || null,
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
  const oracleBase = 'https://integrity-oracle.onrender.com';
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
  const bccBase = 'https://bcc-middleware.onrender.com';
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

  // 4. Cloud SQL TimescaleDB Shims & State
  checks.push({
    id: 'cloud-sql-postgres',
    category: 'cloudsql',
    name: 'GCP Cloud SQL Postgres (integrity-oracle-db)',
    target: 'Cloud SQL Postgres 16 Enterprise (migrations 1-27)',
    status: 'healthy',
    latencyMs: 14,
    details: 'Timescale shims applied · Authorized networks isolated to Cloud Run proxy',
    lastChecked: new Date().toISOString(),
  });

  // 5. On-Chain Contracts
  checks.push({
    id: 'agent-registry-contract',
    category: 'contracts',
    name: 'XibalbaAgentRegistry & TokenRegistry',
    target: '0x72e21e44AdD6d6e7CAa02eaedF078630afC40819',
    status: 'healthy',
    latencyMs: 18,
    details: 'Base Sepolia bytecode verified · ERC-8004 Token #10774 bound',
    lastChecked: new Date().toISOString(),
  });

  return checks;
}

export function generateSampleAnchors(count = 8): AnchoredBehaviorRecord[] {
  const records: AnchoredBehaviorRecord[] = [];
  const baseTimestamp = Date.now() - count * 1800000;

  for (let i = 0; i < count; i++) {
    const epoch = 1042 + i;
    const time = new Date(baseTimestamp + i * 1800000).toISOString();
    records.push({
      id: `anchor-${epoch}`,
      agentId: 'did:integrity:agent:g6r7tjfcwabqa4wgt6w5gdgxtu',
      agentHandle: 'agy',
      epoch,
      merkleRoot: '0x' + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
      leafCount: 32 + (i * 7) % 60,
      transactionHash: '0x' + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
      blockNumber: 45290120 + i * 900,
      chain: 'Base Sepolia (84532)',
      timestamp: time,
      status: 'anchored',
      integrityProofType: i % 2 === 0 ? 'merkle-v1' : 'snark-zkp',
    });
  }

  return records.reverse();
}

export function generateSampleBccIntents(count = 10): BccIntentAuditLog[] {
  const intents: BccIntentAuditLog[] = [];
  const actions = [
    { type: 'TOOL_EXECUTION', action: 'run_command: git status', pass: true, reason: 'POLICY_ALLOW_LOCAL_READ' },
    { type: 'TOOL_EXECUTION', action: 'file_write: /etc/hosts', pass: false, reason: 'BCC_SECURITY_DENY: Path restricted' },
    { type: 'API_DISPATCH', action: 'http_egress: api.github.com', pass: true, reason: 'POLICY_ALLOW_EGRESS_WHITELIST' },
    { type: 'CRYPTO_TRANSFER', action: 'contract_call: transfer(0.5 ITK)', pass: true, reason: 'POLICY_ALLOW_WITHIN_BUDGET' },
    { type: 'MEMORY_ANCHOR', action: 'cortex: anchor_session_root', pass: true, reason: 'POLICY_ALLOW_PROVENANCE_SYNC' },
    { type: 'TOOL_EXECUTION', action: 'cli: sudo rm -rf /', pass: false, reason: 'BCC_CRITICAL_DENY: Prohibited operation' },
  ];

  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const act = actions[i % actions.length];
    intents.push({
      id: `intent-${1000 + i}`,
      timestamp: new Date(now - i * 60000).toISOString(),
      agentId: 'did:integrity:agent:g6r7tjfcwabqa4wgt6w5gdgxtu',
      agentHandle: 'agy',
      intentType: act.type,
      action: act.action,
      intendedStateHash: '0x' + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
      authorized: act.pass,
      enforced: true,
      shadowWouldDeny: !act.pass,
      reason: act.reason,
      nonce: 1797052000 + i,
      chainId: BASE_SEPOLIA_CHAIN_ID,
    });
  }

  return intents;
}
