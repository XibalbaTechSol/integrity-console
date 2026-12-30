import { useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { ExternalLink, LayoutGrid, List, RefreshCw } from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import deployments from '../deployments.baseSepolia.json';
import {
  AgentRoster,
  DidChip,
  EmptyState,
  KpiCard,
  Pill,
  ServiceHealthCard,
  type UnifiedAgent,
} from '../components/v07/OntologyPrimitives';
import type { SystemSnapshot, TelemetrySample } from '../services/systemSnapshot';
import {
  classifyDid,
  formatTimeAgo,
  hasIdentityConflict,
  normalizeBindingState,
} from '../ontology/v07';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  telemetryHistory?: TelemetrySample[];
  refreshSnapshot: (force?: boolean) => Promise<void>;
  inspectAgent: (a: UnifiedAgent) => void;
}

function LiveSparkline({
  values,
  color = 'var(--accent)',
  label,
}: {
  values: Array<number | null>;
  color?: string;
  label: string;
}) {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length < 2) {
    return (
      <div className="ic-panel-inset ic-tiny ic-faint" style={{ height: 54, display: 'grid', placeItems: 'center' }}>
        Collecting live samples ({nums.length}/2)…
      </div>
    );
  }
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  const w = 260;
  const h = 44;
  const pts = nums
    .map((v, i) => {
      const x = (i / (nums.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const delta = nums[nums.length - 1] - nums[0];
  return (
    <div style={{ background: 'var(--bg-inset)', border: '1px solid var(--border)', borderRadius: 4, padding: '6px 8px' }}>
      <div className="ic-row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <span className="ic-tiny ic-faint">{label}</span>
        <span className="mono ic-tiny" style={{ color: delta > 0 ? 'var(--ok)' : 'var(--text-dim)' }}>
          {delta >= 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()} Δ
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label={label} style={{ display: 'block' }}>
        <polyline fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={pts} />
      </svg>
    </div>
  );
}

export default function ProtocolDashboardPage() {
  const navigate = useNavigate();
  const fleet = useFleet();
  const { snapshot, telemetryHistory = [], refreshSnapshot, inspectAgent } = useOutletContext<OutletCtx>();
  const [rosterView, setRosterView] = useState<'cards' | 'table'>('cards');

  const realAgents = fleet.real;
  const stats = useMemo(() => {
    const subjectIds = realAgents.filter(a => classifyDid(a.id, a.didClass).id === 'SubjectId').length;
    const legacyIds = realAgents.filter(a => classifyDid(a.id, a.didClass).id === 'LegacyKeyId').length;
    const ercVerified = realAgents.filter(a =>
      (a.erc8004Identities || []).some(c => normalizeBindingState(c.binding_state || c.binding_status).id === 'BindingVerified'),
    ).length;
    const conflicts = realAgents.filter(a => hasIdentityConflict(a as { identity_conflict?: boolean; hosts?: Array<unknown> })).length;
    return { subjectIds, legacyIds, ercVerified, conflicts };
  }, [realAgents]);

  const oracle = snapshot?.oracle;
  const bcc = snapshot?.bcc;
  const shield = snapshot?.shield;
  const cortex = snapshot?.cortex;
  const auditLog = oracle?.audit_log || [];
  const singletonEntries = Object.entries((deployments as { singletons?: Record<string, string> }).singletons || {});

  const shSummary = shield?.summary as {
    device_count?: number;
    decisions_by_action?: Record<string, number>;
    event_class_counts?: Record<string, number>;
    exporter_status?: Array<{ device_id?: string; updated_at?: string; status?: Record<string, unknown> }>;
  } | null | undefined;
  const shTotalDecisions = Object.values(shSummary?.decisions_by_action || {}).reduce((acc, v) => acc + Number(v || 0), 0);
  const shProcessEvents = Number(shSummary?.event_class_counts?.process_activity || 0);
  const shExporter = shSummary?.exporter_status?.[0]?.status as {
    sensors?: { attached?: boolean; attach_mode?: string; last_event_at?: string; lost_events?: number };
    exporter?: { queue_depth?: number; export_failures?: number };
    inventory?: { drift?: { changed?: boolean } };
  } | undefined;
  const shOutbox = (shield?.cortex_outbox as { outbox?: Record<string, number> } | null | undefined)?.outbox;
  const shOpa = shield?.opa;
  const spoolPending = Number(bcc?.spool?.pending ?? 0);
  const spoolMax = Number(bcc?.spool?.max_rows ?? 0);
  const spoolPct = spoolMax > 0 ? Math.min(100, Math.round((spoolPending / spoolMax) * 100)) : 0;

  const sourceTag = (src?: string) => (src === 'local_fallback' ? 'Local Live' : 'Render');

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Integrity Protocol Command Center</h2>
          <p>
            Unified v0.7 view of <span className="mono">integrity-core</span> deployed on Render alongside live snapshots of Xibalba Shield and Super-Cortex.
          </p>
        </div>
        <div className="ic-row">
          <Pill tone="accent">ONTOLOGY v0.7.0</Pill>
          <button
            type="button"
            className="ic-btn ic-btn-sm"
            onClick={() => { fleet.refresh(); refreshSnapshot(true); }}
          >
            <RefreshCw size={12} /> Refresh All
          </button>
        </div>
      </div>

      {/* Live 4-Component Matrix */}
      <div className="ic-grid-4">
        <ServiceHealthCard
          title="Integrity Oracle"
          url={oracle?.upstream_url || 'https://integrity-oracle-7klo.onrender.com'}
          state={oracle?.state || 'unknown'}
          latencyMs={oracle?.latency_ms}
          detail={oracle?.detail}
          metrics={[
            { label: 'Source', value: sourceTag(oracle?.source_target) },
            { label: 'Base Sepolia Block', value: oracle?.directory?.block_number != null ? `#${oracle.directory.block_number.toLocaleString()}` : '—' },
          ]}
          action={<button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/identity')}>Directory →</button>}
        />
        <ServiceHealthCard
          title="BCC Middleware"
          url={bcc?.upstream_url || 'https://bcc-middleware-nb45.onrender.com'}
          state={bcc?.state || 'unknown'}
          latencyMs={bcc?.latency_ms}
          detail={bcc?.primary_state && bcc.source_target === 'local_fallback' ? `Render ${bcc.primary_state}; serving live local BCC.` : bcc?.detail}
          metrics={[
            { label: `Mode (${sourceTag(bcc?.source_target)})`, value: bcc?.health?.mode || '—' },
            { label: 'Spool Pending', value: bcc?.spool?.pending != null ? bcc.spool.pending.toLocaleString() : '—' },
          ]}
          action={<button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/gate')}>BCC Gate →</button>}
        />
        <ServiceHealthCard
          title="Shield Telemetry"
          url={shield?.upstream_url || 'https://xibalba-shield.onrender.com'}
          state={shield?.state || 'unknown'}
          latencyMs={shield?.latency_ms}
          detail={shield?.primary_state && shield.source_target === 'local_fallback' ? `Render ${shield.primary_state}; serving live local Shield.` : shield?.detail}
          metrics={[
            { label: `Source`, value: `${sourceTag(shield?.source_target)} · ${shield?.auth_state || '—'}` },
            { label: 'Decisions', value: shSummary ? shTotalDecisions.toLocaleString() : '—' },
          ]}
          action={<button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/shield')}>Telemetry →</button>}
        />
        <ServiceHealthCard
          title="Cortex Snapshot"
          url={cortex?.upstream_url || 'https://cortex-managed-pilot.onrender.com'}
          state={cortex?.state || 'unknown'}
          latencyMs={cortex?.latency_ms}
          detail={cortex?.detail}
          metrics={[
            { label: 'Source', value: sourceTag(cortex?.source_target) },
            { label: 'Outbox Delivered', value: shOutbox?.delivered_total != null ? shOutbox.delivered_total.toLocaleString() : (cortex?.status?.memories ?? '—') },
          ]}
          action={<button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/cortex')}>Snapshot →</button>}
        />
      </div>

      {/* Live API Endpoint Provenance Strip */}
      <div className="ic-panel" style={{ padding: '9px 14px', fontSize: 11 }} >
        <div className="ic-row mono ic-muted" style={{ justifyContent: 'space-between', gap: '4px 16px' }}>
          <span><strong style={{ color: 'var(--text)' }}>Live Sources:</strong></span>
          <span>Shield → {shield?.upstream_url || '—'} ({sourceTag(shield?.source_target)})</span>
          <span>BCC → {bcc?.upstream_url || '—'} ({sourceTag(bcc?.source_target)})</span>
          <span>Chain → https://sepolia.base.org</span>
          <span>Cortex → {cortex?.upstream_url || '—'} ({cortex?.state || '—'})</span>
          <span>Oracle → {oracle?.upstream_url || '—'} ({oracle?.state || '—'})</span>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="ic-grid-4">
        <KpiCard label="Real Account Agents" value={realAgents.length} sub={`${stats.subjectIds} SubjectId · ${stats.legacyIds} LegacyKeyId`} tone="accent" />
        <KpiCard label="ERC-8004 Verified" value={stats.ercVerified} sub="Passport credentials bound" tone={stats.ercVerified > 0 ? 'ok' : undefined} />
        <KpiCard label="Host Conflicts" value={stats.conflicts} sub="xb:runsOn uniqueness" tone={stats.conflicts > 0 ? 'err' : 'ok'} />
        <KpiCard label="Base Sepolia Singletons" value={singletonEntries.length} sub="chainId 84532" />
      </div>

      {/* Live Telemetry & Enforcement Pipeline */}
      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <div>
              <h3>Live Shield eBPF &amp; Decision Pipeline</h3>
              <p className="ic-tiny ic-muted">Tenant: <span className="mono">{shield?.tenant_id || fleet.tenantId || 'not scoped'}</span></p>
            </div>
            <Pill tone={shExporter?.sensors?.attached ? 'ok' : 'muted'}>
              {shExporter?.sensors?.attached ? 'eBPF Attached' : 'No Active Sensor'}
            </Pill>
          </div>
          <div className="ic-kv-grid">
            <div className="ic-kv">
              <div className="ic-kv-k">Decisions Recorded</div>
              <div className="ic-kv-v mono">{shSummary ? shTotalDecisions.toLocaleString() : '—'}</div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Process Activity Events</div>
              <div className="ic-kv-v mono">{shSummary ? shProcessEvents.toLocaleString() : '—'}</div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">OPA Policies (Rego v1)</div>
              <div className="ic-kv-v mono">
                {shOpa?.loaded_policy_count != null ? `${shOpa.loaded_policy_count} · v${shOpa.opa_version || '?'}` : '—'}
              </div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Exporter Queue Depth</div>
              <div className="ic-kv-v mono">{shExporter?.exporter?.queue_depth != null ? shExporter.exporter.queue_depth.toLocaleString() : '—'}</div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Cortex Outbox Delivered</div>
              <div className="ic-kv-v mono">{shOutbox?.delivered_total != null ? shOutbox.delivered_total.toLocaleString() : '—'}</div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Outbox Drops / Dead-Letter</div>
              <div className="ic-kv-v mono" style={{ color: (shOutbox?.dead_letter || 0) > 0 ? 'var(--warn)' : undefined }}>
                {shOutbox ? `${(shOutbox.capacity_dropped_total ?? 0).toLocaleString()} / ${(shOutbox.dead_letter ?? 0).toLocaleString()}` : '—'}
              </div>
            </div>
          </div>
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <div>
              <h3>Live BCC Gate &amp; Audit Spool</h3>
              <p className="ic-tiny ic-muted">Bounded Context Constraints · <span className="mono">{sourceTag(bcc?.source_target)}</span></p>
            </div>
            <Pill tone={bcc?.health?.mode === 'enforce' ? 'ok' : bcc?.ok ? 'warn' : 'muted'}>
              {bcc?.health?.mode || 'unavailable'}
            </Pill>
          </div>
          <div className="ic-kv-grid">
            <div className="ic-kv">
              <div className="ic-kv-k">OPA / Chain Reachable</div>
              <div className="ic-kv-v mono">
                {bcc?.health ? `${bcc.health.opa_reachable ? 'YES' : 'NO'} / ${bcc.health.chain_reachable ? 'YES' : 'NO'}` : '—'}
              </div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Pending Anchor Batch</div>
              <div className="ic-kv-v mono">{bcc?.health?.pending_batch_size ?? '—'}</div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Spool Dropped Total</div>
              <div className="ic-kv-v mono" style={{ color: (bcc?.spool?.dropped_total || 0) > 0 ? 'var(--warn)' : undefined }}>
                {bcc?.spool?.dropped_total != null ? bcc.spool.dropped_total.toLocaleString() : '—'}
              </div>
            </div>
            <div className="ic-kv">
              <div className="ic-kv-k">Spool Fill</div>
              <div className="ic-kv-v mono">
                {bcc?.spool ? `${spoolPending.toLocaleString()} / ${spoolMax.toLocaleString()} (${spoolPct}%)` : '—'}
              </div>
            </div>
          </div>
          {spoolMax > 0 ? (
            <div className="ic-bar" style={{ marginTop: 10 }}>
              <div className="ic-bar-fill" style={{ width: `${spoolPct}%`, background: spoolPct >= 90 ? 'var(--err)' : spoolPct >= 60 ? 'var(--warn)' : 'var(--accent)' }} />
            </div>
          ) : null}
        </section>
      </div>

      {/* Live Rolling Telemetry Sparklines */}
      <section className="ic-panel">
        <div className="ic-panel-head">
          <div>
            <h3>Live Rolling Telemetry Stream</h3>
            <p className="ic-tiny ic-muted">Real samples collected every 10s (zero synthetic padding). Window: {telemetryHistory.length}/24 samples.</p>
          </div>
          <div className="ic-row">
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/wallets')}>Wallets &amp; Treasury →</button>
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/contracts')}>Deployed Contracts →</button>
          </div>
        </div>
        <div className="ic-grid-3" style={{ marginBottom: 0 }}>
          <LiveSparkline
            label="Shield Policy Decisions"
            values={telemetryHistory.map(s => s.decisions)}
            color="var(--accent)"
          />
          <LiveSparkline
            label="BCC Spool Drops"
            values={telemetryHistory.map(s => s.bccDropped)}
            color="var(--warn)"
          />
          <LiveSparkline
            label="Shield Latency (ms)"
            values={telemetryHistory.map(s => s.shieldLatencyMs)}
            color="var(--ok)"
          />
        </div>
      </section>

      {/* PRIMARY HERO: Above-the-Fold Account Fleet Agent Roster */}
      <section className="ic-panel">
        <div className="ic-panel-head">
          <div>
            <h3>Account Fleet &amp; Subjects</h3>
            <p>
              Canonical <span className="mono">xb:FleetMembership</span> projection (<span className="mono">GET /api/shield/agents</span>) — click any agent to open the live v0.7 Subject Inspector.
            </p>
          </div>
          <div className="ic-row">
            <button type="button" className={`ic-btn ic-btn-sm ${rosterView === 'cards' ? 'ic-btn-primary' : ''}`} onClick={() => setRosterView('cards')}>
              <LayoutGrid size={12} /> Cards
            </button>
            <button type="button" className={`ic-btn ic-btn-sm ${rosterView === 'table' ? 'ic-btn-primary' : ''}`} onClick={() => setRosterView('table')}>
              <List size={12} /> Table
            </button>
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/identity')}>
              Manage Subjects
            </button>
          </div>
        </div>
        <AgentRoster
          agents={fleet.agents as unknown as UnifiedAgent[]}
          viewMode={rosterView}
          onSelect={inspectAgent}
          unavailable={fleet.error}
        />
      </section>

      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Recent Oracle Audit Log</h3>
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/evidence')}>Provenance →</button>
          </div>
          {auditLog.length === 0 ? (
            <EmptyState
              title="No audit log entries returned"
              description={oracle?.ok ? 'Oracle returned zero audit log records.' : (oracle?.detail || 'Integrity Oracle currently unavailable.')}
            />
          ) : (
            <div className="ic-table-wrap">
              <table className="ic-table">
                <thead>
                  <tr><th>Agent</th><th>Event</th><th>When</th></tr>
                </thead>
                <tbody>
                  {auditLog.slice(0, 8).map((row, idx) => (
                    <tr key={String(row.id || idx)}>
                      <td><DidChip value={String(row.agent_id || '')} showClass={false} /></td>
                      <td className="mono ic-tiny">{String(row.intent_type || row.event_type || row.decision || '—')}</td>
                      <td className="ic-tiny ic-muted">{formatTimeAgo(String(row.created_at || row.timestamp || ''))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Base Sepolia v3 Singletons</h3>
            <div className="ic-row">
              <Pill tone="muted">{singletonEntries.length} contracts</Pill>
              <button type="button" className="ic-btn ic-btn-sm" onClick={() => navigate('/contracts')}>Full Viewer →</button>
            </div>
          </div>
          <div className="ic-table-wrap" style={{ maxHeight: 290, overflowY: 'auto' }}>
            <table className="ic-table">
              <thead>
                <tr><th>Contract</th><th>Address</th></tr>
              </thead>
              <tbody>
                {singletonEntries.slice(0, 12).map(([name, addr]) => (
                  <tr key={name}>
                    <td className="ic-small" style={{ fontWeight: 600 }}>{name}</td>
                    <td className="mono ic-tiny">
                      <a href={`https://sepolia.basescan.org/address/${addr}`} target="_blank" rel="noreferrer" className="ic-row" style={{ gap: 4 }}>
                        {addr.slice(0, 10)}…{addr.slice(-6)} <ExternalLink size={11} />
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
