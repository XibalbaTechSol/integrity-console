import { Link } from 'react-router-dom';
import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { USERAPI_URL } from '../config';

const auth0Url = (provider: string) =>
  `${USERAPI_URL}/auth/auth0/${provider}/authorize?redirect_to=${encodeURIComponent(`${window.location.origin}/dashboard`)}`;

export default function AuthPage() {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 28px', borderBottom: '1px solid var(--border)', background: 'var(--bg-raise)' }}>
        <Link to="/" className="ic-btn-quiet"><ArrowLeft size={14} /> Back</Link>
        <span className="mono ic-tiny ic-muted">AUTH0 PKCE · HTTPONLY SESSION</span>
      </header>
      <main style={{ flex: 1, display: 'grid', placeItems: 'center', padding: 24 }}>
        <div className="ic-panel" style={{ width: 'min(440px, 100%)', padding: 26, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="ic-row" style={{ gap: 10 }}>
            <div className="ic-mark"><LockKeyhole size={14} /></div>
            <div>
              <h2 style={{ margin: 0, fontSize: 17 }}>Sign in to Integrity Console</h2>
              <div className="ic-small ic-muted">Shared Auth0 tenant across Console, Shield, and Cortex.</div>
            </div>
          </div>
          <div className="ic-stack">
            <a className="ic-btn" href={auth0Url('google')} style={{ justifyContent: 'center', padding: 9 }}>Continue with Google</a>
            <a className="ic-btn" href={auth0Url('github')} style={{ justifyContent: 'center', padding: 9 }}>Continue with GitHub</a>
            <a className="ic-btn ic-btn-primary" href={auth0Url('auth0')} style={{ justifyContent: 'center', padding: 9 }}>Continue with Email (Auth0)</a>
          </div>
          <div className="ic-tiny ic-faint">
            Sessions are stored in HttpOnly cookies via <span className="mono">{USERAPI_URL}</span>. No passwords or tokens are held in browser storage.
          </div>
        </div>
      </main>
    </div>
  );
}
