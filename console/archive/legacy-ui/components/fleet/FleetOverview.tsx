import React from 'react';
import { CheckCircle2, Copy, ExternalLink, Shield, Sparkles } from 'lucide-react';
import { useFleet } from '../../context/FleetContext';
import type { Agent } from '../../context/DashboardContext';
import type { DeviceAgentStatus } from '../../services/deviceAgents';

const short = (value?: string | null, start = 12, end = 8) => {
  if (!value) return 'Unavailable';
  if (value.length <= start + end + 1) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
};

export function agentFromFleet(agent: DeviceAgentStatus): Agent {
  // No Cortex namespace is invented here: the projection knows identity and
  // placement, not a memory store. namespace_state 'unavailable' is the honest
  // value until a Cortex roster row with the same DID is matched.
  return {
    id: agent.id,
    eth_address: agent.id,
    controller: agent.ethAddress ?? null,
    name: agent.name,
    alias: agent.handle || null,
    verification_tier: agent.verificationTier ?? 0,
    namespace_state: 'unavailable',
  };
}

function FleetCard({
  agent,
  selected,
  onSelect,
}: {
  agent: DeviceAgentStatus;
  selected: boolean;
  onSelect: (agent: DeviceAgentStatus) => void;
}) {
  const [copied, setCopied] = React.useState(false);
  const handle = agent.handle || short(agent.id, 10, 6);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(agent.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard is best-effort
    }
  };

  return (
    <div
      style={{
        background: selected ? 'rgba(0, 229, 255, 0.06)' : 'rgba(15, 23, 42, 0.6)',
        border: selected ? '1px solid #00e5ff' : '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: 0,
        padding: '0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.6rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
          <div style={{
            width: 30, height: 30, borderRadius: 0, flexShrink: 0,
            background: agent.deploymentScope === 'SharedCloud'
              ? 'linear-gradient(135deg, #06b6d4, #0284c7)'
              : agent.deploymentScope === 'DedicatedLocal'
                ? 'linear-gradient(135deg, #10b981, #059669)'
                : 'linear-gradient(135deg, #6366f1, #4f46e5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: '#fff', fontWeight: 800, fontSize: '0.9rem',
          }}>
            {handle.slice(0, 2).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <strong style={{ fontSize: '1rem', color: '#f8fafc', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {handle}
            </strong>
            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{agent.name}</span>
            {agent.instanceLabel && (
              <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>{agent.instanceLabel}</span>
            )}
          </div>
        </div>
        <span style={{
          fontSize: '0.7rem', fontWeight: 700, padding: '0.15rem 0.45rem', borderRadius: 0,
          background: agent.registrationStatus === 'registered' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(245, 158, 11, 0.12)',
          color: agent.registrationStatus === 'registered' ? '#34d399' : '#fbbf24',
        }}>
          {agent.registrationStatus}
        </span>
      </div>

      <div style={{
        background: 'rgba(0, 0, 0, 0.3)', padding: '0.65rem 0.8rem',
        display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.78rem',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: '#64748b' }}>DID:</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
            <code style={{ color: '#38bdf8', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {short(agent.id, 12, 8)}
            </code>
            <button onClick={copy} title="Copy DID" style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0 }}>
              <Copy size={13} color={copied ? '#34d399' : '#64748b'} />
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>Placement:</span>
          <span style={{ color: '#f8fafc', fontWeight: 600 }}>{agent.deploymentScope}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>DID class:</span>
          <span style={{ color: agent.didClass === 'DidClassSubject' ? '#34d399' : agent.didClass === 'DidClassKey' ? '#fbbf24' : '#cbd5e1' }}>
            {agent.didClass === 'DidClassSubject'
              ? 'DidClassSubject (durable)'
              : agent.didClass === 'DidClassKey'
                ? 'DidClassKey (non-rotatable)'
                : 'not reported'}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: '#64748b' }}>ERC-8004:</span>
          {agent.erc8004Identities.length === 0 ? (
            <span style={{ color: '#64748b' }}>none bound</span>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', justifyContent: 'flex-end' }}>
              {agent.erc8004Identities.map(cred => {
                const color = cred.binding_state === 'BindingVerified' ? '#34d399' : cred.binding_state === 'BindingRevoked' ? '#fda4af' : '#fbbf24';
                return (
                  <a
                    key={`${cred.registry}:${cred.chain_id}:${cred.token_id}`}
                    href={cred.chain_id === 84532 ? `https://sepolia.basescan.org/token/${cred.registry}?a=${cred.token_id}` : undefined}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontFamily: 'monospace', fontSize: '0.72rem', color, textDecoration: 'none', border: `1px solid ${color}55`, padding: '0.05rem 0.35rem' }}
                    title={`${cred.registry} · custody: ${cred.nft_owner || 'not reported'}`}
                  >
                    #{cred.token_id} · c{cred.chain_id} · {cred.binding_state.replace('Binding', '')}
                  </a>
                );
              })}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>Liveness:</span>
          <span style={{ color: agent.livenessState ? '#cbd5e1' : '#64748b' }}>
            {agent.livenessState || 'unknown (no telemetry)'}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>Runtime:</span>
          <span style={{ color: '#cbd5e1', textAlign: 'right', maxWidth: '65%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{agent.runtime}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>Oracle:</span>
          <span style={{ color: agent.oracleRegistered ? '#34d399' : '#94a3b8' }}>
            {agent.oracleRegistered ? 'registered' : 'not reported'}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>Tier:</span>
          <span style={{ color: '#f8fafc' }}>
            {agent.verificationTier == null ? 'not reported' : `Tier ${agent.verificationTier} (Oracle)`}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span style={{ color: '#64748b', flexShrink: 0 }}>Evidence:</span>
          <span style={{ color: '#a78bfa', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {agent.assertedBy || (agent.sources.length ? agent.sources.join(', ') : 'source not reported')}
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: '#64748b' }}>Last seen:</span>
          <span style={{ color: '#cbd5e1' }}>{agent.lastSeen ? new Date(agent.lastSeen).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'no telemetry observed'}</span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
        <button
          onClick={() => onSelect(agent)}
          style={{
            flex: 1, padding: '0.5rem', borderRadius: 0,
            background: selected ? 'rgba(0, 229, 255, 0.18)' : 'rgba(255, 255, 255, 0.05)',
            color: selected ? '#00e5ff' : '#f8fafc', fontWeight: 600, fontSize: '0.8rem',
            border: selected ? '1px solid #00e5ff' : '1px solid rgba(255, 255, 255, 0.1)',
            cursor: 'pointer',
          }}
        >
          {selected ? 'Active Scope' : 'Select Agent'}
        </button>
        {agent.ethAddress && (
          <a
            href={`https://sepolia.basescan.org/address/${agent.ethAddress}`}
            target="_blank"
            rel="noreferrer"
            style={{
              padding: '0.5rem 0.7rem', borderRadius: 0, textDecoration: 'none',
              background: 'rgba(255, 255, 255, 0.04)', color: '#94a3b8',
              border: '1px solid rgba(255, 255, 255, 0.08)', display: 'flex', alignItems: 'center',
            }}
            title="Open controller wallet"
          >
            <ExternalLink size={14} />
          </a>
        )}
      </div>
    </div>
  );
}

export function FleetOverview({
  selectedAgent,
  onSelectAgent,
}: {
  selectedAgent: Agent | null;
  onSelectAgent: (agent: Agent) => void;
}) {
  const { real, synthetic, tenantId, ontologyVersion, loading, error } = useFleet();
  const verifiedPassports = real.filter(a => a.erc8004Identities.some(c => c.binding_state === 'BindingVerified')).length;
  const subjectCount = real.filter(a => a.didClass === 'DidClassSubject').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Sparkles size={18} color="#00e5ff" /> Account Fleet
            <span style={{ fontSize: '0.68rem', fontFamily: 'monospace', padding: '0.15rem 0.45rem', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(56,189,248,0.08)' }}>
              ONTOLOGY v{ontologyVersion || '0.8.0'}
            </span>
            {tenantId && (
              <span style={{ fontSize: '0.68rem', fontFamily: 'monospace', padding: '0.15rem 0.45rem', color: '#34d399', border: '1px solid rgba(52,211,153,0.35)', background: 'rgba(52,211,153,0.08)' }}>
                {tenantId}
              </span>
            )}
          </h2>
          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.25rem 0 0 0' }}>
            Projected from Shield enrollment and ontology fleet memberships for this tenant, enriched from the Oracle by DID.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.75rem', color: '#34d399', background: 'rgba(52, 211, 153, 0.1)', padding: '0.25rem 0.6rem' }}>
            {loading ? '…' : `${subjectCount} DidClassSubject`}
          </span>
          <span style={{ fontSize: '0.75rem', color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '0.25rem 0.6rem' }}>
            {loading ? '…' : `${verifiedPassports}/${real.length} ERC-8004 Verified`}
          </span>
          <span style={{ fontSize: '0.75rem', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.1)', padding: '0.25rem 0.6rem' }}>
            {loading ? 'loading…' : `${real.length} agents`}
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" style={{ border: '1px solid rgba(244, 63, 94, 0.4)', background: 'rgba(244, 63, 94, 0.08)', padding: '0.9rem 1rem', color: '#fda4af', fontSize: '0.85rem' }}>
          Fleet projection unavailable: {error}
        </div>
      )}
      {!error && loading && !real.length && (
        <div style={{ border: '1px solid rgba(255, 255, 255, 0.08)', padding: '0.9rem 1rem', color: '#94a3b8', fontSize: '0.85rem' }}>
          Loading the account fleet…
        </div>
      )}
      {!error && !loading && real.length === 0 && (
        <div style={{ border: '1px solid rgba(255, 255, 255, 0.08)', padding: '0.9rem 1rem', color: '#94a3b8', fontSize: '0.85rem' }}>
          No agents are associated with this account yet. Enroll a device, or add a fleet membership for this tenant.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '0.85rem' }}>
        {real.map(agent => (
          <FleetCard
            key={agent.id}
            agent={agent}
            selected={selectedAgent?.id === agent.id}
            onSelect={a => onSelectAgent(agentFromFleet(a))}
          />
        ))}
      </div>

      {synthetic.length > 0 && (
        <details style={{ border: '1px solid rgba(255, 255, 255, 0.08)', padding: '0.75rem 1rem' }}>
          <summary style={{ cursor: 'pointer', color: '#94a3b8', fontSize: '0.82rem' }}>
            Demo personas ({synthetic.length}) — synthetic, not part of your fleet
          </summary>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.6rem' }}>
            {synthetic.map(agent => (
              <span key={agent.id} style={{ fontSize: '0.72rem', color: '#64748b', border: '1px dashed rgba(255,255,255,0.12)', padding: '0.2rem 0.5rem' }}>
                {agent.handle || short(agent.id, 8, 6)} · {agent.id}
              </span>
            ))}
          </div>
        </details>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: '#64748b' }}>
        <Shield size={13} color="#34d399" />
        A shared cloud agent holds one membership per tenant it serves; a dedicated local runs on exactly one endpoint.
        <CheckCircle2 size={13} color="#34d399" />
      </div>
    </div>
  );
}
