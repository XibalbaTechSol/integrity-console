import React, { useState, useEffect } from 'react';
import { 
  Laptop, 
  Terminal, 
  ShieldCheck, 
  Key, 
  Copy, 
  Check, 
  ExternalLink, 
  Coins, 
  History, 
  RefreshCw, 
  HardDrive,
  Cpu,
  Activity,
  Wifi
} from 'lucide-react';
import { fetchFleetProjection, DeviceAgentStatus } from '../../services/deviceAgents';
import { ViewToggle, useViewMode } from './ViewToggle';
import { shieldTelemetry, ShieldResourcesSnapshot, ShieldDaemonProbe } from '../../services/shieldTelemetry';

interface DeviceAgentsRosterProps {
  onStakeAgent?: (agent: DeviceAgentStatus) => void;
  onViewAnchors?: (agentId: string) => void;
}


const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Custody, stated without contradiction: an ERC-8004 passport is held by a
 * cryptographic account (its NFT owner/custodian), which may differ from the
 * agent's own wallet and from the Oracle controller. Show each reported role;
 * never claim "no wallet" beside a verified passport.
 */
const CustodyPanel: React.FC<{ agent: DeviceAgentStatus }> = ({ agent }) => {
  const rows: Array<[string, string | undefined]> = [
    ['Agent wallet', agent.agentWallet],
    ['Passport custodian', agent.passportOwner],
    ['Controller', agent.controller],
  ];
  const seen = new Set<string>();
  const shown = rows.filter(([, addr]) => {
    if (!addr || seen.has(addr.toLowerCase())) return false;
    seen.add(addr.toLowerCase());
    return true;
  });
  const hasPassport = agent.erc8004Identities.length > 0;
  if (shown.length === 0) {
    return (
      <span className="text-[#64748B]">
        {hasPassport
          ? 'Passport on chain — custodian address not reported by projection'
          : 'No on-chain account reported'}
      </span>
    );
  }
  return (
    <div className="space-y-0.5">
      {shown.map(([label, addr]) => (
        <a key={label} href={`https://sepolia.basescan.org/address/${addr}`} target="_blank" rel="noreferrer"
           className="flex items-center gap-1.5 text-[#94A3B8] hover:text-[#4A9EFF] transition-colors" title={addr}>
          <span className="text-[#64748B] w-32 shrink-0">{label}:</span>
          <span className="text-white">{shortAddr(addr!)}</span>
          <ExternalLink className="w-3 h-3 text-[#64748B]" />
        </a>
      ))}
      {hasPassport && !agent.agentWallet && (
        <div className="text-[10px] text-[#64748B]">No separate agent wallet reported — passport held by custodian above.</div>
      )}
    </div>
  );
};

export const DeviceAgentsRoster: React.FC<DeviceAgentsRosterProps> = ({
  onStakeAgent,
  onViewAnchors
}) => {
  const [agents, setAgents] = useState<DeviceAgentStatus[]>([]);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [ontologyVersion, setOntologyVersion] = useState<string>('0.7.0');
  const [loadError, setLoadError] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filterHarness, setFilterHarness] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [liveResources, setLiveResources] = useState<ShieldResourcesSnapshot | null>(null);
  const [daemonProbe, setDaemonProbe] = useState<ShieldDaemonProbe | null>(null);
  const [viewMode, setViewMode] = useViewMode('device-agents', 'cards');

  useEffect(() => {
    // Initial probe
    shieldTelemetry.probe().then(probe => {
      setDaemonProbe(probe);
    });

    // Subscribe to live telemetry stream (every 2.5s)
    const unsubscribe = shieldTelemetry.subscribeResources(snap => {
      setLiveResources(snap);
    }, undefined, 2500);

    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchFleetProjection()
      .then(proj => {
        if (!cancelled) {
          setAgents(proj.agents);
          setTenantId(proj.tenantId);
          setOntologyVersion(proj.ontologyVersion || '0.7.0');
          setLoadError('');
        }
      })
      .catch(err => {
        if (!cancelled) setLoadError(String(err?.message || err));
      });
    return () => { cancelled = true; };
  }, []);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    shieldTelemetry.probe().then(probe => setDaemonProbe(probe));
    shieldTelemetry.getResources().then(res => {
      if (res) setLiveResources(res);
    }).catch(() => undefined);
    fetchFleetProjection()
      .then(proj => {
        setAgents(proj.agents);
        setTenantId(proj.tenantId);
        setOntologyVersion(proj.ontologyVersion || '0.7.0');
        setLoadError('');
      })
      .catch(err => setLoadError(String(err?.message || err)))
      .finally(() => setIsRefreshing(false));
  };

  const filteredAgents = agents.filter(a => {
    if (filterHarness === 'all') return true;
    return a.deploymentScope === filterHarness;
  });

  return (
    <div className="space-y-4">
      {/* Top Bar Summary & Filter */}
      <div className="bg-[#121820] border border-[#232F3E] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-[#1A2330] border border-[#2D3D52] flex items-center justify-center text-[#4A9EFF]">
            <Laptop className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-semibold text-white tracking-wide uppercase font-mono">
                Account Fleet Roster
              </h2>
              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#1E293B] text-[#94A3B8] border border-[#334155]">
                {filteredAgents.length} AGENTS
              </span>
              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#0E2233] text-[#38BDF8] border border-[#0284C7]/50">
                ONTOLOGY v{ontologyVersion}
              </span>
              {tenantId && (
                <span className="px-1.5 py-0.5 text-[10px] font-mono bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                  {tenantId}
                </span>
              )}
            </div>
            <p className="text-xs text-[#94A3B8]">
              Agents associated with this account via Shield device enrollment and fleet memberships, enriched from the Oracle by DID. Shared cloud agents serve every enrolled tenant; dedicated locals run on one endpoint.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {liveResources && (
            <div className="hidden sm:flex items-center space-x-2 px-2.5 py-1 bg-[#0A0E13] border border-[#1E2836] font-mono text-xs">
              <span className="flex items-center space-x-1 text-[#10B981]">
                <Activity className="w-3.5 h-3.5 animate-pulse" />
                <span className="text-[10px] font-bold">SHIELD LIVE:</span>
              </span>
              <span className="text-[#94A3B8]">
                CPU <strong className="text-white">{liveResources.current.cpu_pct.toFixed(1)}%</strong>
              </span>
              <span className="text-[#334155]">|</span>
              <span className="text-[#94A3B8]">
                RAM <strong className="text-white">{liveResources.current.ram_pct.toFixed(1)}%</strong>
              </span>
              <span className="text-[#334155]">|</span>
              <span className="text-[#94A3B8]">
                ESTAB <strong className="text-[#4A9EFF]">{liveResources.current.tcp_established}</strong>
              </span>
            </div>
          )}

          <div className="flex border border-[#2D3D52] text-xs font-mono">
            <button
              onClick={() => setFilterHarness('all')}
              className={`px-2.5 py-1.5 transition-colors ${
                filterHarness === 'all' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              ALL
            </button>
            <button
              onClick={() => setFilterHarness('SharedCloud')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'SharedCloud' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              SHARED
            </button>
            <button
              onClick={() => setFilterHarness('DedicatedLocal')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'DedicatedLocal' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              DEDICATED
            </button>
            <button
              onClick={() => setFilterHarness('TenantSoftware')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'TenantSoftware' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              TENANT
            </button>
          </div>

          <ViewToggle mode={viewMode} onChange={setViewMode} label="Device agents" />
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="p-1.5 bg-[#1A2330] border border-[#2D3D52] text-[#94A3B8] hover:text-white hover:border-[#4A9EFF] transition-colors"
            title="Scan Device Harnesses"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#4A9EFF]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Agents Grid */}
      {loadError && (
        <div className="bg-[#121820] border border-[#232F3E] p-4 text-sm font-mono text-rose-300" role="alert">
          Account fleet unavailable: {loadError}
        </div>
      )}
      {!loadError && agents.length === 0 && (
        <div className="bg-[#121820] border border-[#232F3E] p-4 text-sm font-mono text-[#94A3B8]">
          No agents are associated with this account yet. Enroll a device (its bound agent appears here automatically) or add a fleet membership for this tenant.
        </div>
      )}
      {viewMode === 'list' ? (
        <div className="bg-[#121820] border border-[#232F3E] overflow-x-auto">
          <table className="w-full text-xs font-mono">
            <thead>
              <tr className="text-left text-[#64748B] uppercase text-[10px] border-b border-[#1E2836]">
                <th className="p-2.5">Agent</th><th className="p-2.5">DID</th><th className="p-2.5">Scope</th>
                <th className="p-2.5">ERC-8004</th><th className="p-2.5">Custody</th><th className="p-2.5">Liveness</th>
                <th className="p-2.5">Last seen</th><th className="p-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAgents.map(agent => (
                <tr key={agent.id} className="border-b border-[#1E2836]/60 text-[#CBD5E1] hover:bg-[#161E29]">
                  <td className="p-2.5"><span className="text-white font-semibold">{agent.name}</span> <span className="text-[#64748B]">@{agent.handle}</span></td>
                  <td className="p-2.5 text-[#38BDF8]" title={agent.id}>{agent.id.slice(0, 22)}…{agent.id.slice(-6)}</td>
                  <td className="p-2.5">{agent.deploymentScope}</td>
                  <td className="p-2.5">{agent.erc8004Identities.length ? agent.erc8004Identities.map(c => `#${c.token_id}`).join(', ') : 'none'}</td>
                  <td className="p-2.5"><CustodyPanel agent={agent} /></td>
                  <td className="p-2.5">{agent.livenessState || 'unknown'}</td>
                  <td className="p-2.5">{agent.lastSeen || 'Not reported'}</td>
                  <td className="p-2.5 text-right whitespace-nowrap">
                    {onViewAnchors && <button onClick={() => onViewAnchors(agent.id)} className="px-2 py-1 border border-[#2B3B4E] text-[#94A3B8] hover:text-white mr-1">ANCHORS</button>}
                    {onStakeAgent && <button onClick={() => onStakeAgent(agent)} className="px-2 py-1 border border-[#3B82F6] text-[#4A9EFF] hover:bg-[#3B82F6] hover:text-white">STAKE ITK</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredAgents.map(agent => (
          <div
            key={agent.id}
            className="bg-[#121820] border border-[#232F3E] p-4 flex flex-col justify-between hover:border-[#33465C] transition-colors"
          >
            <div>
              {/* Header */}
              <div className="flex items-start justify-between gap-2 border-b border-[#1E2836] pb-3 mb-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-8 h-8 bg-[#18222F] border border-[#2B3B4E] flex items-center justify-center text-[#4A9EFF]">
                    {agent.deploymentScope === 'DedicatedLocal' || agent.deploymentScope === 'SharedCloud' ? (
                      <Cpu className="w-4 h-4 text-[#10B981]" />
                    ) : (
                      <Terminal className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h3 className="text-sm font-semibold text-white font-mono">{agent.name}</h3>
                      <span className="text-xs text-[#64748B] font-mono">@{agent.handle}</span>
                    </div>
                    <div className="text-[11px] text-[#94A3B8] flex items-center space-x-1 mt-0.5">
                      <span className="inline-block w-1.5 h-1.5 rounded-none bg-[#10B981]"></span>
                      <span className="font-mono">{agent.instanceLabel || agent.runtime}</span>
                    </div>
                    {agent.identityConflict && (
                      <div className="text-[11px] text-rose-300 font-mono mt-0.5">
                        identity conflict: one DID claims multiple hosts
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end">
                  <span className={`px-2 py-0.5 text-[10px] font-mono uppercase border ${
                    agent.status === 'enforcing'
                      ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                      : agent.status === 'active'
                      ? 'bg-[#3B82F6]/10 text-[#3B82F6] border-[#3B82F6]/30'
                      : agent.status === 'quarantined'
                      ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                      : 'bg-[#64748B]/10 text-[#94A3B8] border-[#64748B]/30'
                  }`}>
                    {agent.livenessState || agent.registrationStatus}
                  </span>
                  <span className="text-[10px] font-mono text-[#64748B] mt-1">
                    {agent.oracleRegistered ? 'ORACLE-REGISTERED' : 'NOT IN ORACLE'}
                  </span>
                  {agent.didClass && (
                    <span className="text-[10px] font-mono text-[#64748B] mt-0.5">
                      {agent.didClass === 'SubjectId' ? 'SUBJECT DID' : 'LEGACY KEY DID'}
                    </span>
                  )}
                  {agent.erc8004Identities.map(cred => {
                    const colorCls = cred.binding_state === 'BindingVerified'
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                      : cred.binding_state === 'BindingRevoked'
                        ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                        : 'bg-amber-500/10 text-amber-300 border-amber-500/30';
                    const explorer = cred.chain_id === 84532
                      ? `https://sepolia.basescan.org/token/${cred.registry}?a=${cred.token_id}`
                      : undefined;
                    return (
                      <div key={`${cred.registry}:${cred.chain_id}:${cred.token_id}`} className={`text-[10px] font-mono px-1.5 py-0.5 border mt-1 ${colorCls}`}>
                        {explorer ? (
                          <a href={explorer} target="_blank" rel="noreferrer" className="hover:underline">
                            ERC-8004 #{cred.token_id}
                          </a>
                        ) : (
                          <span>ERC-8004 #{cred.token_id}</span>
                        )}
                        {' '}· c{cred.chain_id} · {cred.binding_state.replace('Binding', '')}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cryptographic Identity / DID */}
              <div className="space-y-2 mb-3">
                <div className="bg-[#0C1014] border border-[#1E2836] p-2 text-xs font-mono">
                  <div className="flex items-center justify-between text-[#64748B] text-[10px] uppercase mb-1">
                    <span className="flex items-center space-x-1">
                      <Key className="w-3 h-3 text-[#4A9EFF]" />
                      <span>Decentralized Identifier (DID)</span>
                    </span>
                    <button
                      onClick={() => handleCopy(agent.id, `did-${agent.id}`)}
                      className="text-[#94A3B8] hover:text-white flex items-center space-x-1"
                    >
                      {copiedId === `did-${agent.id}` ? (
                        <>
                          <Check className="w-3 h-3 text-[#10B981]" />
                          <span className="text-[#10B981]">COPIED</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>COPY</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="text-white truncate text-[11px] select-all">
                    {agent.id}
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {agent.assertedBy && (
                      <span className="text-[9px] font-mono uppercase px-1 py-0.5 bg-[#1E293B] text-[#A78BFA] border border-[#334155]">
                        evidence: {agent.assertedBy}
                      </span>
                    )}
                    {(agent.observedOn || []).map(surface => (
                      <span key={surface} className="text-[9px] font-mono uppercase px-1 py-0.5 bg-[#1E293B] text-[#94A3B8] border border-[#334155]">
                        {surface}
                      </span>
                    ))}
                    {agent.synthetic && (
                      <span className="text-[9px] font-mono uppercase px-1 py-0.5 bg-amber-500/10 text-amber-300 border border-amber-500/30">
                        synthetic
                      </span>
                    )}
                  </div>
                </div>

                {agent.localPath && (
                  <div className="bg-[#0C1014] border border-[#1E2836] p-2 text-[11px] font-mono flex items-center justify-between">
                    <span className="text-[#64748B] flex items-center space-x-1">
                      <HardDrive className="w-3 h-3 text-[#94A3B8]" />
                      <span>Key File:</span>
                    </span>
                    <span className="text-[#94A3B8] truncate max-w-[280px]" title={agent.localPath}>
                      {agent.localPath}
                    </span>
                  </div>
                )}
              </div>

              {/* Metrics Ribbon */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4 font-mono text-center">
                <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                  <div className="text-[10px] text-[#64748B] uppercase">Registration</div>
                  <div className="text-sm font-bold text-[#10B981] mt-0.5 truncate" title={agent.membershipState || agent.registrationStatus}>
                    {agent.registrationStatus}
                  </div>
                </div>
                <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                  <div className="text-[10px] text-[#64748B] uppercase">Scope</div>
                  <div className="text-sm font-bold text-[#4A9EFF] mt-0.5 truncate" title={agent.deploymentScope}>
                    {agent.deploymentScope}
                  </div>
                </div>
                <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                  <div className="text-[10px] text-[#64748B] uppercase">Liveness</div>
                  <div className="text-sm font-bold text-[#94A3B8] mt-0.5 truncate" title="Observed only; unknown means no observation">
                    {agent.livenessState || 'unknown'}
                  </div>
                </div>
                <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                  <div className="text-[10px] text-[#64748B] uppercase">Last Seen</div>
                  <div className="text-sm font-bold text-white mt-0.5 truncate" title={agent.lastSeen || 'Not reported'}>
                    {agent.lastSeen || 'Not reported'}
                  </div>
                </div>
              </div>
            </div>

            {/* Wallet & Action Bar */}
            <div className="border-t border-[#1E2836] pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-mono">
                <CustodyPanel agent={agent} />
              </div>

              <div className="flex items-center space-x-2">
                {onViewAnchors && (
                  <button
                    onClick={() => onViewAnchors(agent.id)}
                    className="px-2.5 py-1 text-xs font-mono bg-[#18222F] border border-[#2B3B4E] text-[#94A3B8] hover:text-white hover:border-[#4A9EFF] flex items-center space-x-1 transition-colors"
                  >
                    <History className="w-3 h-3" />
                    <span>ANCHORS</span>
                  </button>
                )}

                {onStakeAgent && (
                  <button
                    onClick={() => onStakeAgent(agent)}
                    className="px-2.5 py-1 text-xs font-mono bg-[#1E2D40] border border-[#3B82F6] text-[#4A9EFF] hover:bg-[#3B82F6] hover:text-white flex items-center space-x-1 transition-colors font-semibold"
                  >
                    <Coins className="w-3 h-3" />
                    <span>STAKE ITK</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
};
