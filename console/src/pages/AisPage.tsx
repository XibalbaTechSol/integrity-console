import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import {
  ControlZoneBadge,
  DidChip,
  EmptyState,
  KpiCard,
  Pill,
  UpstreamPill,
  type UnifiedAgent,
} from '../components/v07/OntologyPrimitives';
import { systemSnapshotApi, type OracleAgentBundle, type SystemSnapshot } from '../services/systemSnapshot';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
  inspectAgent: (a: UnifiedAgent) => void;
}

export function AisPage() {
  const fleet = useFleet();
  const { snapshot, refreshSnapshot, inspectAgent } = useOutletContext<OutletCtx>();
  const [selectedDid, setSelectedDid] = useState('');
  const [bundle, setBundle] = useState<OracleAgentBundle | null>(null);
  const [loading, setLoading] = useState(false);

  // Collapsed zero-tolerance simulator state
  const [sim, setSim] = useState({ entropy: 0.9, grounding: 0.92, sacrifice: 0.85, compliance: 1.0 });

  const simScore = useMemo(() => {
    const vals = [sim.entropy, sim.grounding, sim.sacrifice, sim.compliance];
    if (vals.some(v => v <= 0)) return 0;
    const prod = vals.reduce((a, b) => a * b, 1);
    return Math.round(1000 * Math.pow(prod, 0.25));
  }, [sim]);

  const simZone = simScore >= 750 ? 'GreenZone' : simScore >= 400 ? 'YellowZone' : 'RedZone';

  const loadAgent = useCallback(async (did: string) => {
    setSelectedDid(did);
    if (!did) { setBundle(null); return; }
    setLoading(true);
    try {
      const res = await systemSnapshotApi.getOracleAgentBundle(did);
      setBundle(res);
    } catch (err) {
      setBundle({
        ontology_version: '0.7.0',
        generated_at: new Date().toISOString(),
        did,
        encoded_did: encodeURIComponent(did),
        state: 'offline',
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedDid && fleet.real.length > 0 && snapshot?.oracle?.ok) {
      void loadAgent(fleet.real[0].id);
    }
  }, [selectedDid, fleet.real, snapshot?.oracle?.ok, loadAgent]);

  const leaderboard = snapshot?.oracle?.leaderboard || [];
  const ais = bundle?.ais;
  const zone = ais?.closed_loop_reward?.control_zone;

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>AIS &amp; Control Zones</h2>
          <p>
            Authoritative Autonomous Integrity Score computed by Integrity Oracle. <strong>AIS is evidence, not permission.</strong> Zero in any axis collapses AIS to 0.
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
            <h3>Inspect Live Subject AIS</h3>
            <p>Select an account agent or enter any registered DID.</p>
          </div>
          <select className="ic-select" value={selectedDid} onChange={e => loadAgent(e.target.value)}>
            <option value="">Select subject…</option>
            {fleet.real.map(a => (
              <option key={a.id} value={a.id}>{a.handle ? `@${a.handle}` : a.id.slice(0, 28)}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="ic-small ic-muted">Loading live AIS reading from Render Oracle…</div>
        ) : !bundle ? (
          <EmptyState title="Select a subject above" description="Live AIS, 4-axis breakdown, and xb:ControlZone ceiling load directly from Integrity Oracle." />
        ) : !bundle.ok && !ais ? (
          <div className="ic-banner ic-banner-warn">{bundle.detail || 'No AIS reading returned for this DID.'}</div>
        ) : (
          <div className="ic-stack">
            <div className="ic-row" style={{ justifyContent: 'space-between' }}>
              <div>
                <div className="ic-kpi-label">Live AIS Score</div>
                <div className="mono" style={{ fontSize: 32, fontWeight: 700 }}>
                  {ais?.ais != null ? Math.round(Number(ais.ais)) : '—'}
                  <span className="ic-faint" style={{ fontSize: 16 }}> / 1000</span>
                </div>
              </div>
              <ControlZoneBadge zone={zone} />
            </div>
            <div className="ic-grid-4">
              {['entropy', 'grounding', 'sacrifice', 'compliance'].map(axis => {
                const v = ais?.components?.[axis];
                return (
                  <KpiCard
                    key={axis}
                    label={axis}
                    value={v != null ? Number(v).toFixed(3) : '—'}
                    sub={v === 0 ? 'ZERO COLLAPSE ACTIVE' : 'weight axis [0, 1]'}
                    tone={v === 0 ? 'err' : undefined}
                  />
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="ic-panel">
        <div className="ic-panel-head"><h3>Oracle Leaderboard</h3><Pill tone="muted">{leaderboard.length} entries</Pill></div>
        {leaderboard.length === 0 ? (
          <EmptyState
            title="No leaderboard entries"
            description={snapshot?.oracle?.ok ? 'Oracle returned an empty leaderboard.' : (snapshot?.oracle?.detail || 'Oracle unavailable.')}
          />
        ) : (
          <div className="ic-table-wrap">
            <table className="ic-table">
              <thead><tr><th>Rank</th><th>Subject DID</th><th>Sovereign Agent</th><th>Effective Score</th></tr></thead>
              <tbody>
                {leaderboard.map((row, idx) => (
                  <tr
                    key={row.agent_id}
                    className="clickable"
                    onClick={() => inspectAgent({
                      id: row.agent_id,
                      did: row.agent_id,
                      displayName: row.agent_id,
                      assertedBy: 'oracle-directory',
                      observedOn: ['oracle'],
                      oracleRegistered: true,
                      livenessState: 'LivenessUnknown',
                    })}
                  >
                    <td className="mono ic-small">#{idx + 1}</td>
                    <td><DidChip value={row.agent_id} /></td>
                    <td className="mono ic-tiny ic-muted">{row.sovereign_agent || '—'}</td>
                    <td className="mono ic-small" style={{ fontWeight: 650 }}>{row.effective_score ?? '0'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Collapsed-by-default simulator */}
      <details className="ic-panel">
        <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 13.5 }}>
          Interactive AIS Zero-Tolerance Simulator (local formula only — never persisted)
        </summary>
        <div style={{ marginTop: 14 }} className="ic-stack">
          <div className="ic-grid-4">
            {(['entropy', 'grounding', 'sacrifice', 'compliance'] as const).map(k => (
              <label key={k} className="ic-kv">
                <div className="ic-kv-k">{k}: {sim[k].toFixed(2)}</div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={sim[k]}
                  onChange={e => setSim(s => ({ ...s, [k]: Number(e.target.value) }))}
                  style={{ width: '100%', marginTop: 6 }}
                />
              </label>
            ))}
          </div>
          <div className="ic-row" style={{ justifyContent: 'space-between' }}>
            <div className="mono" style={{ fontSize: 20, fontWeight: 700 }}>Simulated AIS: {simScore} / 1000</div>
            <ControlZoneBadge zone={simZone} />
          </div>
        </div>
      </details>
    </div>
  );
}
