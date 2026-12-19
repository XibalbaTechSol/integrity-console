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
import { fetchDeviceAgents, DeviceAgentStatus } from '../../services/deviceAgents';
import { shieldTelemetry, ShieldResourcesSnapshot, ShieldDaemonProbe } from '../../services/shieldTelemetry';

interface DeviceAgentsRosterProps {
  onStakeAgent?: (agent: DeviceAgentStatus) => void;
  onViewAnchors?: (agentId: string) => void;
}

export const DeviceAgentsRoster: React.FC<DeviceAgentsRosterProps> = ({
  onStakeAgent,
  onViewAnchors
}) => {
  const [agents, setAgents] = useState<DeviceAgentStatus[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filterHarness, setFilterHarness] = useState<string>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [liveResources, setLiveResources] = useState<ShieldResourcesSnapshot | null>(null);
  const [daemonProbe, setDaemonProbe] = useState<ShieldDaemonProbe | null>(null);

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
    fetchDeviceAgents().then(list => {
      if (!cancelled) setAgents(list);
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
      fetchDeviceAgents().then(list => { setAgents(list); setIsRefreshing(false); });
    }).catch(() => {
      fetchDeviceAgents().then(list => { setAgents(list); setIsRefreshing(false); });
    });
  };

  const filteredAgents = agents.filter(a => {
    if (filterHarness === 'all') return true;
    return a.harness === filterHarness;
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
                Local Device Agents Roster
              </h2>
              <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#1E293B] text-[#94A3B8] border border-[#334155]">
                {filteredAgents.length} ACTIVE ENCLAVES
              </span>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Cryptographically verified AI agents executing locally on this workstation with dedicated Ed25519 identity keys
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
              onClick={() => setFilterHarness('antigravity')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'antigravity' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              AGY
            </button>
            <button
              onClick={() => setFilterHarness('claude_code')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'claude_code' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              CLAUDE
            </button>
            <button
              onClick={() => setFilterHarness('codex')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'codex' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              CODEX
            </button>
            <button
              onClick={() => setFilterHarness('daemon')}
              className={`px-2.5 py-1.5 transition-colors border-l border-[#2D3D52] ${
                filterHarness === 'daemon' ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
              }`}
            >
              SHIELD
            </button>
          </div>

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
                    {agent.harness === 'daemon' ? (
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
                      <span className="font-mono">{agent.runtime}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end">
                  <span className={`px-2 py-0.5 text-[10px] font-mono uppercase border ${
                    agent.status === 'enforcing'
                      ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                      : agent.status === 'active'
                      ? 'bg-[#3B82F6]/10 text-[#3B82F6] border-[#3B82F6]/30'
                      : 'bg-[#64748B]/10 text-[#94A3B8] border-[#64748B]/30'
                  }`}>
                    {agent.status}
                  </span>
                  <span className="text-[10px] font-mono text-[#64748B] mt-1">
                    TIER {agent.verificationTier} ORACLE VERIFIED
                  </span>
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
              {agent.id === 'shield.local' && liveResources ? (
                <div className="grid grid-cols-4 gap-2 mb-4 font-mono text-center">
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">Host CPU</div>
                    <div className="text-sm font-bold text-[#10B981] mt-0.5">
                      {liveResources.current.cpu_pct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">Host RAM</div>
                    <div className="text-sm font-bold text-[#4A9EFF] mt-0.5">
                      {liveResources.current.ram_pct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">TCP Sockets</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      {liveResources.current.tcp_established}
                    </div>
                  </div>
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">Shield Load</div>
                    <div className="text-sm font-bold text-[#F59E0B] mt-0.5">
                      {liveResources.current.load_1m.toFixed(2)}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 mb-4 font-mono text-center">
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">AIS Trust Score</div>
                    <div className="text-sm font-bold text-[#10B981] mt-0.5">
                      {agent.currentAis ? `${agent.currentAis.toFixed(1)}/100` : 'N/A'}
                    </div>
                  </div>
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">Anchored Roots</div>
                    <div className="text-sm font-bold text-[#4A9EFF] mt-0.5">
                      {agent.anchoredRootsCount}
                    </div>
                  </div>
                  <div className="bg-[#0E141C] border border-[#1E2836] p-2">
                    <div className="text-[10px] text-[#64748B] uppercase">Intents Evaluated</div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      {agent.intentsEvaluated.toLocaleString()}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Wallet & Action Bar */}
            <div className="border-t border-[#1E2836] pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-mono">
                {agent.ethAddress ? (
                  <a
                    href={`https://sepolia.basescan.org/address/${agent.ethAddress}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#94A3B8] hover:text-[#4A9EFF] flex items-center space-x-1 transition-colors"
                  >
                    <span>Wallet:</span>
                    <span className="text-white">
                      {agent.ethAddress.slice(0, 6)}...{agent.ethAddress.slice(-4)}
                    </span>
                    <ExternalLink className="w-3 h-3 text-[#64748B]" />
                  </a>
                ) : (
                  <span className="text-[#64748B]">No Sovereign Wallet bound</span>
                )}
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
    </div>
  );
};
