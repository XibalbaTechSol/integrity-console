import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LockKeyhole, Wallet } from 'lucide-react';
import { USERAPI_URL } from '../config';
import { userapi } from '../services/userapi';
import { useDashboard } from '../context/DashboardContext';
import { Pill } from '../components/v07/OntologyPrimitives';

export default function AuthPage() {
  const navigate = useNavigate();
  const { connectWallet } = useDashboard();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [brokerState, setBrokerState] = useState<'checking' | 'ready' | 'unconfigured' | 'offline'>('checking');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth0') === 'complete' || params.get('auth0_error')) {
      const failed = Boolean(params.get('auth0_error'));
      const errDetail = params.get('auth0_error');
      // Cross-site cookie fallback: the backend returns the session token in
      // the URL fragment; keep it in memory only and strip it from the
      // address bar (replaceState below drops search + hash) before continuing.
      const fragmentToken = new URLSearchParams(window.location.hash.slice(1)).get('token');
      window.history.replaceState(null, '', window.location.pathname);
      if (fragmentToken) userapi.acceptSessionToken(fragmentToken);
      if (failed) {
        setError(`Auth0 sign-in did not complete${errDetail && errDetail !== '1' ? `: ${errDetail}` : '.'}`);
        return;
      }
      setLoading(true);
      userapi
        .meIfSignedIn()
        .then((user) => {
          if (user) navigate('/dashboard');
          else setError('Auth0 sign-in completed, but the HttpOnly session cookie was not accepted. Verify CORS/SameSite cookie configuration.');
        })
        .catch(() => setError('Unable to verify Auth0 session with UserAPI.'))
        .finally(() => setLoading(false));
    }
  }, [navigate]);

  useEffect(() => {
    fetch(`${USERAPI_URL}/auth/oauth/providers`, { credentials: 'omit' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || typeof data !== 'object') {
          setBrokerState('offline');
        } else if (data.auth0_configured) {
          setBrokerState('ready');
        } else {
          setBrokerState('unconfigured');
        }
      })
      .catch(() => setBrokerState('offline'));
  }, []);

  const handleAuth0 = (provider: 'google' | 'github' | 'auth0') => {
    setError(null);
    window.location.href = userapi.auth0AuthorizeUrl(provider);
  };

  const handleWalletAuth = async () => {
    const ok = await connectWallet();
    if (ok) navigate('/dashboard');
  };

  const brokerBadge =
    brokerState === 'ready'
      ? { tone: 'ok' as const, label: 'Auth0 Ready' }
      : brokerState === 'unconfigured'
        ? { tone: 'warn' as const, label: 'Auth0 Env Unset' }
        : brokerState === 'offline'
          ? { tone: 'err' as const, label: 'UserAPI Offline' }
          : { tone: 'muted' as const, label: 'Checking Broker…' };

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)', display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 28px', borderBottom: '1px solid var(--border)', background: 'var(--bg-raise)' }}>
        <Link to="/" className="ic-btn-quiet"><ArrowLeft size={14} /> Back</Link>
        <div className="ic-row">
          <Pill tone={brokerBadge.tone}>{brokerBadge.label}</Pill>
          <span className="mono ic-tiny ic-muted">AUTH0 PKCE · HTTPONLY SESSION</span>
        </div>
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

          {error ? (
            <div className="ic-banner ic-banner-err" style={{ marginBottom: 0 }}>{error}</div>
          ) : null}

          {loading ? (
            <div className="ic-small ic-muted">Verifying Auth0 HttpOnly session cookie…</div>
          ) : null}

          <div className="ic-stack">
            <button type="button" className="ic-btn" disabled={loading} onClick={() => handleAuth0('google')} style={{ justifyContent: 'center', padding: 9 }}>
              Continue with Google
            </button>
            <button type="button" className="ic-btn" disabled={loading} onClick={() => handleAuth0('github')} style={{ justifyContent: 'center', padding: 9 }}>
              Continue with GitHub
            </button>
            <button type="button" className="ic-btn ic-btn-primary" disabled={loading} onClick={() => handleAuth0('auth0')} style={{ justifyContent: 'center', padding: 9 }}>
              Continue with Email (Auth0)
            </button>
            <button type="button" className="ic-btn" disabled={loading} onClick={handleWalletAuth} style={{ justifyContent: 'center', padding: 9 }}>
              <Wallet size={14} /> Continue with Browser Wallet (Base Sepolia)
            </button>
          </div>

          <div className="ic-tiny ic-faint">
            Sessions are stored in HttpOnly cookies via <span className="mono">{USERAPI_URL}</span>. No passwords or tokens are held in browser storage.
          </div>
        </div>
      </main>
    </div>
  );
}
