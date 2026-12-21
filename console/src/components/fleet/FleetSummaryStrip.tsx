import { useFleet } from '../../context/FleetContext';

const short = (value: string, start = 12, end = 6) =>
  value.length <= start + end + 1 ? value : `${value.slice(0, start)}…${value.slice(-end)}`;

/**
 * Compact fleet strip for the dashboard.
 *
 * Reads the same projection as the identity hub and the Shield roster, so the
 * dashboard cannot drift to a different set of DIDs than the pages it links to.
 */
export function FleetSummaryStrip() {
  const { real, loading, error } = useFleet();

  if (error) {
    return (
      <div style={{ border: '1px solid rgba(244, 63, 94, 0.35)', background: 'rgba(244, 63, 94, 0.08)', padding: '12px 14px', color: '#fda4af', fontSize: '0.8rem' }}>
        Fleet projection unavailable: {error}
      </div>
    );
  }

  if (loading && real.length === 0) {
    return (
      <div style={{ border: '1px solid rgba(255, 255, 255, 0.08)', padding: '12px 14px', color: '#94a3b8', fontSize: '0.8rem' }}>
        Loading the account fleet…
      </div>
    );
  }

  if (real.length === 0) {
    return (
      <div style={{ border: '1px solid rgba(255, 255, 255, 0.08)', padding: '12px 14px', color: '#94a3b8', fontSize: '0.8rem' }}>
        No agents are associated with this account yet.
      </div>
    );
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
      {real.map(agent => (
        <div
          key={agent.id}
          style={{
            background: 'rgba(30, 41, 59, 0.5)',
            border: agent.deploymentScope === 'DedicatedLocal'
              ? '1px solid rgba(16, 185, 129, 0.25)'
              : '1px solid rgba(59, 130, 246, 0.2)',
            borderRadius: 0,
            padding: '14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.65rem', fontWeight: 800, color: agent.deploymentScope === 'DedicatedLocal' ? '#34d399' : '#60a5fa', letterSpacing: '0.05em' }}>
              {agent.deploymentScope.toUpperCase()}
            </span>
            <span style={{ width: '8px', height: '8px', borderRadius: 0, background: agent.registrationStatus === 'registered' ? '#22c55e' : '#f59e0b' }} />
          </div>
          <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#f8fafc' }}>{agent.handle || short(agent.id, 10, 4)}</div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginBottom: '8px' }}>{agent.name}</div>
          <div style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace' }}>
            {short(agent.id)}
          </div>
        </div>
      ))}
    </div>
  );
}
