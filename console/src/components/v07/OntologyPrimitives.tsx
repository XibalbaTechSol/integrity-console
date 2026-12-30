import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Server,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  classifyDid,
  controlZoneSpec,
  formatHarness,
  formatPassportKey,
  formatRole,
  formatTimeAgo,
  hasIdentityConflict,
  normalizeAnchorState,
  normalizeBindingState,
  normalizeDeploymentScope,
  normalizeLiveness,
  normalizeRegistrationState,
  shortId,
  splitRealAndSynthetic,
  upstreamStateMeta,
  type Erc8004Like,
  type Tone,
} from '../../ontology/v07';
import { systemSnapshotApi, type OracleAgentBundle } from '../../services/systemSnapshot';

export interface UnifiedAgent {
  id: string;
  did?: string;
  handle?: string | null;
  displayName?: string | null;
  name?: string | null;
  instanceLabel?: string | null;
  identityConflict?: boolean;
  identity_conflict?: boolean;
  didClass?: string | null;
  did_class?: string | null;
  deploymentScope?: string | null;
  deployment_scope?: string | null;
  livenessState?: string | null;
  liveness_state?: string | null;
  registrationStatus?: string | null;
  registration_status?: string | null;
  membershipState?: string | null;
  oracleRegistered?: boolean;
  oracle_registered?: boolean;
  harness?: string | null;
  agentRole?: string | null;
  agent_role?: string | null;
  assertedBy?: string | null;
  asserted_by?: string | null;
  observedOn?: string[];
  observed_on?: string[];
  sources?: string[];
  hosts?: Array<{ host?: string; host_name?: string | null }>;
  devices?: Array<{ device_id?: string; agent_label?: string | null }>;
  walletAddress?: string | null;
  wallet_address?: string | null;
  controller?: string | null;
  memoryScope?: string | null;
  memory_scope?: string | null;
  lastSeen?: string | null;
  last_seen_at?: string | null;
  synthetic?: boolean;
  verificationTier?: number | null;
  erc8004Identities?: Erc8004Like[];
  erc8004_identities?: Erc8004Like[];
  erc8004?: Erc8004Like | null;
}

export function Pill({ tone = 'muted', children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  return <span className={`ic-pill ic-pill-${tone}`} title={title}>{children}</span>;
}

export function Dot({ tone = 'muted' }: { tone?: Tone }) {
  return <span className={`ic-dot ic-dot-${tone}`} aria-hidden="true" />;
}

export function UpstreamPill({ label, state, latencyMs, title }: { label: string; state?: string | null; latencyMs?: number | null; title?: string }) {
  const meta = upstreamStateMeta(state);
  return (
    <span className={`ic-pill ic-pill-${meta.tone}`} title={title || `${label}: ${meta.label}`}>
      <Dot tone={meta.tone} />
      <span>{label}: {meta.label}</span>
      {typeof latencyMs === 'number' && meta.tone === 'ok' ? <span className="ic-faint">{latencyMs}ms</span> : null}
    </span>
  );
}

export function KpiCard({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: Tone }) {
  return (
    <div className="ic-kpi">
      <div className="ic-kpi-label">{label}</div>
      <div className="ic-kpi-val" style={tone ? { color: `var(--${tone})` } : undefined}>{value}</div>
      {sub ? <div className="ic-kpi-sub">{sub}</div> : null}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="ic-empty">
      <strong>{title}</strong>
      <div>{description}</div>
      {action ? <div style={{ marginTop: 12 }}>{action}</div> : null}
    </div>
  );
}

export function DidChip({ value, explicitClass, showClass = true, full = false }: { value?: string | null; explicitClass?: string | null; showClass?: boolean; full?: boolean }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="ic-faint ic-small">not reported</span>;
  const cls = classifyDid(value, explicitClass);
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* ignore */ }
  };
  return (
    <span className="ic-row" style={{ gap: 6 }}>
      <span className="ic-did" title={value}>
        <span style={{ wordBreak: full ? 'break-all' : 'normal' }}>{full ? value : shortId(value, 16, 8)}</span>
        <button type="button" onClick={copy} aria-label={`Copy DID ${value}`} title="Copy DID">
          {copied ? <Check size={12} /> : <Copy size={12} />}
        </button>
      </span>
      {showClass ? (
        <Pill tone={cls.tone} title={cls.detail}>
          <KeyRound size={11} />
          {cls.id === 'LegacyKeyId' ? 'LegacyKeyId (non-rotatable)' : cls.label}
        </Pill>
      ) : null}
    </span>
  );
}

export function LivenessBadge({ value }: { value?: string | null }) {
  const m = normalizeLiveness(value);
  return <Pill tone={m.tone} title={`xb:livenessState = ${m.id}`}><Dot tone={m.tone} />{m.label}</Pill>;
}

export function RegistrationBadge({ value, oracleRegistered }: { value?: string | null; oracleRegistered?: boolean | null }) {
  const m = normalizeRegistrationState(value, oracleRegistered);
  return <Pill tone={m.tone} title={`xb:registrationState = ${m.id}`}>{m.label}</Pill>;
}

export function DeploymentScopeBadge({ value }: { value?: string | null }) {
  const m = normalizeDeploymentScope(value);
  return <Pill tone={m.tone} title={`xb:deploymentScope = ${m.id}`}>{m.label}</Pill>;
}

export function ControlZoneBadge({ zone }: { zone?: string | null }) {
  const spec = controlZoneSpec(zone);
  return (
    <Pill tone={spec.tone} title={spec.ceiling !== '—' ? `Ceiling: ${spec.ceiling} (Escalate always permitted)` : 'No Oracle control zone'}>
      <Dot tone={spec.tone} />
      {spec.label}
      {spec.ceiling !== '—' ? <span className="ic-faint">≤ {spec.ceiling}</span> : null}
    </Pill>
  );
}

export function AnchorStateBadge({ state }: { state?: string | null }) {
  const m = normalizeAnchorState(state);
  return <Pill tone={m.tone}>{m.label}</Pill>;
}

export function agentCredentials(agent?: UnifiedAgent | null): Erc8004Like[] {
  if (!agent) return [];
  const list = agent.erc8004Identities || agent.erc8004_identities || [];
  if (list.length > 0) return list;
  return agent.erc8004 ? [agent.erc8004] : [];
}

export function Erc8004CredentialList({ agent, compact = false }: { agent: UnifiedAgent; compact?: boolean }) {
  const creds = agentCredentials(agent);
  if (!creds.length) return <span className="ic-faint ic-small">No ERC-8004 passport bound</span>;
  return (
    <div className={compact ? 'ic-row' : 'ic-stack'} style={{ gap: 6 }}>
      {creds.map((c) => {
        const key = `${String(c.registry || '').toLowerCase()}:${c.chain_id}:${c.token_id}`;
        const st = normalizeBindingState(c.binding_state || c.binding_status);
        if (compact) {
          return (
            <Pill key={key} tone={st.tone} title={`ERC-8004 Passport Credential (${c.registry || ''})`}>
              {formatPassportKey(c)}
            </Pill>
          );
        }
        return (
          <div key={key} className="ic-panel-inset ic-stack" style={{ gap: 6 }}>
            <div className="ic-row" style={{ justifyContent: 'space-between' }}>
              <span className="mono ic-small" style={{ fontWeight: 600 }}>{formatPassportKey(c)}</span>
              <Pill tone={st.tone}>{st.label}</Pill>
            </div>
            <div className="ic-kv-grid">
              <div className="ic-kv"><div className="ic-kv-k">Registry</div><div className="ic-kv-v mono ic-tiny">{c.registry || 'not reported'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Token Custody (xb:nftOwner)</div><div className="ic-kv-v mono ic-tiny">{c.nft_owner || 'not reported'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Agent Wallet</div><div className="ic-kv-v mono ic-tiny">{c.agent_wallet || 'not reported'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Verified At</div><div className="ic-kv-v mono ic-tiny">{c.verified_at || 'not verified'}</div></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function getAgentName(a: UnifiedAgent) {
  return a.displayName || a.name || a.instanceLabel || a.handle || shortId(a.did || a.id, 12, 6);
}

function getHostSummary(a: UnifiedAgent) {
  if (a.hosts && a.hosts.length > 0) return a.hosts.map(h => h.host_name || h.host).filter(Boolean).join(', ');
  if (a.devices && a.devices.length > 0) return a.devices.map(d => d.device_id).filter(Boolean).join(', ');
  return 'not reported';
}

export function AgentCard({ agent, onSelect }: { agent: UnifiedAgent; onSelect: (a: UnifiedAgent) => void }) {
  const did = agent.did || agent.id;
  const conflict = hasIdentityConflict(agent as { identity_conflict?: boolean; hosts?: Array<unknown> }) || Boolean(agent.identityConflict);
  const asserted = agent.assertedBy || agent.asserted_by || (agent.sources || []).join(', ') || 'not reported';
  const observed = agent.observedOn || agent.observed_on || [];

  return (
    <div
      role="button"
      tabIndex={0}
      className="ic-panel"
      style={{ marginBottom: 0, cursor: 'pointer', borderColor: conflict ? 'var(--err-border)' : undefined, display: 'flex', flexDirection: 'column', gap: 10 }}
      onClick={() => onSelect(agent)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(agent); } }}
    >
      <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ minWidth: 0, flex: '1 1 160px' }}>
          <div style={{ fontSize: 14.5, fontWeight: 650, overflowWrap: 'anywhere' }}>{getAgentName(agent)}</div>
          <div className="ic-small ic-muted mono" style={{ overflowWrap: 'anywhere' }}>
            {agent.handle ? `@${agent.handle}` : 'no handle'}
            {agent.instanceLabel && agent.instanceLabel !== getAgentName(agent) ? ` · ${agent.instanceLabel}` : ''}
          </div>
        </div>
        <LivenessBadge value={agent.livenessState || agent.liveness_state} />
      </div>

      {conflict ? (
        <div className="ic-banner ic-banner-err" style={{ marginBottom: 0, padding: '6px 9px', fontSize: 11.5 }}>
          <span className="ic-row" style={{ gap: 6 }}>
            <AlertTriangle size={13} />
            <strong>IDENTITY CONFLICT</strong> · one DID claims multiple hosts
          </span>
        </div>
      ) : null}

      <DidChip value={did} explicitClass={agent.didClass || agent.did_class} />

      <div className="ic-row" style={{ gap: 6 }}>
        <DeploymentScopeBadge value={agent.deploymentScope || agent.deployment_scope} />
        <RegistrationBadge
          value={agent.registrationStatus || agent.registration_status || agent.membershipState}
          oracleRegistered={agent.oracleRegistered ?? agent.oracle_registered}
        />
        {agent.harness ? <Pill tone="muted">{formatHarness(agent.harness)}</Pill> : null}
        {(agent.agentRole || agent.agent_role) ? <Pill tone="muted">{formatRole(agent.agentRole || agent.agent_role)}</Pill> : null}
      </div>

      <Erc8004CredentialList agent={agent} compact />

      <div className="ic-tiny ic-faint ic-row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 'auto' }}>
        <span className="ic-row" style={{ gap: 5 }}><Server size={11} />{getHostSummary(agent)}</span>
        <span className="mono">{asserted}</span>
      </div>
      <div className="ic-tiny ic-faint ic-row" style={{ justifyContent: 'space-between' }}>
        <span>seen on: {observed.length ? observed.join(', ') : 'not reported'}</span>
        <span>{formatTimeAgo(agent.lastSeen || agent.last_seen_at)}</span>
      </div>
    </div>
  );
}

export function AgentTable({ agents, onSelect }: { agents: UnifiedAgent[]; onSelect: (a: UnifiedAgent) => void }) {
  return (
    <div className="ic-table-wrap">
      <table className="ic-table">
        <thead>
          <tr>
            <th>Subject &amp; Handle</th>
            <th>Identity (xb:currentDid)</th>
            <th>ERC-8004 Credentials</th>
            <th>Placement &amp; Scope</th>
            <th>Liveness</th>
            <th>Registration</th>
            <th>Asserted By</th>
          </tr>
        </thead>
        <tbody>
          {agents.map((a) => {
            const did = a.did || a.id;
            const conflict = hasIdentityConflict(a as { identity_conflict?: boolean; hosts?: Array<unknown> }) || Boolean(a.identityConflict);
            return (
              <tr key={did} className="clickable" onClick={() => onSelect(a)}>
                <td>
                  <div style={{ fontWeight: 600 }}>{getAgentName(a)}</div>
                  <div className="ic-tiny ic-muted mono">{a.handle ? `@${a.handle}` : 'no handle'}</div>
                  {conflict ? <div className="ic-tiny" style={{ color: 'var(--err)' }}>IDENTITY CONFLICT · multiple hosts</div> : null}
                </td>
                <td><DidChip value={did} explicitClass={a.didClass || a.did_class} /></td>
                <td><Erc8004CredentialList agent={a} compact /></td>
                <td>
                  <div className="ic-stack" style={{ gap: 4 }}>
                    <DeploymentScopeBadge value={a.deploymentScope || a.deployment_scope} />
                    <span className="ic-tiny ic-muted">{getHostSummary(a)}</span>
                  </div>
                </td>
                <td><LivenessBadge value={a.livenessState || a.liveness_state} /></td>
                <td>
                  <RegistrationBadge
                    value={a.registrationStatus || a.registration_status || a.membershipState}
                    oracleRegistered={a.oracleRegistered ?? a.oracle_registered}
                  />
                </td>
                <td>
                  <div className="mono ic-tiny">{a.assertedBy || a.asserted_by || (a.sources || []).join(', ') || 'not reported'}</div>
                  <div className="ic-tiny ic-faint">{(a.observedOn || a.observed_on || []).join(', ') || 'not reported'}</div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AgentRoster({
  agents,
  viewMode,
  onSelect,
  unavailable,
  emptyTitle = 'No agents in this scope',
  emptyDescription = 'Enroll a Shield device or sign in to load your tenant fleet projection.',
}: {
  agents: UnifiedAgent[];
  viewMode: 'cards' | 'table';
  onSelect: (a: UnifiedAgent) => void;
  unavailable?: string | null;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [showSynth, setShowSynth] = useState(false);
  if (unavailable) {
    return (
      <div className="ic-banner ic-banner-err">
        <div>
          <strong>Fleet projection unavailable</strong>
          <div className="ic-small">{unavailable}</div>
        </div>
      </div>
    );
  }
  const { real, synthetic } = splitRealAndSynthetic(agents);
  return (
    <div>
      {real.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : viewMode === 'table' ? (
        <AgentTable agents={real} onSelect={onSelect} />
      ) : (
        <div className="ic-grid-3" style={{ marginBottom: 0 }}>
          {real.map((a) => <AgentCard key={a.did || a.id} agent={a} onSelect={onSelect} />)}
        </div>
      )}
      {synthetic.length > 0 ? (
        <div className="ic-panel" style={{ borderStyle: 'dashed', marginTop: 14 }}>
          <button
            type="button"
            className="ic-btn-quiet"
            style={{ width: '100%', justifyContent: 'space-between', padding: '2px 0' }}
            onClick={() => setShowSynth((v) => !v)}
          >
            <span className="ic-row">
              {showSynth ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              <strong>Demo personas — synthetic, not part of your fleet</strong>
              <Pill tone="warn">{synthetic.length} synthetic</Pill>
            </span>
            <span className="ic-tiny ic-faint">{showSynth ? 'Hide' : 'Show'}</span>
          </button>
          {showSynth ? (
            <div className="ic-grid-3" style={{ marginTop: 12, marginBottom: 0 }}>
              {synthetic.map((a) => <AgentCard key={a.did || a.id} agent={a} onSelect={onSelect} />)}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function ServiceHealthCard({
  title,
  url,
  state,
  latencyMs,
  detail,
  metrics,
  action,
}: {
  title: string;
  url?: string;
  state?: string | null;
  latencyMs?: number | null;
  detail?: string | null;
  metrics: Array<{ label: string; value: React.ReactNode }>;
  action?: React.ReactNode;
}) {
  return (
    <div className="ic-panel" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 650 }}>{title}</div>
          <div
            className="ic-tiny ic-faint mono"
            title={url || undefined}
            style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {url || '—'}
          </div>
        </div>
        <UpstreamPill label={title.split(' ')[0]} state={state} latencyMs={latencyMs} />
      </div>
      {detail && state !== 'online' ? (
        <div className="ic-panel-inset ic-tiny" style={{ color: 'var(--warn)' }}>{detail}</div>
      ) : null}
      <div className="ic-kv-grid" style={{ marginTop: 'auto' }}>
        {metrics.map((m) => (
          <div key={m.label} className="ic-kv">
            <div className="ic-kv-k">{m.label}</div>
            <div className="ic-kv-v mono">{m.value}</div>
          </div>
        ))}
      </div>
      {action ? <div className="ic-row" style={{ justifyContent: 'flex-end' }}>{action}</div> : null}
    </div>
  );
}

export function SubjectInspectorDrawer({
  agent,
  onClose,
}: {
  agent: UnifiedAgent | null;
  onClose: () => void;
}) {
  const [bundle, setBundle] = useState<OracleAgentBundle | null>(null);
  const [loading, setLoading] = useState(false);

  const did = agent?.did || agent?.id || '';

  useEffect(() => {
    if (!agent || !did) return;
    let cancelled = false;
    setBundle(null);
    setLoading(true);
    systemSnapshotApi
      .getOracleAgentBundle(did)
      .then((res) => { if (!cancelled) setBundle(res); })
      .catch((err) => {
        if (!cancelled) {
          setBundle({
            ontology_version: '0.7.0',
            generated_at: new Date().toISOString(),
            did,
            encoded_did: encodeURIComponent(did),
            state: 'offline',
            ok: false,
            detail: err?.message || 'Oracle bundle unavailable',
          });
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [agent, did]);

  useEffect(() => {
    if (!agent) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agent, onClose]);

  if (!agent) return null;
  const conflict = hasIdentityConflict(agent as { identity_conflict?: boolean; hosts?: Array<unknown> }) || Boolean(agent.identityConflict);
  const ais = bundle?.ais;
  const zone = ais?.closed_loop_reward?.control_zone;
  const cov = bundle?.anchoring_coverage;

  return (
    <div className="ic-overlay" onClick={onClose} role="presentation">
      <aside className="ic-drawer" role="dialog" aria-modal="true" aria-label={`Subject Inspector: ${getAgentName(agent)}`} onClick={(e) => e.stopPropagation()}>
        <div className="ic-drawer-head">
          <div style={{ minWidth: 0 }}>
            <div className="ic-row" style={{ gap: 8 }}>
              <Shield size={16} style={{ color: 'var(--accent)' }} />
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 650 }}>{getAgentName(agent)}</h2>
              {agent.synthetic ? <Pill tone="warn">synthetic</Pill> : null}
            </div>
            <div className="ic-small ic-muted mono" style={{ marginTop: 4 }}>
              {agent.handle ? `@${agent.handle} (display identity — not authorization)` : 'no XNS handle'}
            </div>
          </div>
          <button type="button" className="ic-btn-quiet" onClick={onClose} aria-label="Close inspector"><X size={16} /></button>
        </div>

        <div className="ic-drawer-body">
          {conflict ? (
            <div className="ic-banner ic-banner-err" style={{ marginBottom: 0 }}>
              <span className="ic-row"><ShieldAlert size={15} /><strong>IDENTITY CONFLICT:</strong> One DID claims multiple hosts.</span>
            </div>
          ) : null}

          <section className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-panel-head"><h3>1. Subject &amp; Active Identity</h3><Pill tone="accent">v0.7.0</Pill></div>
            <div className="ic-stack">
              <div>
                <div className="ic-kv-k" style={{ marginBottom: 4 }}>Canonical DID (xb:currentDid)</div>
                <DidChip value={did} explicitClass={agent.didClass || agent.did_class} full />
              </div>
              <div className="ic-kv-grid">
                <div className="ic-kv"><div className="ic-kv-k">Controller</div><div className="ic-kv-v mono ic-tiny">{agent.controller || 'not reported'}</div></div>
                <div className="ic-kv"><div className="ic-kv-k">Wallet</div><div className="ic-kv-v mono ic-tiny">{agent.walletAddress || agent.wallet_address || 'not reported'}</div></div>
                <div className="ic-kv"><div className="ic-kv-k">Harness</div><div className="ic-kv-v">{formatHarness(agent.harness)}</div></div>
                <div className="ic-kv"><div className="ic-kv-k">Role</div><div className="ic-kv-v">{formatRole(agent.agentRole || agent.agent_role)}</div></div>
              </div>
            </div>
          </section>

          <section className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-panel-head">
              <h3>2. ERC-8004 Passport Credentials</h3>
              <span className="ic-tiny ic-faint">Bound credentials — never identity</span>
            </div>
            <Erc8004CredentialList agent={agent} />
          </section>

          <section className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-panel-head"><h3>3. Membership &amp; Placement (xb:runsOn)</h3></div>
            <div className="ic-row" style={{ marginBottom: 10 }}>
              <DeploymentScopeBadge value={agent.deploymentScope || agent.deployment_scope} />
              <LivenessBadge value={agent.livenessState || agent.liveness_state} />
              <RegistrationBadge value={agent.registrationStatus || agent.registration_status || agent.membershipState} oracleRegistered={agent.oracleRegistered ?? agent.oracle_registered} />
            </div>
            <div className="ic-kv-grid">
              <div className="ic-kv"><div className="ic-kv-k">Host(s)</div><div className="ic-kv-v">{getHostSummary(agent)}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Asserted By</div><div className="ic-kv-v mono ic-tiny">{agent.assertedBy || agent.asserted_by || (agent.sources || []).join(', ') || 'not reported'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Observed On</div><div className="ic-kv-v mono ic-tiny">{(agent.observedOn || agent.observed_on || []).join(', ') || 'not reported'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Memory Scope</div><div className="ic-kv-v mono ic-tiny">{agent.memoryScope || agent.memory_scope || 'not reported'}</div></div>
            </div>
          </section>

          <section className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-panel-head">
              <h3>4. Live Render Integrity Oracle</h3>
              <div className="ic-row">
                <UpstreamPill label="Oracle" state={loading ? 'unknown' : (bundle?.state || 'unknown')} />
                <button
                  type="button"
                  className="ic-btn ic-btn-sm"
                  disabled={loading}
                  onClick={() => {
                    setLoading(true);
                    systemSnapshotApi.getOracleAgentBundle(did, true).then(setBundle).finally(() => setLoading(false));
                  }}
                >
                  <RefreshCw size={12} /> Refresh
                </button>
              </div>
            </div>
            {loading ? (
              <div className="ic-small ic-muted">Fetching Oracle bundle…</div>
            ) : !bundle?.ok && !ais ? (
              <div className="ic-panel-inset ic-small ic-muted">{bundle?.detail || 'Oracle record unavailable.'}</div>
            ) : (
              <div className="ic-stack">
                <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <div className="ic-kv-k">AIS Score (evidence, not permission)</div>
                    <div className="mono" style={{ fontSize: 22, fontWeight: 650 }}>
                      {ais?.ais != null ? Math.round(Number(ais.ais)) : '—'}
                      <span className="ic-faint ic-small"> / 1000</span>
                    </div>
                  </div>
                  <ControlZoneBadge zone={zone} />
                </div>
                {ais?.components ? (
                  <div className="ic-kv-grid">
                    {['entropy', 'grounding', 'sacrifice', 'compliance'].map((axis) => (
                      <div key={axis} className="ic-kv">
                        <div className="ic-kv-k">{axis}</div>
                        <div className="ic-kv-v mono">{ais.components?.[axis] != null ? Number(ais.components[axis]).toFixed(3) : '—'}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
                {cov ? (
                  <div className="ic-kv-grid">
                    <div className="ic-kv">
                      <div className="ic-kv-k">Anchoring Coverage</div>
                      <div className="ic-kv-v mono">{cov.coverage_ratio != null ? `${(Number(cov.coverage_ratio) * 100).toFixed(1)}%` : 'not observed'}</div>
                    </div>
                    <div className="ic-kv">
                      <div className="ic-kv-k">Anchored / Observed</div>
                      <div className="ic-kv-v mono">{cov.executions_anchored ?? 0} / {cov.executions_observed ?? 0}</div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          <a className="ic-btn" href={`https://sepolia.basescan.org/address/0x72e21e44AdD6d6e7CAa02eaedF078630afC40819`} target="_blank" rel="noreferrer">
            Base Sepolia XibalbaAgentRegistry <ExternalLink size={13} />
          </a>
        </div>
      </aside>
    </div>
  );
}
