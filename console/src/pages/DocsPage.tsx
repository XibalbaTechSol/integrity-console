import { Pill } from '../components/v07/OntologyPrimitives';

export default function DocsPage() {
  return (
    <div style={{ maxWidth: 880, margin: '0 auto', padding: '40px 24px', color: 'var(--text)' }}>
      <div className="ic-row" style={{ marginBottom: 12 }}>
        <Pill tone="accent">xibalba-ontology v0.7.0</Pill>
        <Pill tone="muted">Auth0 SSO Only</Pill>
      </div>
      <h1 style={{ margin: '0 0 10px' }}>Integrity Console Architecture</h1>
      <p className="ic-muted">
        Integrity Console is the operator UI for the entire <span className="mono">integrity-core</span> system (Oracle + Bounded Context Constraints middleware + Base Sepolia contracts) plus read-only snapshots of Xibalba Shield and Super-Cortex.
      </p>
      <div className="ic-panel" style={{ marginTop: 20 }}>
        <h3>Authentication</h3>
        <p className="ic-small ic-muted">
          Human sign-in uses Auth0 Universal Login (Google, GitHub, and email/password) via PKCE code flow on UserAPI (<span className="mono">/auth/auth0/&#123;provider&#125;/authorize</span>), minting an HttpOnly <span className="mono">userapi_session</span> cookie. Machine clients use developer API keys (<span className="mono">X-API-Key</span>).
        </p>
      </div>
      <div className="ic-panel">
        <h3>Live Render Deployments</h3>
        <ul className="ic-small ic-muted" style={{ lineHeight: 1.8 }}>
          <li>
            <a href="https://integrity-console-test-d8q0.onrender.com" target="_blank" rel="noreferrer" className="mono">
              https://integrity-console-test-d8q0.onrender.com
            </a>{' '}
            — Integrity Console (static UI)
          </li>
          <li>
            <a href="https://integrity-userapi-test-qdaz.onrender.com/health" target="_blank" rel="noreferrer" className="mono">
              https://integrity-userapi-test-qdaz.onrender.com
            </a>{' '}
            — Integrity UserAPI (Auth0 SSO + Render proxies)
          </li>
          <li>
            <a href="https://integrity-oracle-7klo.onrender.com/healthz" target="_blank" rel="noreferrer" className="mono">
              https://integrity-oracle-7klo.onrender.com
            </a>{' '}
            — Integrity Oracle (live directory &amp; per-DID bundles)
          </li>
          <li>
            <a href="https://bcc-middleware-nb45.onrender.com/health" target="_blank" rel="noreferrer" className="mono">
              https://bcc-middleware-nb45.onrender.com
            </a>{' '}
            — Bounded Context Constraints (BCC) gate
          </li>
        </ul>
      </div>
      <div className="ic-panel">
        <h3>Render Service Proxies</h3>
        <ul className="ic-small ic-muted" style={{ lineHeight: 1.8 }}>
          <li><span className="mono">GET /api/system/snapshot</span> — 4-component Render matrix (Oracle, BCC, Shield, Cortex).</li>
          <li><span className="mono">GET /v1/agents/snapshot</span> — global Oracle directory (separate from account fleet).</li>
          <li><span className="mono">GET /v1/agent/&#123;did&#125;/bundle</span> — live per-DID Oracle bundle (percent-encoded).</li>
          <li><span className="mono">GET /api/bcc/&#123;health,spool/status,spool/receipts&#125;</span> — Bounded Context Constraints gate.</li>
          <li><span className="mono">GET /api/shield/snapshot</span> &amp; <span className="mono">/cortex-api/api/snapshot</span> — ecosystem snapshots.</li>
        </ul>
      </div>
    </div>
  );
}
