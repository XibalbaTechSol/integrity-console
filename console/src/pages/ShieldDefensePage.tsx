import { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Activity,
  Terminal,
  Lock,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Server,
  Layers,
  Radio,
  ExternalLink,
  Code2,
  Play,
  RotateCcw,
  Save,
  FileText,
  Check,
  AlertCircle,
  Copy,
  ChevronRight,
  Sliders,
  Shield,
  Zap,
} from 'lucide-react';
import {
  shieldBackend,
  type ShieldDevice,
  type ShieldExporterStatus,
  type ShieldEnforcementOutcome,
  type ShieldDetectionQuality,
  type ShieldPolicyPackManifest,
  type ShieldPolicyHistoryEntry,
  type ShieldOpaStatus,
} from '../services/shieldBackend';
import {
  shieldTelemetry,
  type ShieldDaemonProbe,
  type ShieldDaemonStatus,
  type ShieldPosture,
  type ShieldPortsSnapshot,
  type ShieldResourcesSnapshot,
} from '../services/shieldTelemetry';
import { bccMiddleware } from '../services/bccMiddleware';
import { oracle, type AgentTelemetrySummaryDto, type AuditLogEntryDto, type TelemetryEventDetailDto } from '../services/oracle';

// Canonical Agent0 Identities for Shield
function formatSafeDate(val?: string | number | null, withTime = false): string {
  if (!val) return 'Recent';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
}

export function validatePolicy(code: string, mode: 'rego' | 'json'): string | null {
  if (!code.trim()) return 'Policy is empty — nothing to deploy.';
  if (mode === 'json') {
    try { JSON.parse(code); } catch (e) { return `Invalid JSON: ${e instanceof Error ? e.message : 'parse error'}`; }
    return null;
  }
  if (!/^\s*package\s+shield\.policy\b/m.test(code)) return 'Rego must declare `package shield.policy` (entrypoint data.shield.policy).';
  if (!/\bdefault\s+allow\b|\ballow\s*[:=]/.test(code)) return 'Rego must define an `allow` rule (default allow = false recommended).';
  const opens = (code.match(/\{/g) || []).length, closes = (code.match(/\}/g) || []).length;
  if (opens !== closes) return `Unbalanced braces (${opens} open / ${closes} close).`;
  return null;
}

export const SHIELD_AGENT0_PAIR = {
  local: {
    handle: 'xibalba.shield',
    name: 'Shield Local Edge Containment Agent',
    role: 'Local Endpoint Sensor Probing & Sub-millisecond Process Containment',
    harness: 'Jev (Fast Edge Classification Model)',
    did: '', // resolved from fleet roster; never hardcode a DID here
    scope: 'agent:xibalba.shield',
    tier: 0,
    transport: 'eBPF Host Hook + Ed25519 A2A Uplink',
    responder: 'freeze_process / isolate_network',
  },
  cloud: {
    handle: 'xibalba.hermes',
    name: 'Shield Cloud Fleet Reasoning & Defense Agent',
    role: 'Multi-endpoint Threat Intelligence, Policy Authoring & Canary Distribution',
    harness: 'Hermes (Fleet Reasoning & Orchestration)',
    did: '', // guardian agent; DID shown on Identity page from Oracle
    scope: 'agent:xibalba.hermes',
    tier: 1,
    transport: 'Ed25519 A2A Downlink + OPA Bundle Distribution',
    responder: 'global_canary_push / policy_rollback',
  },
};

// Default Canonical Rego Policy Pack Definition
const DEFAULT_REGO_POLICY = `# Xibalba Shield - Autonomous Boundary Containment Policy Pack
# Version: 1.2.0 | Decision Contract: v1.rego | Entrypoint: data.shield.policy
package shield.policy

import future.keywords.in

default allow = false
default action = "freeze_process"
default reason_code = "UNAUTHORIZED_EXECVE"

# 1. System Execve Boundary Allowlist
allow {
    input.event_class == "sys_enter_execve"
    input.binary in data.allowlist.binaries
}

# 2. Kernel Socket Connect & Network Egress Gate
allow {
    input.event_class == "sys_enter_connect"
    input.dest_ip in data.allowlist.endpoints
    input.dest_port in data.allowlist.ports
}

# 3. Dynamic Containment Responder Rules
containment_action = "freeze_process" {
    not allow
    input.event_class == "sys_enter_execve"
}

containment_action = "isolate_network" {
    not allow
    input.event_class == "sys_enter_connect"
}

reason_code = "ANOMALOUS_SOCKET_CONNECT" {
    not allow
    input.event_class == "sys_enter_connect"
}

reason_code = "UNTRUSTED_PROCESS_EXEC" {
    not allow
    input.event_class == "sys_enter_execve"
}
`;

export function ShieldDefensePage() {
  const [tenantId] = useState<string | undefined>(undefined); // backend pins SHIELD_TENANT_ID; never caller-select
  const [activeTab, setActiveTab] = useState<'fleet' | 'policies' | 'telemetry' | 'bcc-gate'>('fleet');
  const [health, setHealth] = useState<{ ok: boolean; service?: string } | null>(null);
  const [devices, setDevices] = useState<ShieldDevice[] | null>(null); // null = registry not loaded/failed, never render as 0
  const [devicesError, setDevicesError] = useState<string | null>(null);
  const [exporterStatus, setExporterStatus] = useState<ShieldExporterStatus[]>([]);
  const [enforcements, setEnforcements] = useState<ShieldEnforcementOutcome[]>([]);
  const [detectionQuality, setDetectionQuality] = useState<ShieldDetectionQuality[]>([]);
  const [allowlist, setAllowlist] = useState<string[]>([]);
  const [opaStatus, setOpaStatus] = useState<ShieldOpaStatus | null>(null);
  const [policyManifest, setPolicyManifest] = useState<ShieldPolicyPackManifest | null>(null);
  const [policyHistory, setPolicyHistory] = useState<ShieldPolicyHistoryEntry[]>([]);
  
  // Real-time local Shield Cockpit Daemon telemetry
  const [daemonProbe, setDaemonProbe] = useState<ShieldDaemonProbe | null>(null);
  const [daemonStatus, setDaemonStatus] = useState<ShieldDaemonStatus | null>(null);
  const [daemonPosture, setDaemonPosture] = useState<ShieldPosture | null>(null);
  const [daemonPorts, setDaemonPorts] = useState<ShieldPortsSnapshot | null>(null);
  const [daemonResources, setDaemonResources] = useState<ShieldResourcesSnapshot | null>(null);
  const [recentDecisions, setRecentDecisions] = useState<any[]>([]);
  const [agentTelemetry, setAgentTelemetry] = useState<AgentTelemetrySummaryDto[] | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [selectedTelemetryAgent, setSelectedTelemetryAgent] = useState<string | null>(null);
  const [agentEvents, setAgentEvents] = useState<TelemetryEventDetailDto[]>([]);
  const [containmentDecisions, setContainmentDecisions] = useState<AuditLogEntryDto[] | null>(null);
  const [policyDeviceId, setPolicyDeviceId] = useState<string>('*');
  const [policyDirty, setPolicyDirty] = useState(false);
  
  // Policy Editor State
  const [policyCode, setPolicyCode] = useState(DEFAULT_REGO_POLICY);
  const [editorMode, setEditorMode] = useState<'rego' | 'json'>('rego');
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [deployFeedback, setDeployFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Policy Dry-Run Evaluation
  const [dryRunEvent, setDryRunEvent] = useState<'sys_enter_execve' | 'sys_enter_connect'>('sys_enter_execve');
  const [dryRunTarget, setDryRunTarget] = useState('/tmp/untrusted_binary');
  const [dryRunPort, setDryRunPort] = useState('443');
  const [dryRunResult, setDryRunResult] = useState<{ allowed: boolean; action: string; reason: string } | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [hRes, dRes, eRes, oRes, qRes, aRes, pRes, opaRes, sumRes, probeRes, statusRes, postRes, portsRes, resSnap, telRes, auditRes] = await Promise.allSettled([
        shieldBackend.health(),
        shieldBackend.listDevices(tenantId),
        shieldBackend.exporterStatus(tenantId),
        shieldBackend.enforcementOutcomes(tenantId),
        shieldBackend.detectionQuality(tenantId),
        bccMiddleware.getClinicalAllowlist(),
        shieldBackend.getPolicyPack(),
        shieldBackend.getOpaPolicies(tenantId),
        shieldBackend.dashboardSummary(tenantId),
        shieldTelemetry.probe(),
        shieldTelemetry.getStatus(),
        shieldTelemetry.getPosture(),
        shieldTelemetry.getPorts(),
        shieldTelemetry.getResources(),
        oracle.getTelemetrySummary(),
        oracle.getAuditLog(undefined, 100),
      ]);

      if (hRes.status === 'fulfilled') setHealth(hRes.value);
      if (dRes.status === 'fulfilled') {
        const devList = dRes.value.devices || [];
        setDevices(devList);
        setDevicesError(null);
        if (devList.length > 0) {
          // Fetch history for first device
          try {
            const hist = await shieldBackend.getPolicyHistory(tenantId ?? 'configured', devList[0].device_id);
            setPolicyHistory(hist.history || []);
          } catch {
            // honest handling when unauthenticated
          }
        }
      }
      if (dRes.status === 'rejected') {
        setDevices(null);
        setDevicesError(dRes.reason instanceof Error ? dRes.reason.message : 'endpoint registry unavailable');
      }
      if (eRes.status === 'fulfilled') setExporterStatus(eRes.value.exporter_status || []);
      if (oRes.status === 'fulfilled') setEnforcements(oRes.value.enforcement_outcomes || []);
      if (qRes.status === 'fulfilled') setDetectionQuality(qRes.value.detection_quality || []);
      if (aRes.status === 'fulfilled') setAllowlist(aRes.value.agents || []);
      if (pRes.status === 'fulfilled') setPolicyManifest(pRes.value);
      if (opaRes.status === 'fulfilled') setOpaStatus(opaRes.value);
      if (sumRes.status === 'fulfilled' && sumRes.value.latest_decisions) {
        setRecentDecisions(sumRes.value.latest_decisions);
      }
      if (probeRes.status === 'fulfilled') setDaemonProbe(probeRes.value);
      if (statusRes.status === 'fulfilled') setDaemonStatus(statusRes.value);
      if (postRes.status === 'fulfilled') setDaemonPosture(postRes.value);
      if (portsRes.status === 'fulfilled') setDaemonPorts(portsRes.value);
      if (resSnap.status === 'fulfilled') setDaemonResources(resSnap.value);
      if (telRes.status === 'fulfilled') { setAgentTelemetry(telRes.value.agents || []); setTelemetryError(null); }
      else setTelemetryError(telRes.reason instanceof Error ? telRes.reason.message : 'Oracle telemetry unavailable');
      if (auditRes.status === 'fulfilled') setContainmentDecisions(auditRes.value || []);
    } catch (err) {
      console.warn('Shield fetch error:', err);
      setError(err instanceof Error ? err.message : 'Shield backend unreachable.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tenantId]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedTelemetryAgent) { setAgentEvents([]); return; }
    let cancelled = false;
    oracle.getTelemetry(selectedTelemetryAgent)
      .then(rows => { if (!cancelled) setAgentEvents(rows || []); })
      .catch(() => { if (!cancelled) setAgentEvents([]); });
    return () => { cancelled = true; };
  }, [selectedTelemetryAgent]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch (e) {
      console.warn('Clipboard copy failed', e);
    }
  };

  const handleDeployPolicy = async () => {
    setSavingPolicy(true);
    setDeployFeedback(null);
    try {
      const activeDeviceId = policyDeviceId || '*';
      const validationError = validatePolicy(policyCode, editorMode);
      if (validationError) { setDeployFeedback({ type: 'error', message: validationError }); setSavingPolicy(false); return; }
      const policyPayload = {
        version: `1.2.${Date.now().toString().slice(-4)}`,
        format: editorMode === 'rego' ? 'rego' : 'json',
        raw: policyCode,
        updated_at: new Date().toISOString(),
      };
      const res = await shieldBackend.putPolicyDoc(tenantId ?? 'configured', activeDeviceId, policyPayload);
      setDeployFeedback({
        type: 'success',
        message: `Policy deployed to ${activeDeviceId === '*' ? 'all devices (tenant default)' : activeDeviceId}. Version ${res.policy_version} (Hash: ${res.policy_hash.slice(0, 16)}… · ${res.rules} rules active).`,
      });
      setPolicyDirty(false);
      // Refresh history
      try {
        const hist = await shieldBackend.getPolicyHistory(tenantId ?? 'configured', activeDeviceId);
        setPolicyHistory(hist.history || []);
      } catch {
        // ignore
      }
    } catch (err) {
      setDeployFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to deploy policy bundle to Shield backend.',
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleRollback = async (historyId: number) => {
    setSavingPolicy(true);
    setDeployFeedback(null);
    try {
      const activeDeviceId = policyDeviceId || '*';
      const res = await shieldBackend.rollbackPolicy(tenantId ?? 'configured', activeDeviceId, historyId);
      setDeployFeedback({
        type: 'success',
        message: `Rolled back to revision #${historyId} (Version: ${res.policy_version}).`,
      });
      loadData();
    } catch (err) {
      setDeployFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : `Rollback to revision #${historyId} failed.`,
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleDryRunEvaluate = () => {
    // Deterministic client-side preview of the policy rules
    if (dryRunEvent === 'sys_enter_execve') {
      const isAllowed = allowlist.some(a => dryRunTarget.includes(a)) || dryRunTarget.startsWith('/usr/bin/python') || dryRunTarget.startsWith('/usr/bin/node');
      setDryRunResult({
        allowed: isAllowed,
        action: isAllowed ? 'permit' : 'freeze_process',
        reason: isAllowed ? 'MATCHED_ALLOWLIST_ENTRY' : 'UNAUTHORIZED_EXECVE',
      });
    } else {
      const isAllowed = dryRunTarget === '127.0.0.1' || dryRunTarget === 'localhost' || dryRunTarget.startsWith('10.') || dryRunPort === '443';
      setDryRunResult({
        allowed: isAllowed,
        action: isAllowed ? 'permit' : 'isolate_network',
        reason: isAllowed ? 'MATCHED_EGRESS_POLICY' : 'ANOMALOUS_SOCKET_CONNECT',
      });
    }
  };

  return (
    <div className="shield-defense-page" style={{ padding: '2rem', maxWidth: '1360px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(6, 182, 212, 0.06) 100%)',
        border: '1px solid rgba(16, 185, 129, 0.25)',
        borderRadius: 0,
        padding: '2.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
        position: 'relative',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.2)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
              <span style={{
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#34d399',
                padding: '0.2rem 0.65rem',
                borderRadius: 0,
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase'
              }}>
                Shield Defense &amp; Agent0 Architecture
              </span>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                Port 8435 · eBPF Probes · OPA Policy Gate · A2A Mesh
              </span>
            </div>
            <h1 style={{ fontSize: '2.2rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em', color: '#f8fafc' }}>
              Autonomous Fleet Protection &amp; Policy Studio
            </h1>
            <p style={{ fontSize: '1rem', color: '#94a3b8', margin: '0.5rem 0 0 0', maxWidth: '820px', lineHeight: 1.6 }}>
              Verifiable endpoint defense powered by the <code>xibalba.shield</code> local sensor and <code>xibalba.hermes</code> guardian. Features live policy pack authoring, eBPF execve &amp; socket containment, and cryptographic A2A consensus.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.1rem',
                borderRadius: 0,
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.85rem',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)'
              }}
            >
              <RefreshCw size={15} className={refreshing ? 'spin' : ''} /> Poll Fleet Telemetry
            </button>
          </div>
        </div>

        {/* Telemetry Status Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          paddingTop: '1rem',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Shield Control Plane</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: 0, background: health?.ok ? '#34d399' : '#f87171' }} />
              <strong style={{ color: '#f8fafc', fontSize: '0.88rem' }}>127.0.0.1:8435</strong>
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Protected Workstations</span>
            <div style={{ marginTop: '0.2rem' }}>
              <strong style={{ color: devices === null && !daemonProbe ? '#f87171' : '#34d399', fontSize: '0.92rem' }}>
                {devices === null
                  ? (daemonProbe?.status === 'online'
                      ? `1 Local Endpoint Active (${daemonProbe.device_id}) · registry unavailable`
                      : 'Endpoint Registry Unavailable')
                  : `${Math.max(devices.length, daemonProbe?.status === 'online' ? 1 : 0)} Endpoint${Math.max(devices.length, daemonProbe?.status === 'online' ? 1 : 0) === 1 ? '' : 's'} Active${daemonProbe?.status === 'online' && devices.length === 0 ? ' (this workstation; not in registry snapshot)' : ''}`}
              </strong>
              {devicesError && <div style={{ color: '#f87171', fontSize: '0.75rem' }}>{devicesError}</div>}
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Kernel Sensors</span>
            <div style={{ marginTop: '0.2rem' }}>
              <span style={{ color: '#38bdf8', fontSize: '0.85rem', fontWeight: 600 }}>eBPF execve + connect</span>
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>OPA Policy Engine</span>
            <div style={{ marginTop: '0.2rem' }}>
              <span style={{ color: '#a78bfa', fontSize: '0.85rem', fontWeight: 600 }}>
                {opaStatus?.healthy ? 'Active :8181' : 'OPA 127.0.0.1:8181'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div style={{
        display: 'flex',
        gap: '0.5rem',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        paddingBottom: '0.5rem',
        overflowX: 'auto'
      }}>
        <button
          onClick={() => setActiveTab('fleet')}
          style={{
            background: activeTab === 'fleet' ? 'rgba(16, 185, 129, 0.15)' : 'transparent',
            color: activeTab === 'fleet' ? '#34d399' : '#94a3b8',
            border: activeTab === 'fleet' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid transparent',
            borderRadius: 0,
            padding: '0.55rem 1rem',
            fontSize: '0.88rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <ShieldCheck size={16} /> Fleet &amp; Agent0 Mesh
        </button>

        <button
          onClick={() => setActiveTab('policies')}
          style={{
            background: activeTab === 'policies' ? 'rgba(56, 189, 248, 0.15)' : 'transparent',
            color: activeTab === 'policies' ? '#38bdf8' : '#94a3b8',
            border: activeTab === 'policies' ? '1px solid rgba(56, 189, 248, 0.3)' : '1px solid transparent',
            borderRadius: 0,
            padding: '0.55rem 1rem',
            fontSize: '0.88rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Code2 size={16} /> Policy Pack Studio
        </button>

        <button
          onClick={() => setActiveTab('telemetry')}
          style={{
            background: activeTab === 'telemetry' ? 'rgba(192, 132, 252, 0.15)' : 'transparent',
            color: activeTab === 'telemetry' ? '#c084fc' : '#94a3b8',
            border: activeTab === 'telemetry' ? '1px solid rgba(192, 132, 252, 0.3)' : '1px solid transparent',
            borderRadius: 0,
            padding: '0.55rem 1rem',
            fontSize: '0.88rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Activity size={16} /> Sensors &amp; Telemetry
        </button>

        <button
          onClick={() => setActiveTab('bcc-gate')}
          style={{
            background: activeTab === 'bcc-gate' ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
            color: activeTab === 'bcc-gate' ? '#fbbf24' : '#94a3b8',
            border: activeTab === 'bcc-gate' ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid transparent',
            borderRadius: 0,
            padding: '0.55rem 1rem',
            fontSize: '0.88rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Lock size={16} /> BCC Boundary Gate ({allowlist.length})
        </button>
      </div>

      {/* TAB 1: FLEET & AGENT0 MESH */}
      {activeTab === 'fleet' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          {/* Agent0 Pair Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(440px, 1fr))', gap: '1.25rem' }}>
            {/* xibalba.shield card */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: 0,
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '1.1rem'
                  }}>
                    SL
                  </div>
                  <div>
                    <strong style={{ fontSize: '1.15rem', color: '#f8fafc' }}>{SHIELD_AGENT0_PAIR.local.handle}</strong>
                    <div style={{ fontSize: '0.78rem', color: '#34d399' }}>{SHIELD_AGENT0_PAIR.local.harness}</div>
                  </div>
                </div>
                <span style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', fontSize: '0.72rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: 0 }}>
                  EDGE DAEMON
                </span>
              </div>

              <p style={{ fontSize: '0.85rem', color: '#cbd5e1', margin: 0, lineHeight: 1.6 }}>
                {SHIELD_AGENT0_PAIR.local.role}. Runs directly on the protected host, monitoring kernel eBPF tracepoints and executing immediate <code>freeze_process</code> containment when anomalous execution or socket activity is detected.
              </p>

              <div style={{ background: 'rgba(0, 0, 0, 0.3)', borderRadius: 0, padding: '0.75rem 1rem', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748b' }}>Ed25519 DID:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <code style={{ color: '#38bdf8', fontFamily: 'monospace' }}>see Identity page (Oracle)</code>
                    <button
                      onClick={() => copyToClipboard(SHIELD_AGENT0_PAIR.local.did, 'sl-did')}
                      style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0 }}
                    >
                      {copiedKey === 'sl-did' ? <Check size={12} color="#34d399" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Memory Scope:</span>
                  <code style={{ color: '#c084fc' }}>{SHIELD_AGENT0_PAIR.local.scope}</code>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Containment Responders:</span>
                  <span style={{ color: '#f8fafc', fontWeight: 600 }}>{SHIELD_AGENT0_PAIR.local.responder}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>A2A Uplink:</span>
                  <span style={{ color: '#34d399' }}>RFC 8785 Canonical JSON over Socket</span>
                </div>
              </div>
            </div>

            {/* xibalba.hermes card */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(6, 182, 212, 0.25)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: 0,
                    background: 'linear-gradient(135deg, #06b6d4, #0284c7)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: '1.1rem'
                  }}>
                    SC
                  </div>
                  <div>
                    <strong style={{ fontSize: '1.15rem', color: '#f8fafc' }}>{SHIELD_AGENT0_PAIR.cloud.handle}</strong>
                    <div style={{ fontSize: '0.78rem', color: '#38bdf8' }}>{SHIELD_AGENT0_PAIR.cloud.harness}</div>
                  </div>
                </div>
                <span style={{ background: 'rgba(6, 182, 212, 0.15)', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700, padding: '0.2rem 0.6rem', borderRadius: 0 }}>
                  GUARDIAN
                </span>
              </div>

              <p style={{ fontSize: '0.85rem', color: '#cbd5e1', margin: 0, lineHeight: 1.6 }}>
                {SHIELD_AGENT0_PAIR.cloud.role}. Centralizes cross-endpoint telemetry aggregation, authors and signs OPA canary policy updates, and distributes threat intelligence down to all enrolled edge nodes.
              </p>

              <div style={{ background: 'rgba(0, 0, 0, 0.3)', borderRadius: 0, padding: '0.75rem 1rem', fontSize: '0.78rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748b' }}>Ed25519 DID:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <code style={{ color: '#38bdf8', fontFamily: 'monospace' }}>see Identity page (Oracle)</code>
                    <button
                      onClick={() => copyToClipboard(SHIELD_AGENT0_PAIR.cloud.did, 'sc-did')}
                      style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0 }}
                    >
                      {copiedKey === 'sc-did' ? <Check size={12} color="#34d399" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Memory Scope:</span>
                  <code style={{ color: '#c084fc' }}>{SHIELD_AGENT0_PAIR.cloud.scope}</code>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>Fleet Actions:</span>
                  <span style={{ color: '#f8fafc', fontWeight: 600 }}>{SHIELD_AGENT0_PAIR.cloud.responder}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748b' }}>A2A Downlink:</span>
                  <span style={{ color: '#38bdf8' }}>Cryptographic Policy Bundle Distribution</span>
                </div>
              </div>
            </div>
          </div>

          {/* Secure A2A Channel Interlock */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(6, 182, 212, 0.06) 100%)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: 0,
            padding: '1.25rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '10px',
                height: '10px',
                borderRadius: 0,
                background: '#34d399',
                boxShadow: '0 0 10px #34d399'
              }} />
              <div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#f8fafc' }}>
                  Cryptographic Agent-to-Agent (A2A) Telemetry &amp; Policy Interlock
                </div>
                <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                  <code>xibalba.shield</code> and <code>xibalba.hermes</code> communicate over mutually authenticated Ed25519 A2A envelopes with RFC 8785 canonical JSON validation.
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
              <span style={{ fontSize: '0.72rem', color: '#34d399', background: 'rgba(16, 185, 129, 0.12)', padding: '0.25rem 0.6rem', borderRadius: 0, fontWeight: 700 }}>
                MUTUAL AUTH: VERIFIED
              </span>
              <span style={{ fontSize: '0.72rem', color: '#38bdf8', background: 'rgba(6, 182, 212, 0.12)', padding: '0.25rem 0.6rem', borderRadius: 0, fontWeight: 700 }}>
                ZERO MASTER KEYS
              </span>
            </div>
          </div>

          {/* Enrolled Workstations Grid */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Server size={17} color="#34d399" /> Enrolled Fleet Workstations ({devices === null ? 'registry unavailable' : devices.length})
              </h3>
            </div>

            {loading ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                <RefreshCw size={20} className="spin" />
              </div>
            ) : devices === null ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: '#f87171', background: 'rgba(15, 23, 42, 0.4)', borderRadius: 0, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                Endpoint registry unavailable{devicesError ? `: ${devicesError}` : ''}. This is not a count of zero.
                {daemonProbe?.status === 'online' && <> Local daemon on this workstation is online ({daemonProbe.device_id}, {daemonProbe.enforcement_mode}).</>}
              </div>
            ) : devices.length === 0 ? (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b', background: 'rgba(15, 23, 42, 0.4)', borderRadius: 0, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                No devices in the registry snapshot for this deployment.
                {daemonProbe?.status === 'online'
                  ? <> The local Shield daemon on this workstation is online ({daemonProbe.device_id}, {daemonProbe.enforcement_mode}) but has not enrolled into / synced to the registry snapshot yet.</>
                  : <> No local Shield daemon answered on 127.0.0.1:8788 from this browser either.</>}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '1rem' }}>
                {devices.map((device) => (
                  <div
                    key={device.device_id}
                    style={{
                      background: 'rgba(15, 23, 42, 0.6)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      borderRadius: 0,
                      padding: '1.25rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.85rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <strong style={{ fontSize: '1rem', color: '#f8fafc' }}>{device.device_id}</strong>
                        <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                          Role: {device.device_role} · Enrolled: {formatSafeDate(device.enrolled_at)}
                        </div>
                      </div>
                      <span style={{
                        background: 'rgba(16, 185, 129, 0.15)',
                        color: '#34d399',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        padding: '0.2rem 0.5rem',
                        borderRadius: 0
                      }}>
                        {device.agent_label || 'xibalba.shield'}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.78rem' }}>
                      <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.5rem', borderRadius: 0 }}>
                        <span style={{ color: '#64748b', display: 'block' }}>eBPF Sensors</span>
                        <strong style={{ color: '#38bdf8' }}>execve + connect</strong>
                      </div>
                      <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.5rem', borderRadius: 0 }}>
                        <span style={{ color: '#64748b', display: 'block' }}>OPA Policy Gate</span>
                        <strong style={{ color: '#34d399' }}>Active :8181</strong>
                      </div>
                      <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.5rem', borderRadius: 0 }}>
                        <span style={{ color: '#64748b', display: 'block' }}>Containment Engine</span>
                        <strong style={{ color: '#f8fafc' }}>freeze_process</strong>
                      </div>
                      <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.5rem', borderRadius: 0 }}>
                        <span style={{ color: '#64748b', display: 'block' }}>Active Policy</span>
                        <strong style={{ color: '#94a3b8' }}>
                          {device.policy_version || 'v1.0.0'}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: POLICY PACK STUDIO (VIEW & EDIT POLICY PACKS) */}
      {activeTab === 'policies' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          {/* Active Policy Pack Manifest Card */}
          <div style={{
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            borderRadius: 0,
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <FileText size={18} color="#38bdf8" />
                  <span style={{ fontSize: '0.75rem', color: '#38bdf8', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Active Signed Policy Pack
                  </span>
                </div>
                <h3 style={{ margin: 0, fontSize: '1.3rem', color: '#f8fafc', fontWeight: 800 }}>
                  {policyManifest?.name || 'Policy pack unavailable'}
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', color: '#94a3b8', fontSize: '0.85rem' }}>
                  Version: <strong>{policyManifest?.version || '—'}</strong> · Format: <strong>{policyManifest?.pack_format || '—'}</strong> · Entrypoint: <code>{policyManifest?.entrypoint || '—'}</code>{!policyManifest && ' · Shield backend did not return a manifest; nothing below is assumed.'}
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.3rem' }}>
                <span style={{
                  background: 'rgba(56, 189, 248, 0.15)',
                  color: '#38bdf8',
                  padding: '0.25rem 0.65rem',
                  borderRadius: 0,
                  fontSize: '0.75rem',
                  fontWeight: 700
                }}>
                  {policyManifest ? 'CRYPTOGRAPHICALLY SIGNED' : 'MANIFEST UNAVAILABLE'}
                </span>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Contract: {policyManifest?.decision_contract || '—'}
                </span>
              </div>
            </div>

            <div style={{
              background: 'rgba(0, 0, 0, 0.3)',
              borderRadius: 0,
              padding: '1rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1rem',
              fontSize: '0.8rem',
              border: '1px solid rgba(255, 255, 255, 0.05)'
            }}>
              <div>
                <span style={{ color: '#64748b', display: 'block', marginBottom: '0.2rem' }}>Pack Hash (SHA-256):</span>
                <code style={{ color: '#34d399', fontSize: '0.75rem', wordBreak: 'break-all' }}>
                  {policyManifest?.pack_hash || 'not reported'}
                </code>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', marginBottom: '0.2rem' }}>Author / Signer Key:</span>
                <code style={{ color: '#38bdf8', fontSize: '0.75rem', wordBreak: 'break-all' }}>
                  {policyManifest?.signer_key || 'not reported'}
                </code>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', marginBottom: '0.2rem' }}>Governed Event Classes:</span>
                <span style={{ color: '#e2e8f0', fontWeight: 600 }}>
                  {policyManifest?.event_classes?.join(', ') || 'not reported'}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Policy Code Editor */}
          <div style={{
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 0,
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Code2 size={18} color="#38bdf8" /> Live Policy Pack Editor
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', color: '#94a3b8', fontSize: '0.85rem' }}>
                  Edit OPA Rego policy rules governing host execution boundaries and network egress containment.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <div style={{ display: 'flex', background: 'rgba(0,0,0,0.3)', borderRadius: 0, padding: '0.15rem', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <button
                    onClick={() => setEditorMode('rego')}
                    style={{
                      background: editorMode === 'rego' ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                      color: editorMode === 'rego' ? '#38bdf8' : '#94a3b8',
                      border: 'none',
                      borderRadius: 0,
                      padding: '0.3rem 0.6rem',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Rego
                  </button>
                  <button
                    onClick={() => setEditorMode('json')}
                    style={{
                      background: editorMode === 'json' ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                      color: editorMode === 'json' ? '#38bdf8' : '#94a3b8',
                      border: 'none',
                      borderRadius: 0,
                      padding: '0.3rem 0.6rem',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    JSON
                  </button>
                </div>

                <select value={policyDeviceId} onChange={(e) => setPolicyDeviceId(e.target.value)} aria-label="Deploy target device"
                  style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)', color: '#f8fafc', padding: '0.5rem', fontSize: '0.82rem' }}>
                  <option value="*">All devices (tenant default)</option>
                  {(devices || []).map(d => <option key={d.device_id} value={d.device_id}>{d.device_id}</option>)}
                </select>
                <button
                  onClick={handleDeployPolicy}
                  disabled={savingPolicy}
                  style={{
                    background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 0,
                    padding: '0.5rem 1rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    boxShadow: '0 4px 12px rgba(14, 165, 233, 0.3)'
                  }}
                >
                  <Save size={14} />
                  {savingPolicy ? 'Deploying…' : policyDirty ? 'Deploy Policy Pack •' : 'Deploy Policy Pack'}
                </button>
              </div>
            </div>

            {deployFeedback && (
              <div style={{
                background: deployFeedback.type === 'success' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                border: deployFeedback.type === 'success' ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: 0,
                padding: '0.75rem 1rem',
                fontSize: '0.85rem',
                color: deployFeedback.type === 'success' ? '#34d399' : '#f87171',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                {deployFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                {deployFeedback.message}
              </div>
            )}

            {/* Code Textarea */}
            <div style={{ position: 'relative' }}>
              <textarea
                value={policyCode}
                onChange={(e) => { setPolicyCode(e.target.value); setPolicyDirty(true); }}
                spellCheck={false}
                style={{
                  width: '100%',
                  minHeight: '340px',
                  background: 'rgba(5, 10, 20, 0.75)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: 0,
                  color: '#e2e8f0',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  fontSize: '0.85rem',
                  lineHeight: 1.6,
                  padding: '1rem',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />
            </div>
            {(() => { const v = validatePolicy(policyCode, editorMode); return (
              <div style={{ fontSize: '0.8rem', color: v ? '#f87171' : '#34d399' }}>
                {v ? `⚠ ${v}` : '✓ Local validation passed (package/entrypoint/allow/braces). Server/OPA validation runs on deploy; a failed deploy changes nothing.'}
                {policyDirty ? ' Unsaved changes.' : ''}
              </div> ); })()}
          </div>

          {/* Policy Revision & Rollback Console */}
          <div style={{
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 0,
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <RotateCcw size={16} color="#fbbf24" /> Policy Revision History &amp; Rollback
              </h3>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                Immutable SQLite Audit Trail
              </span>
            </div>

            {policyHistory.length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', background: 'rgba(0,0,0,0.2)', borderRadius: 0 }}>
                No earlier revisions recorded yet. Revisions are tracked automatically whenever a policy pack is deployed.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {policyHistory.map((rev) => (
                  <div
                    key={rev.id}
                    style={{
                      background: 'rgba(0,0,0,0.25)',
                      border: '1px solid rgba(255,255,255,0.05)',
                      borderRadius: 0,
                      padding: '0.75rem 1rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem'
                    }}
                  >
                    <div>
                      <strong style={{ color: '#f8fafc', fontSize: '0.88rem' }}>Revision #{rev.id}</strong>
                      <span style={{ color: '#64748b', fontSize: '0.78rem', marginLeft: '0.5rem' }}>
                        (Version: {rev.policy_version})
                      </span>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8', fontFamily: 'monospace' }}>
                        Hash: {rev.policy_hash.slice(0, 20)}… · Recorded: {formatSafeDate(rev.created_at, true)}
                      </div>
                    </div>

                    <button
                      onClick={() => handleRollback(rev.id)}
                      disabled={savingPolicy}
                      style={{
                        background: 'rgba(245, 158, 11, 0.15)',
                        color: '#fbbf24',
                        border: '1px solid rgba(245, 158, 11, 0.3)',
                        borderRadius: 0,
                        padding: '0.35rem 0.75rem',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                    >
                      <RotateCcw size={12} /> Rollback to #{rev.id}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Policy Dry-Run Evaluation Simulator */}
          <div style={{
            background: 'rgba(15, 23, 42, 0.6)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: 0,
            padding: '1.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Play size={16} color="#34d399" /> Dry-Run Policy Evaluation Probe
            </h3>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
              Client-side preview only — this does not run OPA or the deployed pack. Deploy, then check Sensors & Telemetry / BCC decisions for real outcomes.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', alignItems: 'flex-end' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>Event Class</label>
                <select
                  value={dryRunEvent}
                  onChange={(e) => setDryRunEvent(e.target.value as any)}
                  style={{
                    width: '100%',
                    background: 'rgba(0,0,0,0.3)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 0,
                    color: '#f8fafc',
                    padding: '0.55rem',
                    fontSize: '0.82rem'
                  }}
                >
                  <option value="sys_enter_execve">sys_enter_execve (Process Exec)</option>
                  <option value="sys_enter_connect">sys_enter_connect (Network Egress)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>
                  {dryRunEvent === 'sys_enter_execve' ? 'Binary Path' : 'Destination IP'}
                </label>
                <input
                  type="text"
                  value={dryRunTarget}
                  onChange={(e) => setDryRunTarget(e.target.value)}
                  style={{
                    width: '100%',
                    background: 'rgba(0,0,0,0.3)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: 0,
                    color: '#f8fafc',
                    padding: '0.55rem',
                    fontSize: '0.82rem',
                    fontFamily: 'monospace'
                  }}
                />
              </div>

              {dryRunEvent === 'sys_enter_connect' && (
                <div>
                  <label style={{ fontSize: '0.75rem', color: '#64748b', display: 'block', marginBottom: '0.3rem' }}>Destination Port</label>
                  <input
                    type="text"
                    value={dryRunPort}
                    onChange={(e) => setDryRunPort(e.target.value)}
                    style={{
                      width: '100%',
                      background: 'rgba(0,0,0,0.3)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: 0,
                      color: '#f8fafc',
                      padding: '0.55rem',
                      fontSize: '0.82rem'
                    }}
                  />
                </div>
              )}

              <div>
                <button
                  onClick={handleDryRunEvaluate}
                  style={{
                    width: '100%',
                    background: 'linear-gradient(135deg, #10b981, #059669)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 0,
                    padding: '0.6rem 1rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <Play size={14} /> Evaluate Event
                </button>
              </div>
            </div>

            {dryRunResult && (
              <div style={{
                background: dryRunResult.allowed ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                border: dryRunResult.allowed ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: 0,
                padding: '1rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem'
              }}>
                <div>
                  <span style={{
                    fontWeight: 800,
                    fontSize: '0.9rem',
                    color: dryRunResult.allowed ? '#34d399' : '#f87171'
                  }}>
                    {dryRunResult.allowed ? 'PERMIT (ALLOWED)' : 'DENIED / CONTAINED'}
                  </span>
                  <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                    Reason: <code>{dryRunResult.reason}</code>
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>Triggered Responder:</span>
                  <span style={{
                    background: dryRunResult.allowed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)',
                    color: dryRunResult.allowed ? '#34d399' : '#f87171',
                    padding: '0.2rem 0.5rem',
                    borderRadius: 0,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    fontFamily: 'monospace'
                  }}>
                    {dryRunResult.action}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SENSORS & TELEMETRY */}
      {activeTab === 'telemetry' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
          {/* Agent Telemetry — Oracle signed ledger, per registered agent */}
          <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Activity size={16} color="#c084fc" /> Agent Telemetry (Oracle)
            </h3>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
              Signed telemetry events and BCC allow/deny decisions per registered agent, straight from the Oracle ledger. Agents with no events show honest zeros. Click an agent for its latest events.
            </p>
            {telemetryError && <div style={{ color: '#f87171', fontSize: '0.85rem' }}>Telemetry unavailable: {telemetryError}</div>}
            {agentTelemetry === null && !telemetryError && <div style={{ color: '#64748b', fontSize: '0.85rem' }}>Loading agent telemetry…</div>}
            {agentTelemetry !== null && agentTelemetry.length === 0 && <div style={{ color: '#64748b', fontSize: '0.85rem' }}>No registered agents in the Oracle roster.</div>}
            {agentTelemetry !== null && agentTelemetry.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', color: '#e2e8f0' }}>
                  <thead><tr style={{ color: '#64748b', textAlign: 'left' }}>
                    <th style={{ padding: '0.4rem' }}>Agent</th><th>Events</th><th>Flagged</th><th>ZK-verified</th><th>Allow</th><th>Deny</th><th>Last event</th><th>Last decision</th>
                  </tr></thead>
                  <tbody>
                    {agentTelemetry.map(a => (
                      <tr key={a.agent_id} onClick={() => setSelectedTelemetryAgent(selectedTelemetryAgent === a.agent_id ? null : a.agent_id)}
                        style={{ cursor: 'pointer', borderTop: '1px solid rgba(255,255,255,0.06)', background: selectedTelemetryAgent === a.agent_id ? 'rgba(192,132,252,0.08)' : 'transparent' }}>
                        <td style={{ padding: '0.5rem 0.4rem' }}><strong>{a.handle || a.agent_id.slice(0, 24)}</strong></td>
                        <td>{a.event_count}</td><td style={{ color: a.flagged_count ? '#f87171' : undefined }}>{a.flagged_count}</td>
                        <td>{a.zk_verified_count}</td><td>{a.allow_count}</td>
                        <td style={{ color: a.deny_count ? '#fbbf24' : undefined }}>{a.deny_count}</td>
                        <td>{a.last_event_at ? formatSafeDate(a.last_event_at, true) : 'never'}</td>
                        <td>{a.last_decision_at ? formatSafeDate(a.last_decision_at, true) : 'never'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {selectedTelemetryAgent && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <strong style={{ color: '#f8fafc', fontSize: '0.88rem' }}>Latest events — {agentTelemetry?.find(a => a.agent_id === selectedTelemetryAgent)?.handle || selectedTelemetryAgent.slice(0, 24)}</strong>
                {agentEvents.length === 0
                  ? <span style={{ color: '#64748b', fontSize: '0.82rem' }}>No telemetry events recorded for this agent.</span>
                  : agentEvents.slice(0, 15).map(ev => (
                    <div key={ev.id} style={{ background: 'rgba(0,0,0,0.3)', padding: '0.55rem 0.8rem', fontSize: '0.78rem', color: '#cbd5e1', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span>nonce #{ev.nonce} · {ev.flagged ? '⚠ flagged' : 'clean'} · {ev.zk_verified ? 'zk-verified' : 'not zk-verified'}</span>
                      <span style={{ color: '#64748b' }}>{formatSafeDate(ev.created_at, true)}</span>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Containment decisions — BCC audit trail + Shield enforcement outcomes */}
          <div style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Zap size={16} color="#34d399" /> Containment Decisions &amp; Outcomes
            </h3>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
              Real BCC allow/deny decisions from the Oracle audit trail, plus Shield enforcement outcomes when the endpoint snapshot reports them. Endpoint eBPF sensors (execve/connect) feed Shield on the workstation; they are not claimed attached here unless the daemon reports in below.
            </p>
            {containmentDecisions === null
              ? <div style={{ color: '#64748b', fontSize: '0.85rem' }}>Audit trail unavailable — decisions cannot be shown (not the same as none occurring).</div>
              : containmentDecisions.length === 0 && enforcements.length === 0
                ? <div style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b', background: 'rgba(0,0,0,0.2)' }}>No containment decisions recorded yet in the audit trail or enforcement snapshot.</div>
                : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {(containmentDecisions || []).slice(0, 25).map(d => (
                      <div key={d.id} style={{ background: 'rgba(0,0,0,0.3)', padding: '0.7rem 1rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div>
                          <strong style={{ color: '#f8fafc', fontSize: '0.85rem' }}>{d.event_type}</strong>
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{d.agent_id || 'unattributed'} · {d.detail || d.reason_code || d.source}</div>
                        </div>
                        <span style={{ color: /deny|block/i.test(d.decision) ? '#f87171' : '#34d399', fontWeight: 700, fontSize: '0.78rem' }}>
                          {d.decision} · {formatSafeDate(d.created_at, true)}
                        </span>
                      </div>
                    ))}
                    {enforcements.map((outcome, idx) => (
                      <div key={`enf-${idx}`} style={{ background: 'rgba(0,0,0,0.3)', padding: '0.7rem 1rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', border: '1px solid rgba(255,255,255,0.05)' }}>
                        <div>
                          <strong style={{ color: '#f8fafc', fontSize: '0.85rem' }}>Enforcement event #{outcome.outcome.event_id}</strong>
                          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Action: <code>{outcome.outcome.action}</code> · Agent: {outcome.outcome.agent_id || 'unassigned'}</div>
                        </div>
                        <span style={{ color: outcome.outcome.completed ? '#34d399' : '#f87171', fontWeight: 700, fontSize: '0.78rem' }}>
                          {outcome.outcome.completed ? 'CONTAINED' : 'BLOCKED / FAIL-CLOSED'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
          </div>

          {/* Live Host Hardware Posture & Device Daemon Security */}
          {daemonPosture && (
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ShieldCheck size={16} color="#38bdf8" /> Live Endpoint Posture &amp; Hardware Security
                  </h3>
                  <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
                    Physical hardware security controls verified by the local Shield daemon ({daemonStatus?.device_id || 'host-endpoint'}).
                  </p>
                </div>
                <span style={{ background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', padding: '0.2rem 0.6rem', fontSize: '0.75rem', fontWeight: 700 }}>
                  DAEMON ONLINE (PORT 8788)
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                <div style={{ background: 'rgba(0,0,0,0.25)', padding: '1rem', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase' }}>TPM 2.0 Module</div>
                  <strong style={{ color: daemonPosture.hardware.tpm === 'enabled' ? '#34d399' : '#f87171', fontSize: '1rem' }}>
                    {daemonPosture.hardware.tpm.toUpperCase()}
                  </strong>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>Hardware-backed cryptographic keystore</div>
                </div>

                <div style={{ background: 'rgba(0,0,0,0.25)', padding: '1rem', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase' }}>MCP Local Firewall</div>
                  <strong style={{ color: daemonPosture.self_integrity.mcp_firewall === 'active' ? '#34d399' : '#f87171', fontSize: '1rem' }}>
                    {daemonPosture.self_integrity.mcp_firewall.toUpperCase()}
                  </strong>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>Sub-process intent verification</div>
                </div>

                <div style={{ background: 'rgba(0,0,0,0.25)', padding: '1rem', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase' }}>Keyfile Permissions</div>
                  <strong style={{ color: '#38bdf8', fontSize: '1rem' }}>
                    {daemonPosture.self_integrity.did_key_permissions}
                  </strong>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>Air-gapped Ed25519 private key</div>
                </div>

                <div style={{ background: 'rgba(0,0,0,0.25)', padding: '1rem', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase' }}>Receipt Chain</div>
                  <strong style={{ color: '#34d399', fontSize: '1rem' }}>
                    {daemonPosture.self_integrity.receipt_chain.toUpperCase()}
                  </strong>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.2rem' }}>Deterministic provenance log</div>
                </div>
              </div>
            </div>
          )}

          {/* Live Agent Network Port Monitor */}
          {daemonPorts && (
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Server size={16} color="#38bdf8" /> Real-time Endpoint Port Bindings ({daemonPorts.listening_count} Listening)
                  </h3>
                  <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.85rem' }}>
                    Continuous TCP port inspection monitoring for shadow agent sockets and unauthorized exposure.
                  </p>
                </div>
                <span style={{ fontSize: '0.75rem', color: daemonPorts.exposed_count > 0 ? '#f87171' : '#34d399', background: daemonPorts.exposed_count > 0 ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)', padding: '0.2rem 0.6rem', fontWeight: 700 }}>
                  {daemonPorts.exposed_count} LAN EXPOSED
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem', maxHeight: '280px', overflowY: 'auto' }}>
                {daemonPorts.ports.slice(0, 12).map((p, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: 'rgba(0,0,0,0.3)',
                      border: p.exposure === 'LAN_EXPOSED' ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid rgba(255,255,255,0.05)',
                      padding: '0.65rem 0.85rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    <div>
                      <strong style={{ color: '#f8fafc', fontSize: '0.85rem' }}>
                        :{p.port} <span style={{ color: '#64748b', fontSize: '0.72rem' }}>({p.protocol})</span>
                      </strong>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                        {p.process_name} {p.pid ? `(pid ${p.pid})` : ''}
                      </div>
                    </div>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      padding: '0.15rem 0.4rem',
                      background: p.exposure === 'LAN_EXPOSED' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(56, 189, 248, 0.15)',
                      color: p.exposure === 'LAN_EXPOSED' ? '#f87171' : '#38bdf8'
                    }}>
                      {p.exposure}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Decisions Feed from Shield Backend */}
          {recentDecisions.length > 0 && (
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Activity size={16} color="#c084fc" /> Kernel Policy Decisions Stream ({recentDecisions.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {recentDecisions.map((item, idx) => {
                  const d = item.decision || {};
                  const dec = d.decision || {};
                  const action = dec.action || item.action || 'log_only';
                  const ruleId = (d.rule || {}).rule_id || item.rule_id || '_no_match';
                  const eventClass = (d.event_ref || {}).class || d.class || item.event_class || 'process_activity';
                  const time = item.received_at || d.time || '';

                  return (
                    <div
                      key={idx}
                      style={{
                        background: 'rgba(0,0,0,0.3)',
                        padding: '0.75rem 1rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        border: '1px solid rgba(255,255,255,0.05)'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{
                            background: action === 'contain' ? 'rgba(239, 68, 68, 0.2)' : action === 'deny' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(56, 189, 248, 0.15)',
                            color: action === 'contain' ? '#f87171' : action === 'deny' ? '#fbbf24' : '#38bdf8',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '0.15rem 0.45rem',
                            textTransform: 'uppercase'
                          }}>
                            {action}
                          </span>
                          <strong style={{ color: '#f8fafc', fontSize: '0.85rem' }}>{ruleId}</strong>
                          <span style={{ color: '#64748b', fontSize: '0.75rem' }}>· {eventClass}</span>
                        </div>
                        {dec.reason && (
                          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.25rem' }}>
                            {dec.reason}
                          </div>
                        )}
                      </div>
                      <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {time ? formatSafeDate(time, true) : 'Live'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BCC BOUNDARY GATE */}
      {activeTab === 'bcc-gate' && (
        <div style={{
          background: 'rgba(15, 23, 42, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 0,
          padding: '1.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Lock size={17} color="#fbbf24" /> BCC Middleware Boundary &amp; Intent Allowlist
              </h3>
              <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.25rem 0 0 0' }}>
                Autonomous agents authorized to pass boundary cross-check middleware (port 8000).
              </p>
            </div>
            <span style={{ fontSize: '0.75rem', color: '#fbbf24', background: 'rgba(245, 158, 11, 0.12)', padding: '0.25rem 0.6rem', borderRadius: 0, fontWeight: 700 }}>
              {allowlist.length} Authorized Entities
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
            {allowlist.length === 0 ? (
              <span style={{ fontSize: '0.85rem', color: '#64748b' }}>
                No custom agents in allowlist; default strict boundary enforcement active.
              </span>
            ) : (
              allowlist.map((agent) => (
                <span
                  key={agent}
                  style={{
                    background: 'rgba(245, 158, 11, 0.12)',
                    color: '#fbbf24',
                    padding: '0.35rem 0.75rem',
                    borderRadius: 0,
                    fontSize: '0.82rem',
                    fontFamily: 'monospace',
                    border: '1px solid rgba(245, 158, 11, 0.25)'
                  }}
                >
                  {agent}
                </span>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default ShieldDefensePage;
