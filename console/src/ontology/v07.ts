/**
 * Canonical xibalba-ontology v0.7.0 vocabulary & helpers for Integrity Console.
 * Mirrors xibalba_ontology/namespaces.py, integrity-core.ttl, scope.ttl,
 * memory.ttl, and telemetry.ttl. Never mints new xb: terms or invents status.
 */

export const ONTOLOGY_VERSION = '0.7.0' as const;

export const SUBJECT_DID_RE = /^did:integrity:agent:[a-z2-7]{26}$/;
export const LEGACY_KEY_DID_RE = /^did:integrity:[0-9a-f]{64}$/;

export type Tone = 'ok' | 'warn' | 'err' | 'accent' | 'muted';

export type DidClassId = 'SubjectId' | 'LegacyKeyId' | 'Unknown';
export type BindingStateId = 'BindingVerified' | 'BindingPending' | 'BindingRevoked';
export type LivenessStateId =
  | 'LivenessActive'
  | 'LivenessEnforcing'
  | 'LivenessIdle'
  | 'LivenessQuarantined'
  | 'LivenessUnknown';
export type RegistrationStateId =
  | 'RegistrationStateRegistered'
  | 'RegistrationStatePendingVerification'
  | 'RegistrationStateExpired'
  | 'Unregistered';
export type DeploymentScopeId = 'DedicatedLocal' | 'SharedCloud' | 'TenantSoftware' | 'Unknown';
export type ControlZoneId = 'GreenZone' | 'YellowZone' | 'RedZone' | 'Unknown';
export type AnchorStateId = 'AnchorStateAnchored' | 'AnchorStatePending' | 'AnchorStateFailed';
export type UpstreamState =
  | 'online'
  | 'degraded'
  | 'rate_limited'
  | 'suspended'
  | 'auth_required'
  | 'offline'
  | 'not_found'
  | 'unknown';

export const DID_CLASS_META: Record<DidClassId, { id: DidClassId; label: string; detail: string; tone: Tone; rotatable: boolean | null }> = {
  SubjectId: {
    id: 'SubjectId',
    label: 'SubjectId',
    detail: 'Durable logical-agent DID (survives key rotation)',
    tone: 'ok',
    rotatable: true,
  },
  LegacyKeyId: {
    id: 'LegacyKeyId',
    label: 'LegacyKeyId',
    detail: 'Key-derived DID (non-rotatable)',
    tone: 'warn',
    rotatable: false,
  },
  Unknown: {
    id: 'Unknown',
    label: 'Unclassified DID',
    detail: 'Does not match v0.7 SubjectId or LegacyKeyId pattern',
    tone: 'muted',
    rotatable: null,
  },
};

export function classifyDid(did: string | null | undefined, explicitClass?: string | null) {
  const raw = String(explicitClass || '').trim();
  if (raw === 'SubjectId' || raw === 'DidClassSubject') return DID_CLASS_META.SubjectId;
  if (raw === 'LegacyKeyId' || raw === 'DidClassKey') return DID_CLASS_META.LegacyKeyId;
  const value = String(did || '').trim();
  if (SUBJECT_DID_RE.test(value)) return DID_CLASS_META.SubjectId;
  if (LEGACY_KEY_DID_RE.test(value)) return DID_CLASS_META.LegacyKeyId;
  return DID_CLASS_META.Unknown;
}

export const BINDING_STATE_META: Record<BindingStateId, { id: BindingStateId; label: string; short: string; tone: Tone }> = {
  BindingVerified: { id: 'BindingVerified', label: 'BindingVerified', short: 'Verified', tone: 'ok' },
  BindingPending: { id: 'BindingPending', label: 'BindingPending', short: 'Pending', tone: 'warn' },
  BindingRevoked: { id: 'BindingRevoked', label: 'BindingRevoked', short: 'Revoked', tone: 'err' },
};

export function normalizeBindingState(raw?: string | null) {
  const key = String(raw || '').trim().toLowerCase().split(/[#/:]/).pop() || '';
  if (key === 'verified' || key === 'bindingverified') return BINDING_STATE_META.BindingVerified;
  if (key === 'revoked' || key === 'bindingrevoked' || key === 'transfer_conflict' || key === 'transferconflict') {
    return BINDING_STATE_META.BindingRevoked;
  }
  return BINDING_STATE_META.BindingPending;
}

export interface Erc8004Like {
  registry?: string | null;
  chain_id?: number | string | null;
  token_id?: number | string | null;
  binding_state?: string | null;
  binding_status?: string | null;
  nft_owner?: string | null;
  agent_wallet?: string | null;
  verified_at?: string | null;
  registration_uri?: string | null;
  registration_sha256?: string | null;
}

export function formatPassportKey(cred?: Erc8004Like | null): string {
  if (!cred) return '';
  const st = normalizeBindingState(cred.binding_state || cred.binding_status);
  return `#${cred.token_id} · c${cred.chain_id} · ${st.short}`;
}

export const LIVENESS_META: Record<LivenessStateId, { id: LivenessStateId; label: string; tone: Tone }> = {
  LivenessActive: { id: 'LivenessActive', label: 'active', tone: 'ok' },
  LivenessEnforcing: { id: 'LivenessEnforcing', label: 'enforcing', tone: 'ok' },
  LivenessIdle: { id: 'LivenessIdle', label: 'idle', tone: 'accent' },
  LivenessQuarantined: { id: 'LivenessQuarantined', label: 'quarantined', tone: 'err' },
  LivenessUnknown: { id: 'LivenessUnknown', label: 'unknown (not observed)', tone: 'muted' },
};

/** Absence of an observed liveness signal MUST render as Unknown, never Active. */
export function normalizeLiveness(raw?: string | null) {
  const key = String(raw || '').trim().toLowerCase().split(/[#/:]/).pop() || '';
  if (key === 'active' || key === 'livenessactive') return LIVENESS_META.LivenessActive;
  if (key === 'enforcing' || key === 'livenessenforcing') return LIVENESS_META.LivenessEnforcing;
  if (key === 'idle' || key === 'livenessidle') return LIVENESS_META.LivenessIdle;
  if (key === 'quarantined' || key === 'livenessquarantined') return LIVENESS_META.LivenessQuarantined;
  return LIVENESS_META.LivenessUnknown;
}

export const REGISTRATION_META: Record<RegistrationStateId, { id: RegistrationStateId; label: string; tone: Tone }> = {
  RegistrationStateRegistered: { id: 'RegistrationStateRegistered', label: 'registered', tone: 'ok' },
  RegistrationStatePendingVerification: { id: 'RegistrationStatePendingVerification', label: 'pending verification', tone: 'warn' },
  RegistrationStateExpired: { id: 'RegistrationStateExpired', label: 'expired', tone: 'err' },
  Unregistered: { id: 'Unregistered', label: 'not registered', tone: 'muted' },
};

export function normalizeRegistrationState(raw?: string | null, oracleRegistered?: boolean | null) {
  const key = String(raw || '').trim().toLowerCase().split(/[#/:]/).pop() || '';
  if (key === 'registered' || key === 'registrationstateregistered' || key === 'verified') {
    return REGISTRATION_META.RegistrationStateRegistered;
  }
  if (
    key === 'pending'
    || key === 'pending_verification'
    || key === 'pendingverification'
    || key === 'registrationstatependingverification'
  ) {
    return REGISTRATION_META.RegistrationStatePendingVerification;
  }
  if (key === 'expired' || key === 'registrationstateexpired') {
    return REGISTRATION_META.RegistrationStateExpired;
  }
  if (oracleRegistered === true) return REGISTRATION_META.RegistrationStateRegistered;
  return REGISTRATION_META.Unregistered;
}

export const DEPLOYMENT_SCOPE_META: Record<DeploymentScopeId, { id: DeploymentScopeId; label: string; tone: Tone }> = {
  DedicatedLocal: { id: 'DedicatedLocal', label: 'DedicatedLocal', tone: 'accent' },
  SharedCloud: { id: 'SharedCloud', label: 'SharedCloud', tone: 'ok' },
  TenantSoftware: { id: 'TenantSoftware', label: 'TenantSoftware', tone: 'muted' },
  Unknown: { id: 'Unknown', label: 'not reported', tone: 'muted' },
};

export function normalizeDeploymentScope(raw?: string | null) {
  const key = String(raw || '').trim().toLowerCase().split(/[#/:]/).pop() || '';
  if (key === 'dedicatedlocal' || key === 'dedicated_local' || key === 'local') return DEPLOYMENT_SCOPE_META.DedicatedLocal;
  if (key === 'sharedcloud' || key === 'shared_cloud' || key === 'cloud') return DEPLOYMENT_SCOPE_META.SharedCloud;
  if (key === 'tenantsoftware' || key === 'tenant_software') return DEPLOYMENT_SCOPE_META.TenantSoftware;
  return DEPLOYMENT_SCOPE_META.Unknown;
}

export const CONTROL_ZONE_META: Record<ControlZoneId, { id: ControlZoneId; label: string; ceiling: string; rank: number; tone: Tone }> = {
  GreenZone: { id: 'GreenZone', label: 'GreenZone', ceiling: 'Execute', rank: 2, tone: 'ok' },
  YellowZone: { id: 'YellowZone', label: 'YellowZone', ceiling: 'Draft', rank: 1, tone: 'warn' },
  RedZone: { id: 'RedZone', label: 'RedZone', ceiling: 'Read', rank: 0, tone: 'err' },
  Unknown: { id: 'Unknown', label: 'Unscored', ceiling: '—', rank: -1, tone: 'muted' },
};

export function controlZoneSpec(raw?: string | null) {
  const key = String(raw || '').trim().toLowerCase().split(/[#/:]/).pop() || '';
  if (key === 'green' || key === 'greenzone') return CONTROL_ZONE_META.GreenZone;
  if (key === 'yellow' || key === 'yellowzone') return CONTROL_ZONE_META.YellowZone;
  if (key === 'red' || key === 'redzone') return CONTROL_ZONE_META.RedZone;
  return CONTROL_ZONE_META.Unknown;
}

export const ACTION_CLASSES = [
  { id: 'Read', rank: 0, description: 'Read-only inspection; permitted in Red, Yellow, and Green zones.' },
  { id: 'Draft', rank: 1, description: 'Produces proposals/artifacts without committing state; Yellow and Green.' },
  { id: 'Execute', rank: 2, description: 'Default restricted class for external effects; Green zone only.' },
  { id: 'Escalate', rank: 3, description: 'Human hand-off; ALWAYS permitted in every control zone (requiresHumanApproval=true).' },
] as const;

export const ANCHOR_STATE_META: Record<AnchorStateId, { id: AnchorStateId; label: string; tone: Tone }> = {
  AnchorStateAnchored: { id: 'AnchorStateAnchored', label: 'anchored', tone: 'ok' },
  AnchorStatePending: { id: 'AnchorStatePending', label: 'pending', tone: 'warn' },
  AnchorStateFailed: { id: 'AnchorStateFailed', label: 'failed', tone: 'err' },
};

export function normalizeAnchorState(raw?: string | null) {
  const key = String(raw || '').trim().toLowerCase().split(/[#/:]/).pop() || '';
  if (key === 'anchored' || key === 'anchorstateanchored') return ANCHOR_STATE_META.AnchorStateAnchored;
  if (key === 'failed' || key === 'anchorstatefailed') return ANCHOR_STATE_META.AnchorStateFailed;
  return ANCHOR_STATE_META.AnchorStatePending;
}

export const STEP_KIND_LABELS: Record<string, string> = {
  llm: 'LLM',
  llmstep: 'LLM',
  tool: 'Tool',
  toolstep: 'Tool',
  memory: 'Memory',
  memorystep: 'Memory',
  guardrail: 'Guardrail',
  guardrailstep: 'Guardrail',
  policy: 'Policy check',
  policystep: 'Policy check',
  a2a: 'Agent-to-agent',
  a2astep: 'Agent-to-agent',
  graph: 'Graph node',
  graphstep: 'Graph node',
  humanreview: 'Human review',
  humanreviewstep: 'Human review',
};

export function formatStepKind(raw?: string | null): string {
  if (!raw) return 'Graph node';
  const key = String(raw).trim().toLowerCase().split(/[#/:]/).pop() || '';
  return STEP_KIND_LABELS[key] || String(raw);
}

const HARNESS_MAP: Record<string, string> = {
  antigravity: 'Antigravity',
  antigravityharness: 'Antigravity',
  'claude-code': 'Claude Code',
  claudecode: 'Claude Code',
  claudecodeharness: 'Claude Code',
  codex: 'Codex',
  codexharness: 'Codex',
  hermes: 'Hermes',
  hermesharness: 'Hermes',
  daemon: 'Daemon',
  daemonharness: 'Daemon',
  custom: 'Custom',
  customharness: 'Custom',
};

export function formatHarness(raw?: string | null): string {
  if (!raw) return 'not reported';
  const key = String(raw).trim().toLowerCase().split(/[#/:]/).pop() || '';
  return HARNESS_MAP[key] || String(raw);
}

const ROLE_MAP: Record<string, string> = {
  orchestrator: 'Orchestrator',
  orchestratorrole: 'Orchestrator',
  'engineering harness': 'Engineering Harness',
  engineering_harness: 'Engineering Harness',
  engineeringharnessrole: 'Engineering Harness',
  'endpoint enforcer': 'Endpoint Enforcer',
  endpoint_enforcer: 'Endpoint Enforcer',
  endpointenforcerrole: 'Endpoint Enforcer',
  'cloud reasoner': 'Cloud Reasoner',
  cloud_reasoner: 'Cloud Reasoner',
  cloudreasonerrole: 'Cloud Reasoner',
  'domain agent': 'Domain Agent',
  domain_agent: 'Domain Agent',
  domainagentrole: 'Domain Agent',
  'quant agent': 'Quant Agent',
  quant_agent: 'Quant Agent',
  quantagentrole: 'Quant Agent',
};

export function formatRole(raw?: string | null): string {
  if (!raw) return 'not reported';
  const key = String(raw).trim().toLowerCase().split(/[#/:]/).pop() || '';
  return ROLE_MAP[key] || String(raw);
}

export const UPSTREAM_STATE_META: Record<UpstreamState, { label: string; tone: Tone }> = {
  online: { label: 'Online', tone: 'ok' },
  degraded: { label: 'Degraded', tone: 'warn' },
  rate_limited: { label: 'Rate-limited (429)', tone: 'warn' },
  suspended: { label: 'Suspended (503)', tone: 'err' },
  auth_required: { label: 'Auth required', tone: 'warn' },
  offline: { label: 'Offline', tone: 'err' },
  not_found: { label: 'Not found', tone: 'muted' },
  unknown: { label: 'Checking', tone: 'muted' },
};

export function upstreamStateMeta(state?: string | null) {
  const key = String(state || 'unknown').toLowerCase() as UpstreamState;
  return UPSTREAM_STATE_META[key] || UPSTREAM_STATE_META.unknown;
}

export const MEMORY_AXES = {
  types: ['SemanticMemory', 'EpisodicMemory', 'ProceduralMemory', 'TaxonomicMemory', 'Thought'],
  epistemic: ['fact', 'inference', 'assumption', 'belief', 'goal', 'observation', 'rule', 'decision'],
  lifecycle: ['active', 'superseded', 'contradicted', 'quarantined', 'forgotten'],
  visibility: ['private', 'namespace', 'tenant', 'shared', 'public'],
  strata: ['STAGING', 'EPISODIC', 'SEMANTIC', 'SUPERSEDED', 'TOMBSTONED'],
} as const;

export function hasIdentityConflict(agent: { identity_conflict?: boolean; hosts?: Array<unknown> } | null | undefined): boolean {
  if (!agent) return false;
  if (agent.identity_conflict === true) return true;
  return Array.isArray(agent.hosts) && agent.hosts.length > 1;
}

export function splitRealAndSynthetic<T extends { synthetic?: boolean }>(items: T[] = []): { real: T[]; synthetic: T[] } {
  const real: T[] = [];
  const synthetic: T[] = [];
  for (const item of items) {
    if (item?.synthetic) synthetic.push(item);
    else real.push(item);
  }
  return { real, synthetic };
}

export function shortId(value?: string | null, head = 14, tail = 6): string {
  const text = String(value || '').trim();
  if (!text) return '—';
  if (text.length <= head + tail + 3) return text;
  return `${text.slice(0, head)}…${text.slice(-tail)}`;
}

export function formatTimeAgo(iso?: string | null): string {
  if (!iso) return 'not observed';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return String(iso);
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}
