import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Pill } from './components/v07/OntologyPrimitives';

export default function LandingPage() {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 28px', borderBottom: '1px solid var(--border)', background: 'var(--bg-raise)' }}>
        <div className="ic-row" style={{ gap: 10 }}>
          <div className="ic-mark">I</div>
          <div>
            <div className="ic-brand-title">Integrity Console</div>
            <div className="ic-brand-sub">PROTOCOL v0.7.0</div>
          </div>
        </div>
        <div className="ic-row">
          <Link to="/docs" className="ic-btn ic-btn-sm">Docs</Link>
          <Link to="/auth" className="ic-btn ic-btn-sm">Sign In</Link>
          <Link to="/dashboard" className="ic-btn ic-btn-primary ic-btn-sm">Open Console <ArrowRight size={13} /></Link>
        </div>
      </header>
      <main style={{ maxWidth: 980, margin: '0 auto', padding: '56px 24px' }}>
        <div className="ic-row" style={{ marginBottom: 14 }}>
          <Pill tone="accent"><ShieldCheck size={12} /> Integrity Protocol v0.7</Pill>
          <Pill tone="muted">Oracle · BCC · Shield · Cortex</Pill>
        </div>
        <h1 style={{ fontSize: 'clamp(28px, 4vw, 42px)', lineHeight: 1.12, margin: '0 0 12px', fontWeight: 700, letterSpacing: '-0.02em' }}>
          One operational console for the entire Integrity Protocol.
        </h1>
        <p style={{ color: 'var(--text-dim)', fontSize: 15.5, maxWidth: 680, margin: '0 0 24px' }}>
          Inspect durable <span className="mono">xb:Subject</span> identities, ERC-8004 passport credentials,
          Authoritative AIS control zones, Bounded Context Constraints gate telemetry, cryptographic provenance,
          and live Render snapshots of Xibalba Shield and Super-Cortex.
        </p>
        <div className="ic-row" style={{ marginBottom: 38 }}>
          <Link to="/dashboard" className="ic-btn ic-btn-primary">Open Command Center <ArrowRight size={14} /></Link>
          <Link to="/identity" className="ic-btn">Inspect Subjects &amp; Fleet</Link>
        </div>
        <div className="ic-grid-3">
          <div className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-kpi-label">Canonical Identity</div>
            <h3 style={{ margin: '8px 0 6px', fontSize: 15 }}>v0.7 Agent Ontology</h3>
            <p className="ic-small ic-muted" style={{ margin: 0 }}>Separates Subject, Identity/DID Class, ERC-8004 Passport Credentials, Host Placement, and Fleet Membership.</p>
          </div>
          <div className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-kpi-label">Integrity Core</div>
            <h3 style={{ margin: '8px 0 6px', fontSize: 15 }}>Oracle + BCC Gate</h3>
            <p className="ic-small ic-muted" style={{ margin: 0 }}>Direct backend proxies to Render services with honest 429/503 status classification and zero fake anchors.</p>
          </div>
          <div className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-kpi-label">Ecosystem Snapshots</div>
            <h3 style={{ margin: '8px 0 6px', fontSize: 15 }}>Shield &amp; Cortex</h3>
            <p className="ic-small ic-muted" style={{ margin: 0 }}>Live read-only snapshots with deep links into dedicated Xibalba Shield and Super-Cortex consoles.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
