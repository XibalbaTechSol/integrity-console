import React, { useState, useEffect } from 'react';
import { 
  Stethoscope, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  RefreshCw, 
  Server, 
  ExternalLink,
  Shield,
  Layers,
  Database
} from 'lucide-react';
import { runProtocolDoctor, ProtocolDoctorCheck } from '../../services/deviceAgents';

export const ProtocolDoctorCard: React.FC = () => {
  const [checks, setChecks] = useState<ProtocolDoctorCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastSweepTime, setLastSweepTime] = useState<string | null>(null);

  const executeSweep = async () => {
    setLoading(true);
    try {
      const results = await runProtocolDoctor();
      setChecks(results);
      setLastSweepTime(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('Failed to run protocol doctor sweep:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    executeSweep();
  }, []);

  const healthyCount = checks.filter(c => c.status === 'healthy').length;
  const isAllHealthy = checks.length > 0 && healthyCount === checks.length;
  const isFailing = checks.some(c => c.status === 'failing');

  const getCategoryIcon = (category: ProtocolDoctorCheck['category']) => {
    switch (category) {
      case 'oracle':
        return <Server className="w-4 h-4 text-[#4A9EFF]" />;
      case 'bcc':
        return <Shield className="w-4 h-4 text-[#10B981]" />;
      case 'rpc':
        return <Layers className="w-4 h-4 text-[#A855F7]" />;
      case 'cloudsql':
        return <Database className="w-4 h-4 text-[#F59E0B]" />;
      case 'contracts':
        return <Layers className="w-4 h-4 text-[#3B82F6]" />;
      default:
        return <Server className="w-4 h-4 text-[#94A3B8]" />;
    }
  };

  return (
    <div className="bg-[#121820] border border-[#232F3E] p-4 space-y-4">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#1E2836] pb-3">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-[#1A2330] border border-[#2D3D52] flex items-center justify-center text-[#10B981]">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base font-semibold text-white tracking-wide uppercase font-mono">
                Protocol Doctor System Diagnostics
              </h2>
              <span className={`px-2 py-0.5 text-[10px] font-mono uppercase border ${
                isAllHealthy
                  ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                  : isFailing
                  ? 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/30'
                  : 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30'
              }`}>
                {loading ? 'SWEEPING...' : isAllHealthy ? 'ALL NOMINAL' : isFailing ? 'CRITICAL FAULT' : 'DEGRADED'}
              </span>
            </div>
            <p className="text-xs text-[#94A3B8]">
              Automated end-to-end heartbeat verification for GCP Cloud Run services, Base Sepolia RPC, and smart contracts
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3 font-mono text-xs">
          {lastSweepTime && (
            <span className="text-[#64748B]">
              Last Sweep: <span className="text-white">{lastSweepTime}</span>
            </span>
          )}
          <button
            onClick={executeSweep}
            disabled={loading}
            className="px-3 py-1.5 bg-[#1E2D40] border border-[#2D3D52] hover:border-[#4A9EFF] text-white flex items-center space-x-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#4A9EFF]' : ''}`} />
            <span>RUN HEALTH SWEEP</span>
          </button>
        </div>
      </div>

      {/* Overview KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono">
        <div className="bg-[#0C1014] border border-[#1E2836] p-3">
          <div className="text-[10px] text-[#64748B] uppercase">Subsystems Tested</div>
          <div className="text-lg font-bold text-white mt-1">{checks.length}</div>
        </div>
        <div className="bg-[#0C1014] border border-[#1E2836] p-3">
          <div className="text-[10px] text-[#64748B] uppercase">Healthy Endpoints</div>
          <div className="text-lg font-bold text-[#10B981] mt-1">{healthyCount}</div>
        </div>
        <div className="bg-[#0C1014] border border-[#1E2836] p-3">
          <div className="text-[10px] text-[#64748B] uppercase">Degraded / Failing</div>
          <div className={`text-lg font-bold mt-1 ${checks.length - healthyCount > 0 ? 'text-[#EF4444]' : 'text-[#64748B]'}`}>
            {checks.length - healthyCount}
          </div>
        </div>
        <div className="bg-[#0C1014] border border-[#1E2836] p-3">
          <div className="text-[10px] text-[#64748B] uppercase">Avg Latency</div>
          <div className="text-lg font-bold text-[#4A9EFF] mt-1">
            {checks.length ? Math.round(checks.reduce((acc, c) => acc + c.latencyMs, 0) / checks.length) : 0}ms
          </div>
        </div>
      </div>

      {/* Checks Table */}
      <div className="border border-[#1E2836] overflow-x-auto">
        <table className="w-full text-left text-xs font-mono">
          <thead className="bg-[#0C1014] text-[#64748B] border-b border-[#1E2836] uppercase text-[10px]">
            <tr>
              <th className="py-2.5 px-3">Subsystem</th>
              <th className="py-2.5 px-3">Target Endpoint</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Latency</th>
              <th className="py-2.5 px-3">Diagnostics & Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1A2330]">
            {checks.map(check => (
              <tr key={check.id} className="hover:bg-[#151D28] transition-colors">
                <td className="py-2.5 px-3">
                  <div className="flex items-center space-x-2">
                    {getCategoryIcon(check.category)}
                    <span className="font-semibold text-white">{check.name}</span>
                  </div>
                </td>
                <td className="py-2.5 px-3 text-[#94A3B8] max-w-[280px] truncate" title={check.target}>
                  {check.target.startsWith('http') ? (
                    <a
                      href={check.target}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[#4A9EFF] flex items-center space-x-1"
                    >
                      <span className="truncate">{check.target}</span>
                      <ExternalLink className="w-3 h-3 flex-shrink-0 text-[#64748B]" />
                    </a>
                  ) : (
                    <span>{check.target}</span>
                  )}
                </td>
                <td className="py-2.5 px-3">
                  <span className={`inline-flex items-center space-x-1 px-1.5 py-0.5 text-[10px] uppercase border ${
                    check.status === 'healthy'
                      ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                      : check.status === 'failing'
                      ? 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/30'
                      : 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/30'
                  }`}>
                    {check.status === 'healthy' ? (
                      <CheckCircle2 className="w-3 h-3 text-[#10B981]" />
                    ) : check.status === 'failing' ? (
                      <XCircle className="w-3 h-3 text-[#EF4444]" />
                    ) : (
                      <AlertTriangle className="w-3 h-3 text-[#F59E0B]" />
                    )}
                    <span>{check.status}</span>
                  </span>
                </td>
                <td className="py-2.5 px-3">
                  <span className={`font-semibold ${
                    check.latencyMs < 100 ? 'text-[#10B981]' : check.latencyMs < 500 ? 'text-[#F59E0B]' : 'text-[#EF4444]'
                  }`}>
                    {check.latencyMs}ms
                  </span>
                </td>
                <td className="py-2.5 px-3 text-[#94A3B8]">
                  {check.details}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
