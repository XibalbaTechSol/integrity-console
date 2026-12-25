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
  const summary = shield?.summary as { device_count?: number; decisions_by_action?: Record<string, number>; latest_decisions?: Array<Record<string, unknown>> } | null | undefined;
  const card = shield?.agent_card as { name?: string; did?: string; protocol?: string } | null | undefined;
  const byAction = summary?.decisions_by_action || {};
  const totalDecisions = Object.values(byAction).reduce((a, b) => a + Number(b || 0), 0);

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Shield Snapshot</h2>
          <p>
            Read-only operational snapshot of Xibalba Shield on Render. Tenant scope is strictly owned by the backend (<span className="mono">SHIELD_TENANT_ID</span>).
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
        <KpiCard label="Auth State" value={shield?.auth_state || '—'} tone={shield?.auth_state === 'authenticated' ? 'ok' : 'warn'} />
        <KpiCard label="Enrolled Devices" value={summary?.device_count ?? '—'} />
        <KpiCard label="Total Decisions" value={summary ? totalDecisions : '—'} />
        <KpiCard label="A2A Identity" value={card?.name ? 'Published' : '—'} sub={card?.protocol || 'integrity.a2a/v1'} />
      </div>

      <section className="ic-panel">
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

      {shield?.mesh ? (
        <section className="ic-panel">
          <div className="ic-panel-head"><h3>Immunity Mesh Status</h3></div>
          <pre className="ic-pre">{JSON.stringify(shield.mesh, null, 2)}</pre>
        </section>
      ) : (
        <EmptyState
          title="No additional Shield mesh telemetry"
          description="Open the dedicated Xibalba Shield Console for policy editing, break-glass local controls, and live mesh rule promotion."
        />
      )}
    </div>
  );
}
