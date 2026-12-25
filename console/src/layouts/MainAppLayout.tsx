import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BookOpen,
  Brain,
  FileCheck2,
  LayoutDashboard,
  Lock,
  Menu,
  Pause,
  Play,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useFleet } from '../context/FleetContext';
import { useDashboard } from '../context/DashboardContext';
import { CommandPalette, type PaletteRoute } from '../components/CommandPalette';
import { Pill, SubjectInspectorDrawer, UpstreamPill, type UnifiedAgent } from '../components/v07/OntologyPrimitives';
import { isLoopbackUserApi, systemSnapshotApi, type SystemSnapshot } from '../services/systemSnapshot';
import { shortId } from '../ontology/v07';

const NAV_GROUPS = [
  {
    title: 'Protocol Core',
    items: [
      { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
      { to: '/identity', label: 'Subjects & Identity', icon: Users },
      { to: '/intelligence', label: 'AIS & Control Zones', icon: Activity },
      { to: '/gate', label: 'BCC Gate & Policies', icon: Lock },
      { to: '/evidence', label: 'Provenance & Chain', icon: FileCheck2 },
    ],
  },
  {
    title: 'Ecosystem Snapshots',
    items: [
      { to: '/shield', label: 'Shield Snapshot', icon: Shield },
      { to: '/cortex', label: 'Cortex Snapshot', icon: Brain },
    ],
  },
  {
    title: 'System',
    items: [
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/wiki', label: 'Wiki', icon: BookOpen },
    ],
  },
];

const ALL_ROUTES: PaletteRoute[] = NAV_GROUPS.flatMap(g =>
  g.items.map(i => ({ path: i.to, label: i.label, section: g.title })),
);

export default function MainAppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const fleet = useFleet();
  const dashboard = useDashboard();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [inspectAgent, setInspectAgent] = useState<UnifiedAgent | null>(null);
  const [snapshot, setSnapshot] = useState<SystemSnapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(() => isLoopbackUserApi());
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const loadSnapshot = useCallback(async (force = false) => {
    setRefreshing(true);
    try {
      const data = await systemSnapshotApi.getSystemSnapshot(force, fleet.selectedTenant || undefined);
      setSnapshot(data);
      setLastUpdated(new Date().toLocaleTimeString([], { hour12: false }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'UserAPI proxy unreachable';
      setSnapshot({
        ontology_version: '0.7.0',
        generated_at: new Date().toISOString(),
        oracle: { upstream_url: 'https://integrity-oracle.onrender.com', state: 'offline', ok: false, detail: `UserAPI proxy unreachable: ${msg}` },
        bcc: { upstream_url: 'https://bcc-middleware.onrender.com', state: 'offline', ok: false, detail: `UserAPI proxy unreachable: ${msg}` },
        shield: { upstream_url: 'https://xibalba-shield.onrender.com', state: 'offline', ok: false, auth_state: 'unavailable', detail: `UserAPI proxy unreachable: ${msg}` },
        cortex: { upstream_url: 'https://cortex-managed-pilot.onrender.com', state: 'offline', ok: false, auth_state: 'unavailable', detail: `UserAPI proxy unreachable: ${msg}` },
      });
    } finally {
      setRefreshing(false);
    }
  }, [fleet.selectedTenant]);

  useEffect(() => {
    loadSnapshot(false);
  }, [loadSnapshot]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadSnapshot(false);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadSnapshot]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(v => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currentMeta = ALL_ROUTES.find(r => location.pathname.startsWith(r.path)) || ALL_ROUTES[0];
  const fleetAgents = fleet.agents as unknown as UnifiedAgent[];

  const handleGlobalRefresh = () => {
    fleet.refresh();
    loadSnapshot(true);
  };

  const handleConnectWallet = async () => {
    try {
      if (typeof dashboard.connectWallet === 'function') {
        await dashboard.connectWallet();
      } else if ((window as unknown as { ethereum?: { request: (a: { method: string }) => Promise<string[]> } }).ethereum) {
        await (window as unknown as { ethereum: { request: (a: { method: string }) => Promise<string[]> } }).ethereum.request({ method: 'eth_requestAccounts' });
      }
    } catch { /* user rejected */ }
  };

  return (
    <div className="ic-shell">
      <div className={`ic-backdrop ${mobileOpen ? 'open' : ''}`} onClick={() => setMobileOpen(false)} role="presentation" />
      <aside className={`ic-rail ${mobileOpen ? 'open' : ''}`} aria-label="Primary Navigation">
        <div className="ic-brand">
          <div className="ic-mark">I</div>
          <div>
            <div className="ic-brand-title">Integrity Console</div>
            <div className="ic-brand-sub">PROTOCOL v0.7.0</div>
          </div>
          <button type="button" className="ic-btn-quiet ic-mobile-btn" style={{ marginLeft: 'auto' }} onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={16} />
          </button>
        </div>

        {NAV_GROUPS.map(group => (
          <div key={group.title}>
            <div className="ic-nav-section">{group.title}</div>
            {group.items.map(item => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `ic-nav-link ${isActive ? 'active' : ''}`}
                  onClick={() => setMobileOpen(false)}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                  {item.to === '/identity' ? (
                    <span className="mono ic-tiny ic-faint" style={{ marginLeft: 'auto' }}>{fleet.real.length}</span>
                  ) : null}
                </NavLink>
              );
            })}
          </div>
        ))}

        <div className="ic-rail-foot">
          <div className="ic-row" style={{ justifyContent: 'space-between' }}>
            <span className="mono ic-tiny ic-faint">ONTOLOGY</span>
            <Pill tone="accent">v0.7.0</Pill>
          </div>
          {isLoopbackUserApi() ? (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="mono ic-tiny ic-faint">SHIELD TENANT</span>
              <select
                className="ic-select mono"
                style={{ width: '100%', fontSize: 11, padding: '4px 6px' }}
                value={fleet.selectedTenant || fleet.tenantId || 'tenant-a'}
                onChange={(e) => fleet.setSelectedTenant(e.target.value)}
                aria-label="Switch local Shield tenant"
              >
                {fleet.availableTenants.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
          ) : (
            <div className="mono ic-tiny ic-faint" style={{ wordBreak: 'break-all' }}>
              tenant: {fleet.tenantId || 'not scoped'}
            </div>
          )}
          {lastUpdated ? (
            <div className="mono ic-tiny ic-faint">synced {lastUpdated}</div>
          ) : null}
        </div>
      </aside>

      <div className="ic-main">
        <header className="ic-topbar">
          <button type="button" className="ic-btn-quiet ic-mobile-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu size={17} />
          </button>
          <h1>{currentMeta.label}</h1>
          <div style={{ flex: 1 }} />
          <div className="ic-row">
            <UpstreamPill
              label="Oracle"
              state={snapshot?.oracle?.state || 'unknown'}
              latencyMs={snapshot?.oracle?.latency_ms}
              title={`Oracle (${snapshot?.oracle?.source_target === 'local_fallback' ? 'Local Live' : 'Render'}): ${snapshot?.oracle?.detail || snapshot?.oracle?.state || 'unknown'}`}
            />
            <UpstreamPill
              label="BCC"
              state={snapshot?.bcc?.state || 'unknown'}
              latencyMs={snapshot?.bcc?.latency_ms}
              title={`BCC (${snapshot?.bcc?.source_target === 'local_fallback' ? 'Local Live :8000' : 'Render'}): ${snapshot?.bcc?.detail || snapshot?.bcc?.state || 'unknown'}`}
            />
            <UpstreamPill
              label="Shield"
              state={snapshot?.shield?.state || 'unknown'}
              latencyMs={snapshot?.shield?.latency_ms}
              title={`Shield (${snapshot?.shield?.source_target === 'local_fallback' ? 'Local Live :8435' : 'Render'}): ${snapshot?.shield?.detail || snapshot?.shield?.state || 'unknown'}`}
            />
            <UpstreamPill
              label="Cortex"
              state={snapshot?.cortex?.state || 'unknown'}
              latencyMs={snapshot?.cortex?.latency_ms}
              title={`Cortex (${snapshot?.cortex?.source_target === 'local_fallback' ? 'Local Live :10055' : 'Render'}): ${snapshot?.cortex?.detail || snapshot?.cortex?.state || 'unknown'}`}
            />

            <button
              type="button"
              className={`ic-btn ic-btn-sm ${autoRefresh ? 'ic-btn-primary' : ''}`}
              onClick={() => setAutoRefresh(v => !v)}
              title="Toggle 15s live telemetry polling (pauses when tab is hidden)"
              aria-pressed={autoRefresh}
            >
              {autoRefresh ? <Pause size={12} /> : <Play size={12} />}
              {autoRefresh ? 'Live' : 'Paused'}
            </button>

            <button type="button" className="ic-btn ic-btn-sm" onClick={() => setCmdOpen(true)}>
              <Search size={13} /> Search <span className="ic-faint mono">⌘K</span>
            </button>

            <button type="button" className="ic-btn ic-btn-sm" onClick={handleGlobalRefresh} disabled={refreshing} aria-label="Refresh all live services">
              <RefreshCw size={13} />
            </button>

            {dashboard.walletAddress ? (
              <Pill tone="ok" title={dashboard.walletAddress}>
                <Wallet size={12} /> {shortId(dashboard.walletAddress, 6, 4)}
              </Pill>
            ) : (
              <button type="button" className="ic-btn ic-btn-sm" onClick={handleConnectWallet}>
                <Wallet size={13} /> Connect Wallet
              </button>
            )}
          </div>
        </header>

        <main className="ic-scroll">
          <Outlet context={{ snapshot, refreshSnapshot: loadSnapshot, inspectAgent: setInspectAgent }} />
        </main>
      </div>

      <SubjectInspectorDrawer agent={inspectAgent} onClose={() => setInspectAgent(null)} />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        routes={ALL_ROUTES}
        agents={fleetAgents}
        onNavigate={(p) => navigate(p)}
        onSelectAgent={setInspectAgent}
      />
    </div>
  );
}
