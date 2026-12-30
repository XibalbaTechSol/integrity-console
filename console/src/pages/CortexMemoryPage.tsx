import { useOutletContext } from 'react-router-dom';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { CORTEX_UI_URL } from '../config';
import { EmptyState, KpiCard, Pill, UpstreamPill } from '../components/v07/OntologyPrimitives';
import { MEMORY_AXES } from '../ontology/v07';
import type { SystemSnapshot } from '../services/systemSnapshot';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
}

export function CortexMemoryPage() {
  const { snapshot, refreshSnapshot } = useOutletContext<OutletCtx>();
  const cortex = snapshot?.cortex;
  const st = cortex?.status;
  const audit = cortex?.audit;
  const strata = cortex?.strata?.counts || {};
  const card = cortex?.agent_card as { name?: string; integrity?: { did?: string } } | null | undefined;
  const strataTotal = MEMORY_AXES.strata.reduce((acc, k) => acc + Number(strata[k] || 0), 0);
  const outbox = (snapshot?.shield?.cortex_outbox as { outbox?: Record<string, number> } | null | undefined)?.outbox;

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Cortex Snapshot</h2>
          <p>
            Read-only snapshot of Super-Cortex deployed on Render (<span className="mono">{cortex?.upstream_url || 'https://cortex-managed-pilot.onrender.com'}</span>) using the v0.7 memory &amp; bitemporal taxonomy.
          </p>
        </div>
        <div className="ic-row">
          <UpstreamPill label="Cortex" state={cortex?.state || 'unknown'} latencyMs={cortex?.latency_ms} />
          <a className="ic-btn ic-btn-primary ic-btn-sm" href={CORTEX_UI_URL || 'https://cortex-managed-pilot.onrender.com'} target="_blank" rel="noreferrer">
            Open Cortex Studio <ExternalLink size={12} />
          </a>
          <button type="button" className="ic-btn ic-btn-sm" onClick={() => refreshSnapshot(true)}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {cortex?.auth_state === 'public_only' ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>Public-only snapshot.</strong> Set <span className="mono">CORTEX_API_KEY</span> (<span className="mono">sc_live_…</span>) on UserAPI to load memory counts, SHA-256 audit chain, bitemporal strata, and agent roster.</span>
        </div>
      ) : null}

      {cortex && !cortex.ok ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>Cortex upstream unavailable:</strong> {cortex.detail || 'Did not respond with HTTP 200 JSON.'}</span>
        </div>
      ) : null}

      {cortex?.state === 'degraded' ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>Cortex degraded:</strong> {cortex.detail || 'Health responded OK, but /api/status timed out or returned non-200.'}</span>
        </div>
      ) : null}

      {outbox ? (
        <section className="ic-panel">
          <div className="ic-panel-head">
            <h3>Live Shield → Cortex Ingestion Outbox</h3>
            <Pill tone={(outbox.dead_letter ?? 0) > 0 ? 'warn' : 'ok'}>Real-time from Shield :8435</Pill>
          </div>
          <div className="ic-grid-4">
            <KpiCard label="Delivered Total" value={(outbox.delivered_total ?? 0).toLocaleString()} tone="ok" />
            <KpiCard label="Pending / In-Flight" value={`${outbox.pending ?? 0} / ${outbox.sent ?? 0}`} />
            <KpiCard label="Capacity Dropped" value={(outbox.capacity_dropped_total ?? 0).toLocaleString()} tone={(outbox.capacity_dropped_total ?? 0) > 0 ? 'warn' : undefined} />
            <KpiCard label="Dead-Letter Queue" value={(outbox.dead_letter ?? 0).toLocaleString()} tone={(outbox.dead_letter ?? 0) > 0 ? 'err' : 'ok'} />
          </div>
        </section>
      ) : null}

      <div className="ic-grid-4">
        <KpiCard label="Memory Records" value={st?.memories ?? '—'} sub={st ? `${st.scope_count ?? 0} scopes` : 'requires API key'} tone="accent" />
        <KpiCard label="Entities / Relations" value={st ? `${st.entities ?? 0} / ${st.relations ?? 0}` : '—'} />
        <KpiCard label="Sessions" value={st?.sessions ?? '—'} sub={st ? `${st.agent_count ?? 0} agents` : ''} />
        <KpiCard
          label="Audit Hash Chain"
          value={audit ? (audit.chain_valid ? 'Valid' : 'Broken') : '—'}
          sub={audit ? `${audit.event_count ?? 0} events` : 'requires API key'}
          tone={audit?.chain_valid ? 'ok' : audit ? 'err' : undefined}
        />
      </div>

      <section className="ic-panel">
        <div className="ic-panel-head">
          <h3>v0.7 Bitemporal Memory Strata</h3>
          <Pill tone="muted">Legal holds: {cortex?.strata?.active_legal_holds_count ?? '—'}</Pill>
        </div>
        {cortex?.state === 'degraded' ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>Cortex degraded:</strong> {cortex.detail || 'Health responded OK, but /api/status timed out or returned non-200.'}</span>
        </div>
      ) : null}

      {outbox ? (
        <section className="ic-panel">
          <div className="ic-panel-head">
            <h3>Live Shield → Cortex Ingestion Outbox</h3>
            <Pill tone={(outbox.dead_letter ?? 0) > 0 ? 'warn' : 'ok'}>Real-time from Shield :8435</Pill>
          </div>
          <div className="ic-grid-4">
            <KpiCard label="Delivered Total" value={(outbox.delivered_total ?? 0).toLocaleString()} tone="ok" />
            <KpiCard label="Pending / In-Flight" value={`${outbox.pending ?? 0} / ${outbox.sent ?? 0}`} />
            <KpiCard label="Capacity Dropped" value={(outbox.capacity_dropped_total ?? 0).toLocaleString()} tone={(outbox.capacity_dropped_total ?? 0) > 0 ? 'warn' : undefined} />
            <KpiCard label="Dead-Letter Queue" value={(outbox.dead_letter ?? 0).toLocaleString()} tone={(outbox.dead_letter ?? 0) > 0 ? 'err' : 'ok'} />
          </div>
        </section>
      ) : null}

      <div className="ic-grid-4">
          {MEMORY_AXES.strata.map(s => {
            const count = Number(strata[s] || 0);
            const pct = strataTotal > 0 ? Math.round((count / strataTotal) * 100) : 0;
            return (
              <div key={s} className="ic-panel-inset">
                <div className="ic-kv-k">{s}</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 650, margin: '4px 0' }}>{strataTotal > 0 || cortex?.strata ? count : '—'}</div>
                <div className="ic-bar"><div className="ic-bar-fill" style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
        <div className="ic-tiny ic-faint" style={{ marginTop: 10 }}>
          Epistemic classes: <span className="mono">{MEMORY_AXES.epistemic.join(' · ')}</span>
        </div>
      </section>

      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head"><h3>Receipt Signer (Agent Card)</h3></div>
          {card ? (
            <div className="ic-kv-grid">
              <div className="ic-kv"><div className="ic-kv-k">Name</div><div className="ic-kv-v">{card.name || 'Super-Cortex'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Signer DID</div><div className="ic-kv-v mono ic-tiny">{card.integrity?.did || 'not published'}</div></div>
            </div>
          ) : (
            <EmptyState title="Agent card unavailable" description="Could not read /.well-known/agent-card.json from Cortex." />
          )}
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head"><h3>Recent Sessions</h3></div>
          {Array.isArray(cortex?.sessions?.sessions) && cortex.sessions.sessions.length > 0 ? (
            <div className="ic-table-wrap">
              <table className="ic-table">
                <thead><tr><th>Session</th><th>Agent</th><th>Turns</th></tr></thead>
                <tbody>
                  {cortex.sessions.sessions.slice(0, 8).map((s, i) => (
                    <tr key={String(s.session_id || i)}>
                      <td className="mono ic-tiny">{String(s.session_id || '').slice(0, 14)}</td>
                      <td className="mono ic-tiny">{String(s.agent_id || '—')}</td>
                      <td className="mono ic-small">{String(s.turn_count ?? '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ic-small ic-muted">No session snapshot loaded. Open Cortex Studio for full 2D/3D graph memory and OTel traces.</div>
          )}
        </section>
      </div>
    </div>
  );
}
