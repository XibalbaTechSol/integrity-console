import { useOutletContext } from 'react-router-dom';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { SHIELD_UI_URL } from '../config';
import { useFleet } from '../context/FleetContext';
import {
  AgentRoster,
  EmptyState,
  KpiCard,
  Pill,
  UpstreamPill,
  type UnifiedAgent,
} from '../components/v07/OntologyPrimitives';
import { formatTimeAgo } from '../ontology/v07';
import type { SystemSnapshot } from '../services/systemSnapshot';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
  inspectAgent: (a: UnifiedAgent) => void;
}

export function ShieldDefensePage() {
  const fleet = useFleet();
  const { snapshot, refreshSnapshot, inspectAgent } = useOutletContext<OutletCtx>();
  const shield = snapshot?.shield;
  const summary = shield?.summary as {
    device_count?: number;
    decisions_by_action?: Record<string, number>;
    event_class_counts?: Record<string, number>;
    latest_decisions?: Array<Record<string, unknown>>;
    exporter_status?: Array<{ device_id?: string; updated_at?: string; status?: Record<string, unknown> }>;
  } | null | undefined;
  const card = shield?.agent_card as { name?: string; did?: string; protocol?: string } | null | undefined;
  const byAction = summary?.decisions_by_action || {};
  const byClass = summary?.event_class_counts || {};
  const totalDecisions = Object.values(byAction).reduce((a, b) => a + Number(b || 0), 0);
  const latestDecisions = summary?.latest_decisions || [];
  const exporterRow = summary?.exporter_status?.[0];
  const exporterStatus = exporterRow?.status as {
    sensors?: { attach_mode?: string; attached?: boolean; last_event_at?: string; last_heartbeat_at?: string; lost_events?: number };
    exporter?: { queue_depth?: number; export_failures?: number; decision_queue_depth?: number; backend_evidence?: { publish_failures?: number } };
    inventory?: { snapshot_hash?: string; drift?: { changed?: boolean } };
    opa?: { healthy?: boolean; opa_url?: string };
    policy?: { active_policy_version?: string; active_policy_hash?: string; signed?: boolean };
    responders?: { capabilities?: Record<string, boolean>; readiness?: { ready?: Record<string, boolean>; missing?: Record<string, string[]> } };
  } | undefined;
  const outbox = (shield?.cortex_outbox as { outbox?: Record<string, number> } | null | undefined)?.outbox;
  const hermes = (shield?.hermes as { hermes?: Record<string, unknown> } | null | undefined)?.hermes;
  const opa = shield?.opa;
  const caps = exporterStatus?.responders?.capabilities || {};
  const readyMap = exporterStatus?.responders?.readiness?.ready || {};
  const missingMap = exporterStatus?.responders?.readiness?.missing || {};

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Shield Live Telemetry &amp; Defense</h2>
          <p>
            Live operational telemetry from Xibalba Shield ({shield?.source_target === 'local_fallback' ? 'Local Control Plane :8435' : 'Render'}) — tenant: <span className="mono">{shield?.tenant_id || fleet.tenantId || 'unscoped'}</span>.
          </p>
        </div>
        <div className="ic-row">
          <UpstreamPill label="Shield" state={shield?.state || 'unknown'} latencyMs={shield?.latency_ms} />
          <a className="ic-btn ic-btn-primary ic-btn-sm" href={SHIELD_UI_URL || 'https://xibalba-shield.onrender.com'} target="_blank" rel="noreferrer">
            Open Shield Console <ExternalLink size={12} />
          </a>
          <button type="button" className="ic-btn ic-btn-sm" onClick={() => { fleet.refresh(); refreshSnapshot(true); }}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {shield?.auth_state === 'public_only' ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>Public-only snapshot.</strong> Configure <span className="mono">SHIELD_ADMIN_TOKEN</span> and <span className="mono">SHIELD_TENANT_ID</span> on UserAPI to include tenant devices, decisions, and mesh metrics.</span>
        </div>
      ) : null}

      {shield && !shield.ok ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>Shield upstream unavailable:</strong> {shield.detail || 'Did not respond with HTTP 200 JSON.'}</span>
        </div>
      ) : null}

      <div className="ic-grid-4">
        <KpiCard label="Total Decisions" value={summary ? totalDecisions.toLocaleString() : '—'} sub={Object.entries(byAction).map(([k, v]) => `${k}: ${Number(v).toLocaleString()}`).join(' · ') || 'no decisions'} tone="accent" />
        <KpiCard label="Enrolled Devices" value={summary?.device_count ?? '—'} sub={exporterRow?.device_id || card?.name || 'no device telemetry'} />
        <KpiCard label="eBPF Sensor" value={exporterStatus?.sensors ? (exporterStatus.sensors.attached ? 'Attached' : 'Detached') : '—'} sub={exporterStatus?.sensors ? `${exporterStatus.sensors.attach_mode || 'unknown'} · lost: ${exporterStatus.sensors.lost_events ?? 0}` : 'no sensor'} tone={exporterStatus?.sensors?.attached ? 'ok' : undefined} />
        <KpiCard label="OPA / Cortex Outbox" value={opa?.loaded_policy_count != null ? `${opa.loaded_policy_count} policies` : '—'} sub={outbox ? `${(outbox.delivered_total ?? 0).toLocaleString()} delivered · ${(outbox.dead_letter ?? 0).toLocaleString()} DLQ` : 'no outbox data'} />
      </div>

      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Device Sensor, Exporter &amp; Inventory</h3>
            <Pill tone={exporterStatus?.inventory?.drift?.changed ? 'warn' : 'ok'}>
              {exporterStatus?.inventory?.drift?.changed ? 'Inventory Drift' : 'Stable'}
            </Pill>
          </div>
          {exporterStatus ? (
            <div className="ic-kv-grid">
              <div className="ic-kv"><div className="ic-kv-k">Device ID</div><div className="ic-kv-v mono ic-tiny">{exporterRow?.device_id || '—'}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Last Event / Heartbeat</div><div className="ic-kv-v ic-tiny">{formatTimeAgo(exporterStatus.sensors?.last_event_at)} / {formatTimeAgo(exporterStatus.sensors?.last_heartbeat_at)}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Exporter Queue Depth</div><div className="ic-kv-v mono">{(exporterStatus.exporter?.queue_depth ?? 0).toLocaleString()}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Export / Publish Failures</div><div className="ic-kv-v mono">{exporterStatus.exporter?.export_failures ?? 0} / {exporterStatus.exporter?.backend_evidence?.publish_failures ?? 0}</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Policy Version</div><div className="ic-kv-v mono ic-tiny">{exporterStatus.policy?.active_policy_version || '—'} ({exporterStatus.policy?.signed ? 'signed' : 'unsigned'})</div></div>
              <div className="ic-kv"><div className="ic-kv-k">Event Classes</div><div className="ic-kv-v mono ic-tiny">{Object.entries(byClass).map(([k, v]) => `${k}: ${Number(v).toLocaleString()}`).join(', ') || '—'}</div></div>
            </div>
          ) : (
            <EmptyState title="No sensor telemetry for this tenant" description="Switch to tenant-a in the sidebar to inspect live eBPF sensor, exporter, and OPA telemetry from this workstation." />
          )}
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Cortex Outbox &amp; Hermes Analyst</h3>
            <Pill tone={hermes?.healthy ? 'ok' : 'warn'}>{String(hermes?.health || 'unknown')}</Pill>
          </div>
          <div className="ic-kv-grid">
            <div className="ic-kv"><div className="ic-kv-k">Delivered Total</div><div className="ic-kv-v mono">{outbox?.delivered_total != null ? outbox.delivered_total.toLocaleString() : '—'}</div></div>
            <div className="ic-kv"><div className="ic-kv-k">Pending / Sent</div><div className="ic-kv-v mono">{outbox ? `${outbox.pending ?? 0} / ${outbox.sent ?? 0}` : '—'}</div></div>
            <div className="ic-kv"><div className="ic-kv-k">Capacity Dropped</div><div className="ic-kv-v mono">{outbox?.capacity_dropped_total != null ? outbox.capacity_dropped_total.toLocaleString() : '—'}</div></div>
            <div className="ic-kv"><div className="ic-kv-k">Dead-Letter Queue</div><div className="ic-kv-v mono">{outbox?.dead_letter != null ? outbox.dead_letter.toLocaleString() : '—'}</div></div>
          </div>
          {Object.keys(caps).length > 0 ? (
            <div style={{ marginTop: 12 }}>
              <div className="ic-kv-k" style={{ marginBottom: 6 }}>Responder Capabilities &amp; Readiness</div>
              <div className="ic-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {Object.entries(caps).map(([name, enabled]) => {
                  const isReady = Boolean(readyMap[name]);
                  const missing = missingMap[name] || [];
                  return (
                    <Pill key={name} tone={isReady ? 'ok' : enabled ? 'warn' : 'muted'} title={missing.length ? `Missing proofs: ${missing.join(', ')}` : 'Ready'}>
                      {name}: {isReady ? 'ready' : enabled ? 'cap-only' : `blocked (${missing.length})`}
                    </Pill>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      </div>

      <section className="ic-panel" style={{ marginTop: 14 }}>
        <div className="ic-panel-head">
          <h3>Shield-Projected Tenant Agents</h3>
          <Pill tone="accent">ONTOLOGY v0.7.0</Pill>
        </div>
        <AgentRoster
          agents={fleet.agents as unknown as UnifiedAgent[]}
          viewMode="table"
          onSelect={inspectAgent}
          unavailable={fleet.error}
        />
      </section>

      {latestDecisions.length > 0 ? (
        <section className="ic-panel">
          <div className="ic-panel-head">
            <h3>Latest Policy Decisions</h3>
            <Pill tone="muted">{latestDecisions.length} recent</Pill>
          </div>
          <div className="ic-table-wrap">
            <table className="ic-table">
              <thead><tr><th>Action</th><th>Rule / Class</th><th>Device</th><th>When</th></tr></thead>
              <tbody>
                {latestDecisions.slice(0, 12).map((row, i) => {
                  const d = (row.decision as Record<string, unknown> | undefined) || row;
                  const act = String((d.decision as { action?: string } | undefined)?.action || d.action || 'log_only');
                  const tone = act === 'contain' || act === 'deny' ? 'err' : act === 'escalate' ? 'warn' : 'ok';
                  const ruleName = (d.rule as { name?: string; rule_id?: string } | undefined)?.name || (d.rule as { rule_id?: string } | undefined)?.rule_id || d.class || '—';
                  return (
                    <tr key={String(d.invocation_id || row.id || i)}>
                      <td><Pill tone={tone}>{act}</Pill></td>
                      <td className="mono ic-tiny">{String(ruleName)}</td>
                      <td className="mono ic-tiny">{String(row.device_id || d.device_id || '—')}</td>
                      <td className="ic-tiny ic-muted">{formatTimeAgo(String(row.received_at || d.time || ''))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {shield?.mesh ? (
        <section className="ic-panel">
          <div className="ic-panel-head"><h3>Immunity Mesh Status</h3></div>
          <pre className="ic-pre">{JSON.stringify(shield.mesh, null, 2)}</pre>
        </section>
      ) : null}
    </div>
  );
}
