import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Lock, RefreshCw } from 'lucide-react';
import { EmptyState, KpiCard, Pill, UpstreamPill } from '../components/v07/OntologyPrimitives';
import { ACTION_CLASSES } from '../ontology/v07';
import { systemSnapshotApi, type SystemSnapshot } from '../services/systemSnapshot';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
}

export function BccGatePage() {
  const { snapshot, refreshSnapshot } = useOutletContext<OutletCtx>();
  const [receipts, setReceipts] = useState<Array<Record<string, unknown>>>([]);
  const [receiptsDetail, setReceiptsDetail] = useState<string>('');
  const [tokForm, setTokForm] = useState({ token: '', agent_id: '', nonce: 0, intended_state_hash: '' });
  const [tokResult, setTokResult] = useState<string>('');
  const [adminMsg, setAdminMsg] = useState<string>('');

  const bcc = snapshot?.bcc;
  const h = bcc?.health;
  const spool = bcc?.spool;
  const spoolPending = Number(spool?.pending ?? 0);
  const spoolMax = Number(spool?.max_rows ?? 0);
  const spoolPct = spoolMax > 0 ? Math.min(100, Math.round((spoolPending / spoolMax) * 100)) : 0;
  const oldestAgeDays = spool?.oldest_pending_age_seconds != null
    ? `${(spool.oldest_pending_age_seconds / 86400).toFixed(1)}d`
    : '—';
  const opaPolicies = snapshot?.shield?.opa?.policies || [];

  const loadReceipts = () => {
    systemSnapshotApi
      .getBccSpoolReceipts(20)
      .then(res => {
        setReceipts(res.receipts || []);
        setReceiptsDetail(res.ok ? '' : (res.detail || 'Receipts unavailable'));
      })
      .catch(err => setReceiptsDetail(err?.message || 'Receipts unavailable'));
  };

  useEffect(() => {
    loadReceipts();
  }, []);

  const verifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokResult('Verifying against BCC Middleware…');
    try {
      const res = await systemSnapshotApi.verifyBccToken(tokForm);
      setTokResult(JSON.stringify(res, null, 2));
    } catch (err) {
      setTokResult(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runAdminOp = async (label: string, fn: () => Promise<Record<string, unknown>>) => {
    setAdminMsg(`Running ${label}…`);
    try {
      const res = await fn();
      setAdminMsg(`${label}: ${JSON.stringify(res)}`);
    } catch (err) {
      setAdminMsg(`${label} failed closed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>BCC Gate &amp; Policy Packs</h2>
          <p>
            <strong>Bounded Context Constraints</strong> pre-execution deterministic gate deployed on Render (<span className="mono">{bcc?.upstream_url || 'https://bcc-middleware-nb45.onrender.com'}</span>).
          </p>
        </div>
        <div className="ic-row">
          <UpstreamPill label="BCC" state={bcc?.state || 'unknown'} latencyMs={bcc?.latency_ms} />
          <button type="button" className="ic-btn ic-btn-sm" onClick={() => { refreshSnapshot(true); loadReceipts(); }}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {!bcc?.ok ? (
        <div className="ic-banner ic-banner-warn">
          <span><strong>BCC Middleware unavailable:</strong> {bcc?.detail || 'Service did not respond with HTTP 200 JSON.'}</span>
        </div>
      ) : null}

      <div className="ic-grid-4">
        <KpiCard label="Gate Mode" value={h?.mode || '—'} sub={bcc?.source_target === 'local_fallback' ? 'Local Live :8000' : 'Render'} tone={h?.mode === 'enforce' ? 'ok' : 'warn'} />
        <KpiCard label="OPA / Chain Reachable" value={h ? `${h.opa_reachable ? 'Yes' : 'No'} / ${h.chain_reachable ? 'Yes' : 'No'}` : '—'} tone={h?.opa_reachable ? 'ok' : 'err'} />
        <KpiCard label="Pending Batch" value={h?.pending_batch_size ?? '—'} sub={h?.policy?.engine || 'rego'} />
        <KpiCard label="Audit Spool Pending" value={spool?.pending != null ? spool.pending.toLocaleString() : '—'} sub={spool ? `dropped: ${(spool.dropped_total ?? 0).toLocaleString()} · oldest: ${oldestAgeDays}` : 'unavailable'} tone={spoolPct >= 90 ? 'err' : undefined} />
      </div>

      {spoolMax > 0 ? (
        <section className="ic-panel" style={{ padding: '12px 16px' }}>
          <div className="ic-row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <strong className="ic-small">Audit Spool Capacity</strong>
            <span className="mono ic-tiny">{spoolPending.toLocaleString()} / {spoolMax.toLocaleString()} ({spoolPct}%) · dropped {(spool?.dropped_total ?? 0).toLocaleString()}</span>
          </div>
          <div className="ic-bar">
            <div className="ic-bar-fill" style={{ width: `${spoolPct}%`, background: spoolPct >= 90 ? 'var(--err)' : spoolPct >= 60 ? 'var(--warn)' : 'var(--accent)' }} />
          </div>
        </section>
      ) : null}

      {opaPolicies.length > 0 ? (
        <section className="ic-panel">
          <div className="ic-panel-head">
            <h3>Live Loaded OPA Policies (Rego v1)</h3>
            <Pill tone="ok">OPA v{snapshot?.shield?.opa?.opa_version || '?'} · {opaPolicies.length} loaded</Pill>
          </div>
          <div className="ic-table-wrap">
            <table className="ic-table">
              <thead><tr><th>Policy ID</th><th>Package / Module</th><th>Status</th></tr></thead>
              <tbody>
                {opaPolicies.map((p, i) => (
                  <tr key={String(p.id || p.policy_id || i)}>
                    <td className="mono ic-small" style={{ fontWeight: 600 }}>{String(p.id || p.policy_id || p.name || `policy-${i + 1}`)}</td>
                    <td className="mono ic-tiny ic-muted">{String(p.package || p.path || snapshot?.shield?.opa?.package_path || '—')}</td>
                    <td><Pill tone="ok">{String(p.status || 'active')}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="ic-panel">
        <div className="ic-panel-head">
          <h3>v0.7 ActionClass × ControlZone Ceiling Matrix</h3>
          <Pill tone="accent">Deterministic</Pill>
        </div>
        <div className="ic-table-wrap">
          <table className="ic-table">
            <thead>
              <tr><th>Action Class</th><th>Rank</th><th>RedZone</th><th>YellowZone</th><th>GreenZone</th><th>Meaning</th></tr>
            </thead>
            <tbody>
              {ACTION_CLASSES.map(ac => (
                <tr key={ac.id}>
                  <td className="mono ic-small" style={{ fontWeight: 600 }}>xb:{ac.id}</td>
                  <td className="mono ic-small">{ac.rank}</td>
                  <td><Pill tone={ac.id === 'Read' || ac.id === 'Escalate' ? 'ok' : 'err'}>{ac.id === 'Read' || ac.id === 'Escalate' ? 'Permit' : 'Deny'}</Pill></td>
                  <td><Pill tone={ac.rank <= 1 || ac.id === 'Escalate' ? 'ok' : 'err'}>{ac.rank <= 1 || ac.id === 'Escalate' ? 'Permit' : 'Deny'}</Pill></td>
                  <td><Pill tone="ok">Permit</Pill></td>
                  <td className="ic-tiny ic-muted">{ac.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head"><h3>Verify BCC Token</h3></div>
          <form onSubmit={verifyToken} className="ic-stack">
            <input className="ic-input mono" placeholder="Verification token" value={tokForm.token} onChange={e => setTokForm(f => ({ ...f, token: e.target.value }))} required />
            <input className="ic-input mono" placeholder="did:integrity:..." value={tokForm.agent_id} onChange={e => setTokForm(f => ({ ...f, agent_id: e.target.value }))} required />
            <div className="ic-row">
              <input className="ic-input mono" type="number" placeholder="Nonce" value={tokForm.nonce} onChange={e => setTokForm(f => ({ ...f, nonce: Number(e.target.value) }))} style={{ width: 120 }} />
              <input className="ic-input mono ic-grow" placeholder="intended_state_hash (sha256)" value={tokForm.intended_state_hash} onChange={e => setTokForm(f => ({ ...f, intended_state_hash: e.target.value }))} required />
            </div>
            <button type="submit" className="ic-btn ic-btn-primary">Verify Token</button>
          </form>
          {tokResult ? <pre className="ic-pre" style={{ marginTop: 10 }}>{tokResult}</pre> : null}
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Admin Operations (Fail-Closed)</h3>
            <Pill tone="warn"><Lock size={11} /> BCC_ADMIN_TOKEN</Pill>
          </div>
          <p className="ic-small ic-muted">Protected endpoints return HTTP 503 when <span className="mono">BCC_ADMIN_TOKEN</span> is not configured on UserAPI.</p>
          <div className="ic-row" style={{ marginTop: 10 }}>
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => runAdminOp('Reputation sync', systemSnapshotApi.bccAdminReputationSync)}>Reputation Sync</button>
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => runAdminOp('Anchor flush', systemSnapshotApi.bccAdminAnchorFlush)}>Flush Anchor Batch</button>
            <button type="button" className="ic-btn ic-btn-sm" onClick={() => runAdminOp('Spool retry', systemSnapshotApi.bccAdminSpoolRetry)}>Retry Spool</button>
          </div>
          {adminMsg ? <pre className="ic-pre" style={{ marginTop: 10 }}>{adminMsg}</pre> : null}
        </section>
      </div>

      <section className="ic-panel" style={{ marginTop: 14 }}>
        <div className="ic-panel-head"><h3>Audit Spool Receipts</h3><span className="ic-tiny ic-faint">{receipts.length} loaded</span></div>
        {receipts.length === 0 ? (
          <EmptyState title="No BCC spool receipts" description={receiptsDetail || 'The BCC audit spool currently holds zero receipts.'} />
        ) : (
          <pre className="ic-pre">{JSON.stringify(receipts, null, 2)}</pre>
        )}
      </section>
    </div>
  );
}
