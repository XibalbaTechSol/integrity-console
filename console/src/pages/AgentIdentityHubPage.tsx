import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { LayoutGrid, List, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import {
  AgentRoster,
  DidChip,
  EmptyState,
  KpiCard,
  Pill,
  UpstreamPill,
  type UnifiedAgent,
} from '../components/v07/OntologyPrimitives';
import { systemSnapshotApi, type SystemSnapshot } from '../services/systemSnapshot';
import { userapi } from '../services/userapi';
import {
  classifyDid,
  formatPassportKey,
  formatTimeAgo,
  hasIdentityConflict,
  normalizeBindingState,
  normalizeDeploymentScope,
  normalizeLiveness,
} from '../ontology/v07';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
  inspectAgent: (a: UnifiedAgent) => void;
}

export function AgentIdentityHubPage() {
  const fleet = useFleet();
  const { snapshot, refreshSnapshot, inspectAgent } = useOutletContext<OutletCtx>();

  const [tab, setTab] = useState<'fleet' | 'oracle' | 'passports' | 'xns'>('fleet');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState('all');
  const [didFilter, setDidFilter] = useState('all');
  const [livenessFilter, setLivenessFilter] = useState('all');

  // SHACL v0.7 validation form
  const [valDid, setValDid] = useState('');
  const [valName, setValName] = useState('');
  const [valTenant, setValTenant] = useState(fleet.tenantId || '');
  const [valResult, setValResult] = useState<string>('');
  const [ercPayload, setErcPayload] = useState('{"subject_did":"did:integrity:agent:...","registry":"0x...","chain_id":84532,"token_id":1,"binding_state":"BindingPending"}');
  const [ercResult, setErcResult] = useState<string>('');

  // XNS lookup
  const [xnsHandle, setXnsHandle] = useState('');
  const [xnsOut, setXnsOut] = useState<string>('');

  const realAgents = fleet.real;
  const oracleAgents = snapshot?.oracle?.directory?.agents || [];

  const counts = useMemo(() => {
    const subjectIds = realAgents.filter(a => classifyDid(a.id, a.didClass).id === 'SubjectId').length;
    const legacyIds = realAgents.filter(a => classifyDid(a.id, a.didClass).id === 'LegacyKeyId').length;
    const passports = realAgents.flatMap(a => (a.erc8004Identities || []).map(c => ({ agent: a, cred: c })));
    const verified = passports.filter(p => normalizeBindingState(p.cred.binding_state || p.cred.binding_status).id === 'BindingVerified').length;
    const pending = passports.filter(p => normalizeBindingState(p.cred.binding_state || p.cred.binding_status).id === 'BindingPending').length;
    const revoked = passports.filter(p => normalizeBindingState(p.cred.binding_state || p.cred.binding_status).id === 'BindingRevoked').length;
    const conflicts = realAgents.filter(a => hasIdentityConflict(a as { identity_conflict?: boolean; hosts?: Array<unknown> })).length;
    return { subjectIds, legacyIds, passports, verified, pending, revoked, conflicts };
  }, [realAgents]);

  const filteredFleet = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (fleet.agents as unknown as UnifiedAgent[]).filter(a => {
      if (q) {
        const hay = `${a.displayName || ''} ${a.name || ''} ${a.handle || ''} ${a.did || ''} ${a.id || ''} ${a.assertedBy || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (scopeFilter !== 'all' && normalizeDeploymentScope(a.deploymentScope || a.deployment_scope).id !== scopeFilter) return false;
      if (didFilter !== 'all' && classifyDid(a.did || a.id, a.didClass || a.did_class).id !== didFilter) return false;
      if (livenessFilter !== 'all' && normalizeLiveness(a.livenessState || a.liveness_state).id !== livenessFilter) return false;
      return true;
    });
  }, [fleet.agents, search, scopeFilter, didFilter, livenessFilter]);

  const runRegCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setValResult('Validating against xibalba-ontology v0.7 SHACL…');
    try {
      const res = await userapi.validateAgentRegistration({ did: valDid, display_name: valName, tenant_id: valTenant });
      setValResult(JSON.stringify(res, null, 2));
    } catch (err) {
      setValResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runErcCheck = async () => {
    setErcResult('Validating ERC-8004 binding…');
    try {
      const parsed = JSON.parse(ercPayload);
      const res = await userapi.validateErc8004Binding(parsed);
      setErcResult(JSON.stringify(res, null, 2));
    } catch (err) {
      setErcResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const lookupXns = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = xnsHandle.trim().replace(/^@/, '');
    if (!clean) return;
    setXnsOut('Checking Oracle XNS directory…');
    try {
      const res = await systemSnapshotApi.getOracleSubject(clean);
      setXnsOut(JSON.stringify(res, null, 2));
    } catch (err) {
      setXnsOut(`Lookup failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Subjects &amp; Identity</h2>
          <p>
            Strict v0.7 separation between durable <span className="mono">xb:Subject</span> actors, active DID credentials, ERC-8004 passport bindings, host placement, and the global Oracle directory.
          </p>
        </div>
        <div className="ic-row">
          <select
            className="ic-select mono"
            aria-label="Select Shield tenant roster"
            value={fleet.selectedTenant || fleet.tenantId || 'tenant-a'}
            onChange={e => fleet.setSelectedTenant(e.target.value)}
          >
            {fleet.availableTenants.map(t => (
              <option key={t} value={t}>tenant: {t}</option>
            ))}
          </select>
          <Pill tone="accent">ONTOLOGY v0.7.0</Pill>
          <button type="button" className="ic-btn ic-btn-sm" onClick={() => { fleet.refresh(); refreshSnapshot(true); }}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {fleet.sources ? (() => {
        const snapMeta = fleet.sources.ontology_snapshot as { available?: boolean; membership_count?: number; path?: string } | undefined;
        const membershipCount = Number(snapMeta?.membership_count || 0);
        const activeTenant = fleet.tenantId || fleet.selectedTenant || 'tenant-a';
        const showSwitch = activeTenant === 'tenant-a' && membershipCount > realAgents.length;
        return (
          <div className="ic-panel" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div className="ic-tiny mono ic-muted" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
              <span><strong style={{ color: 'var(--text)' }}>API:</strong> GET /api/shield/agents?tenant_id={activeTenant}</span>
              <span><strong style={{ color: 'var(--text)' }}>Store:</strong> {String(fleet.sources.enrollment || '—')}</span>
              {snapMeta?.path ? (
                <span><strong style={{ color: 'var(--text)' }}>Ontology:</strong> {snapMeta.path.split('/').pop()} ({membershipCount} memberships)</span>
              ) : null}
              <span><strong style={{ color: 'var(--text)' }}>Oracle:</strong> {String(fleet.sources.oracle_lookup || '—')}</span>
            </div>
            {showSwitch ? (
              <button
                type="button"
                className="ic-btn ic-btn-primary ic-btn-sm"
                onClick={() => fleet.setSelectedTenant('jacob-v-universe-org')}
              >
                fleet.ttl has {membershipCount} memberships — Switch to jacob-v-universe-org →
              </button>
            ) : null}
          </div>
        );
      })() : null}

      <div className="ic-grid-4">
        <KpiCard label="Real Fleet Subjects" value={realAgents.length} sub="synthetic excluded" tone="accent" />
        <KpiCard label="SubjectId (durable)" value={counts.subjectIds} sub={`${counts.legacyIds} LegacyKeyId (non-rotatable)`} tone="ok" />
        <KpiCard label="ERC-8004 Passports" value={counts.passports.length} sub={`${counts.verified} verified · ${counts.pending} pending · ${counts.revoked} revoked`} />
        <KpiCard label="Host Conflicts" value={counts.conflicts} sub="one DID claiming >1 host" tone={counts.conflicts > 0 ? 'err' : 'ok'} />
      </div>

      <div className="ic-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'fleet'} className={`ic-tab ${tab === 'fleet' ? 'active' : ''}`} onClick={() => setTab('fleet')}>
          Your Account Fleet ({realAgents.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'oracle'} className={`ic-tab ${tab === 'oracle' ? 'active' : ''}`} onClick={() => setTab('oracle')}>
          Global Oracle Directory ({oracleAgents.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'passports'} className={`ic-tab ${tab === 'passports' ? 'active' : ''}`} onClick={() => setTab('passports')}>
          ERC-8004 &amp; SHACL v0.7
        </button>
        <button type="button" role="tab" aria-selected={tab === 'xns'} className={`ic-tab ${tab === 'xns' ? 'active' : ''}`} onClick={() => setTab('xns')}>
          XNS &amp; Subject Lookup
        </button>
      </div>

      {tab === 'fleet' ? (
        <section className="ic-panel">
          <div className="ic-row" style={{ marginBottom: 12 }}>
            <div className="ic-row" style={{ flex: '1 1 240px', background: 'var(--bg-inset)', border: '1px solid var(--border)', borderRadius: 4, padding: '0 8px' }}>
              <Search size={14} className="ic-faint" />
              <input
                type="search"
                className="ic-input"
                style={{ border: 'none', background: 'transparent', flex: 1, padding: '6px 4px' }}
                placeholder="Filter name, @handle, DID, asserted_by…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <select className="ic-select" value={scopeFilter} onChange={e => setScopeFilter(e.target.value)}>
              <option value="all">Scope: All</option>
              <option value="DedicatedLocal">DedicatedLocal</option>
              <option value="SharedCloud">SharedCloud</option>
              <option value="TenantSoftware">TenantSoftware</option>
            </select>
            <select className="ic-select" value={didFilter} onChange={e => setDidFilter(e.target.value)}>
              <option value="all">DID: All</option>
              <option value="SubjectId">SubjectId (durable)</option>
              <option value="LegacyKeyId">LegacyKeyId (non-rotatable)</option>
            </select>
            <select className="ic-select" value={livenessFilter} onChange={e => setLivenessFilter(e.target.value)}>
              <option value="all">Liveness: All</option>
              <option value="LivenessActive">active</option>
              <option value="LivenessEnforcing">enforcing</option>
              <option value="LivenessIdle">idle</option>
              <option value="LivenessQuarantined">quarantined</option>
              <option value="LivenessUnknown">unknown</option>
            </select>
            <button type="button" className={`ic-btn ic-btn-sm ${viewMode === 'cards' ? 'ic-btn-primary' : ''}`} onClick={() => setViewMode('cards')}>
              <LayoutGrid size={12} /> Cards
            </button>
            <button type="button" className={`ic-btn ic-btn-sm ${viewMode === 'table' ? 'ic-btn-primary' : ''}`} onClick={() => setViewMode('table')}>
              <List size={12} /> Table
            </button>
          </div>
          <AgentRoster agents={filteredFleet} viewMode={viewMode} onSelect={inspectAgent} unavailable={fleet.error} />
        </section>
      ) : null}

      {tab === 'oracle' ? (
        <section className="ic-panel">
          <div className="ic-banner ic-banner-warn">
            <span><strong>Global directory — not scoped to your account.</strong> Showing public registrations from Integrity Oracle <span className="mono">/v1/agents/snapshot</span>.</span>
            <UpstreamPill label="Oracle" state={snapshot?.oracle?.state || 'unknown'} latencyMs={snapshot?.oracle?.latency_ms} />
          </div>
          {oracleAgents.length === 0 ? (
            <EmptyState
              title="No Oracle directory snapshot available"
              description={snapshot?.oracle?.detail || 'Integrity Oracle did not return directory records.'}
            />
          ) : (
            <div className="ic-table-wrap">
              <table className="ic-table">
                <thead>
                  <tr><th>DID &amp; Class</th><th>Handle</th><th>Tier</th><th>ERC-8004 Binding</th><th>Created</th></tr>
                </thead>
                <tbody>
                  {oracleAgents.map(a => (
                    <tr
                      key={a.id}
                      className="clickable"
                      onClick={() => inspectAgent({
                        id: a.id,
                        did: a.id,
                        handle: a.handle,
                        displayName: a.name || a.handle || a.id,
                        oracleRegistered: true,
                        registrationStatus: 'RegistrationStateRegistered',
                        livenessState: 'LivenessUnknown',
                        deploymentScope: 'Unknown',
                        assertedBy: 'oracle-directory',
                        observedOn: ['oracle'],
                        sources: ['oracle-directory'],
                      })}
                    >
                      <td><DidChip value={a.id} /></td>
                      <td className="mono ic-small">{a.handle ? `@${a.handle}` : 'not reported'}</td>
                      <td className="mono ic-small">T{a.verification_tier ?? '—'}</td>
                      <td><Pill tone="muted">{a.erc8004_binding_status || 'none'}</Pill></td>
                      <td className="ic-tiny ic-muted">{formatTimeAgo(a.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {tab === 'passports' ? (
        <div className="ic-stack">
          <section className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-panel-head">
              <div>
                <h3>Bound ERC-8004 Passport Credentials</h3>
                <p>All binding states (`BindingVerified`, `BindingPending`, `BindingRevoked`) preserved as evidence.</p>
              </div>
            </div>
            {counts.passports.length === 0 ? (
              <EmptyState title="No passports bound in account fleet" description="ERC-8004 credentials appear here once linked to a durable xb:Subject." />
            ) : (
              <div className="ic-table-wrap">
                <table className="ic-table">
                  <thead><tr><th>Passport Key</th><th>State</th><th>Subject</th><th>Registry</th><th>Token Custody</th></tr></thead>
                  <tbody>
                    {counts.passports.map(({ agent, cred }, i) => {
                      const st = normalizeBindingState(cred.binding_state || cred.binding_status);
                      return (
                        <tr key={`${cred.registry}:${cred.chain_id}:${cred.token_id}:${i}`} className="clickable" onClick={() => inspectAgent(agent as unknown as UnifiedAgent)}>
                          <td className="mono ic-small" style={{ fontWeight: 600 }}>{formatPassportKey(cred)}</td>
                          <td><Pill tone={st.tone}>{st.label}</Pill></td>
                          <td><DidChip value={agent.id} showClass={false} /></td>
                          <td className="mono ic-tiny">{cred.registry || 'not reported'}</td>
                          <td className="mono ic-tiny">{cred.nft_owner || 'not reported'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="ic-grid-2">
            <section className="ic-panel" style={{ marginBottom: 0 }}>
              <div className="ic-panel-head"><h3><ShieldCheck size={14} style={{ verticalAlign: -2 }} /> SHACL Registration Preflight</h3></div>
              <form onSubmit={runRegCheck} className="ic-stack">
                <input className="ic-input mono" placeholder="did:integrity:agent:..." value={valDid} onChange={e => setValDid(e.target.value)} required />
                <input className="ic-input" placeholder="Display name" value={valName} onChange={e => setValName(e.target.value)} required />
                <input className="ic-input mono" placeholder="Tenant ID" value={valTenant} onChange={e => setValTenant(e.target.value)} required />
                <button type="submit" className="ic-btn ic-btn-primary">Validate agent-registration</button>
              </form>
              {valResult ? <pre className="ic-pre" style={{ marginTop: 10 }}>{valResult}</pre> : null}
            </section>
            <section className="ic-panel" style={{ marginBottom: 0 }}>
              <div className="ic-panel-head"><h3>SHACL ERC-8004 Binding Check</h3></div>
              <textarea className="ic-textarea mono" style={{ width: '100%', minHeight: 118, fontSize: 11.5 }} value={ercPayload} onChange={e => setErcPayload(e.target.value)} />
              <button type="button" className="ic-btn ic-btn-primary" style={{ marginTop: 8 }} onClick={runErcCheck}>Validate erc8004-binding</button>
              {ercResult ? <pre className="ic-pre" style={{ marginTop: 10 }}>{ercResult}</pre> : null}
            </section>
          </div>
        </div>
      ) : null}

      {tab === 'xns' ? (
        <section className="ic-panel">
          <div className="ic-panel-head"><h3>v2 Subject &amp; XNS Lookup</h3></div>
          <form onSubmit={lookupXns} className="ic-row">
            <input className="ic-input mono ic-grow" placeholder="did:integrity:agent:..." value={xnsHandle} onChange={e => setXnsHandle(e.target.value)} />
            <button type="submit" className="ic-btn ic-btn-primary">Resolve via Oracle</button>
          </form>
          {xnsOut ? <pre className="ic-pre" style={{ marginTop: 12 }}>{xnsOut}</pre> : null}
        </section>
      ) : null}
    </div>
  );
}
