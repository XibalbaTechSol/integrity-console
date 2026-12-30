import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ExternalLink, RefreshCw } from 'lucide-react';
import deployments from '../deployments.baseSepolia.json';
import { useFleet } from '../context/FleetContext';
import {
  AnchorStateBadge,
  DidChip,
  EmptyState,
  KpiCard,
  Pill,
  UpstreamPill,
} from '../components/v07/OntologyPrimitives';
import { systemSnapshotApi, verifyContractBytecode, type OracleAgentBundle, type SystemSnapshot } from '../services/systemSnapshot';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
}

export function ProvenanceEvidencePage() {
  const fleet = useFleet();
  const { snapshot, refreshSnapshot } = useOutletContext<OutletCtx>();
  const [selectedDid, setSelectedDid] = useState('');
  const [bundle, setBundle] = useState<OracleAgentBundle | null>(null);
  const [loading, setLoading] = useState(false);

  const loadDid = async (did: string) => {
    setSelectedDid(did);
    if (!did) { setBundle(null); return; }
    setLoading(true);
    try {
      const res = await systemSnapshotApi.getOracleAgentBundle(did);
      setBundle(res);
    } catch {
      setBundle(null);
    } finally {
      setLoading(false);
    }
  };

  const cov = bundle?.anchoring_coverage;
  const prov = Array.isArray(bundle?.provenance) ? bundle.provenance : [];
  const auditLog = snapshot?.oracle?.audit_log || [];
  const singletons = Object.entries((deployments as { singletons?: Record<string, string> }).singletons || {});
  const [registryCode, setRegistryCode] = useState<{ deployed: boolean; bytes: number; latencyMs: number; error: string | null } | null>(null);

  useEffect(() => {
    const addr = (deployments as { singletons?: Record<string, string> }).singletons?.XibalbaAgentRegistry;
    if (!addr) return;
    verifyContractBytecode(addr).then(setRegistryCode).catch(() => setRegistryCode(null));
  }, []);

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Provenance, Telemetry &amp; Chain</h2>
          <p>
            v0.7 strictly separates <strong>signed evidence</strong> (<span className="mono">xb:ExecutionSpan</span> / <span className="mono">xb:Receipt</span>) from <strong>untrusted observability</strong> (<span className="mono">xb:OtelSpan</span>). No fabricated anchors are ever displayed.
          </p>
        </div>
        <div className="ic-row">
          <UpstreamPill label="Oracle" state={snapshot?.oracle?.state || 'unknown'} latencyMs={snapshot?.oracle?.latency_ms} />
          <button type="button" className="ic-btn ic-btn-sm" onClick={() => refreshSnapshot(true)}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      <section className="ic-panel">
        <div className="ic-panel-head">
          <div>
            <h3>Subject Anchoring Coverage &amp; Receipts</h3>
            <p>Select a subject to load live <span className="mono">/anchoring-coverage</span> and <span className="mono">/provenance</span>.</p>
          </div>
          <select className="ic-select" value={selectedDid} onChange={e => loadDid(e.target.value)}>
            <option value="">Select subject…</option>
            {fleet.real.map(a => (
              <option key={a.id} value={a.id}>{a.handle ? `@${a.handle}` : a.id.slice(0, 28)}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="ic-small ic-muted">Loading provenance from Render Oracle…</div>
        ) : cov ? (
          <div className="ic-grid-4">
            <KpiCard label="Coverage Ratio" value={cov.coverage_ratio != null ? `${(cov.coverage_ratio * 100).toFixed(1)}%` : '—'} />
            <KpiCard label="Executions Observed" value={cov.executions_observed ?? 0} />
            <KpiCard label="Anchored" value={cov.executions_anchored ?? 0} tone="ok" />
            <KpiCard label="Unanchored / Conflicted" value={`${cov.executions_unanchored ?? 0} / ${cov.executions_conflicted ?? 0}`} tone={(cov.executions_conflicted ?? 0) > 0 ? 'err' : undefined} />
          </div>
        ) : (
          <EmptyState title="No subject selected" description="Pick an agent from your account fleet to inspect its live anchoring coverage and receipts." />
        )}

        {prov.length > 0 ? (
          <div className="ic-table-wrap" style={{ marginTop: 12 }}>
            <table className="ic-table">
              <thead><tr><th>Intent</th><th>Decision</th><th>Anchor State</th><th>Tx Hash</th></tr></thead>
              <tbody>
                {prov.map((r, i) => (
                  <tr key={String(r.id || i)}>
                    <td className="mono ic-tiny">{String(r.intent_type || '—')}</td>
                    <td><Pill tone="muted">{String(r.decision || 'recorded')}</Pill></td>
                    <td><AnchorStateBadge state={r.tx_hash ? 'AnchorStateAnchored' : 'AnchorStatePending'} /></td>
                    <td className="mono ic-tiny">{r.tx_hash ? String(r.tx_hash) : 'pending'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head"><h3>Live Oracle Audit Stream</h3><Pill tone="muted">{auditLog.length}</Pill></div>
          {auditLog.length === 0 ? (
            <EmptyState
              title="No audit events returned"
              description={snapshot?.oracle?.ok ? 'Oracle returned zero recent audit entries.' : (snapshot?.oracle?.detail || 'Oracle unavailable.')}
            />
          ) : (
            <div className="ic-table-wrap">
              <table className="ic-table">
                <thead><tr><th>Agent</th><th>Event</th></tr></thead>
                <tbody>
                  {auditLog.map((e, i) => (
                    <tr key={String(e.id || i)}>
                      <td><DidChip value={String(e.agent_id || '')} showClass={false} /></td>
                      <td className="mono ic-tiny">{String(e.intent_type || e.event_type || 'event')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Base Sepolia Deployed Singletons</h3>
            <div className="ic-row">
              {snapshot?.oracle?.directory?.block_number != null ? (
                <Pill tone="ok">Block #{snapshot.oracle.directory.block_number.toLocaleString()}</Pill>
              ) : null}
              {registryCode ? (
                <Pill tone={registryCode.deployed ? 'ok' : 'err'}>
                  {registryCode.deployed ? `Registry ${registryCode.bytes.toLocaleString()}B (${registryCode.latencyMs}ms)` : 'Bytecode check failed'}
                </Pill>
              ) : null}
              <Pill tone="accent">chainId 84532</Pill>
            </div>
          </div>
          <div className="ic-table-wrap" style={{ maxHeight: 340, overflowY: 'auto' }}>
            <table className="ic-table">
              <thead><tr><th>Contract</th><th>Address</th></tr></thead>
              <tbody>
                {singletons.map(([name, addr]) => (
                  <tr key={name}>
                    <td className="ic-small" style={{ fontWeight: 600 }}>{name}</td>
                    <td className="mono ic-tiny">
                      <a href={`https://sepolia.basescan.org/address/${addr}`} target="_blank" rel="noreferrer" className="ic-row" style={{ gap: 4 }}>
                        {addr} <ExternalLink size={11} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
