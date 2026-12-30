import { RefreshCw } from 'lucide-react';
import { useFleet } from '../../context/FleetContext';
import { ViewToggle, useViewMode } from '../ui/ViewToggle';

const short = (value: string, start = 14, end = 8) =>
  value.length <= start + end + 1 ? value : `${value.slice(0, start)}…${value.slice(-end)}`;

/**
 * Evidence view of the same projection the roster and the overview render.
 *
 * No separate roster: each row is a membership with the source that asserted
 * it, so "why is this agent here?" is answerable without opening a database.
 */
export function FleetEvidenceTable() {
  const { agents, loading, error, refresh } = useFleet();
  const [viewMode, setViewMode] = useViewMode('fleet-evidence', 'list');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>
          Fleet projection for this account ({loading ? 'loading…' : `${agents.length} memberships`})
        </span>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <ViewToggle mode={viewMode} onChange={setViewMode} label="Fleet evidence" />
        <button
          onClick={refresh}
          style={{
            display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.35rem 0.7rem',
            background: 'rgba(255, 255, 255, 0.04)', border: '1px solid rgba(255, 255, 255, 0.1)',
            color: '#94a3b8', fontSize: '0.8rem', cursor: 'pointer',
          }}
        >
          <RefreshCw size={13} /> Refresh
        </button>
        </div>
      </div>

      {error && (
        <div role="alert" style={{ border: '1px solid rgba(244, 63, 94, 0.4)', background: 'rgba(244, 63, 94, 0.08)', padding: '0.9rem 1rem', color: '#fda4af', fontSize: '0.85rem' }}>
          Fleet projection unavailable: {error}
        </div>
      )}

      {!error && viewMode === 'cards' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
          {agents.map(agent => (
            <div key={agent.id} style={{ border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(15,23,42,0.6)', padding: '1rem', fontSize: '0.8rem', color: '#cbd5e1' }}>
              <div style={{ color: '#f8fafc', fontWeight: 700, fontFamily: 'monospace' }}>{agent.handle || agent.name}{agent.synthetic && <span style={{ color: '#fbbf24' }}> · SYNTHETIC</span>}</div>
              <div style={{ color: '#38bdf8', fontFamily: 'monospace', fontSize: '0.72rem', margin: '0.35rem 0' }} title={agent.id}>{short(agent.id)}</div>
              <div>Placement: {agent.deploymentScope} · {agent.didClass || 'DID class not reported'}</div>
              <div>Passport: {agent.erc8004Identities.length ? agent.erc8004Identities.map(c => `#${c.token_id} (${c.binding_state.replace('Binding', '')})`).join(', ') : 'none'}</div>
              <div>Custody: {agent.passportOwner ? `custodian ${agent.passportOwner.slice(0,6)}…${agent.passportOwner.slice(-4)}` : agent.agentWallet ? `wallet ${agent.agentWallet.slice(0,6)}…${agent.agentWallet.slice(-4)}` : 'not reported'}</div>
              <div>Registration: {agent.registrationStatus} · oracle {agent.oracleRegistered ? 'registered' : 'not reported'}</div>
              <div>Liveness: {agent.livenessState || 'unknown'} · Evidence: {agent.assertedBy || agent.sources.join(', ') || 'not reported'}</div>
            </div>
          ))}
          {!loading && agents.length === 0 && <div style={{ color: '#94a3b8' }}>No memberships projected for this account.</div>}
        </div>
      )}
      {!error && viewMode === 'list' && (
        <div style={{ overflowX: 'auto', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#64748b', textTransform: 'uppercase', fontSize: '0.68rem', letterSpacing: '0.05em' }}>
                <th style={{ padding: '0.6rem 0.75rem' }}>Agent</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>DID</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>Placement</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>DID class</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>ERC-8004 Passport</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>Registration</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>Liveness</th>
                <th style={{ padding: '0.6rem 0.75rem' }}>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {agents.map(agent => (
                <tr key={agent.id} style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)', color: '#cbd5e1' }}>
                  <td style={{ padding: '0.55rem 0.75rem' }}>
                    <div style={{ color: '#f8fafc', fontWeight: 600 }}>{agent.handle || short(agent.id, 10, 6)}</div>
                    <div style={{ color: '#64748b', fontSize: '0.72rem' }}>
                      {agent.name}
                      {agent.synthetic && <span style={{ marginLeft: '0.4rem', color: '#fbbf24' }}>· SYNTHETIC</span>}
                    </div>
                  </td>
                  <td style={{ padding: '0.55rem 0.75rem', fontFamily: 'monospace', color: '#38bdf8' }} title={agent.id}>
                    {short(agent.id)}
                  </td>
                  <td style={{ padding: '0.55rem 0.75rem' }}>{agent.deploymentScope}</td>
                  <td style={{ padding: '0.55rem 0.75rem' }}>
                    {agent.didClass === 'DidClassSubject' ? 'DidClassSubject' : agent.didClass === 'DidClassKey' ? 'DidClassKey' : 'not reported'}
                  </td>
                  <td style={{ padding: '0.55rem 0.75rem', fontFamily: 'monospace', fontSize: '0.72rem' }}>
                    {agent.erc8004Identities.length === 0 ? (
                      <span style={{ color: '#64748b' }}>none</span>
                    ) : agent.erc8004Identities.map(c => {
                      const color = c.binding_state === 'BindingVerified' ? '#34d399' : c.binding_state === 'BindingRevoked' ? '#fda4af' : '#fbbf24';
                      return (
                        <div key={`${c.registry}:${c.chain_id}:${c.token_id}`} style={{ color }}>
                          #{c.token_id} · c{c.chain_id} ({c.binding_state.replace('Binding', '')})
                        </div>
                      );
                    })}
                  </td>
                  <td style={{ padding: '0.55rem 0.75rem' }}>
                    {agent.registrationStatus}
                    <div style={{ color: agent.oracleRegistered ? '#34d399' : '#64748b', fontSize: '0.7rem' }}>
                      oracle: {agent.oracleRegistered ? 'registered' : 'not reported'}
                    </div>
                  </td>
                  <td style={{ padding: '0.55rem 0.75rem', color: agent.livenessState ? '#cbd5e1' : '#64748b' }}>
                    {agent.livenessState || 'unknown'}
                  </td>
                  <td style={{ padding: '0.55rem 0.75rem', color: '#a78bfa' }}>
                    {agent.assertedBy || (agent.sources.length ? agent.sources.join(', ') : 'not reported')}
                  </td>
                </tr>
              ))}
              {!loading && agents.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ padding: '1rem 0.75rem', color: '#94a3b8' }}>
                    No memberships projected for this account.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
