import React, { useState } from 'react';
import {
  Users,
  Shield,
  KeyRound,
  CheckCircle2,
  Copy,
  ExternalLink,
  Search,
  MessageSquare,
  Globe,
  Radio,
  FileCode,
  Sparkles,
  Layers,
  ArrowUpRight,
  RefreshCw,
  PlusCircle,
  Cpu,
  ShieldCheck,
  Laptop,
  Stethoscope,
  History,
  Coins,
} from 'lucide-react';
import { useDashboard, type Agent } from '../context/DashboardContext';
import { Agent0Explorer } from '../components/agent0/Agent0Explorer';
import { Agent0A2ADispatcher } from '../components/agent0/Agent0A2ADispatcher';
import { RegisterAgentModal } from '../components/ui/RegisterAgentModal';
import { ClaimAgentModal } from '../components/ui/ClaimAgentModal';
import { Agent0RegisterModal } from '../components/agent0/Agent0RegisterModal';
import { DeviceAgentsRoster } from '../components/ui/DeviceAgentsRoster';
import { FleetOverview } from '../components/fleet/FleetOverview';
import { FleetEvidenceTable } from '../components/fleet/FleetEvidenceTable';
import { AnchoredBehaviorViewer } from '../components/ui/AnchoredBehaviorViewer';
import { ProtocolDoctorCard } from '../components/ui/ProtocolDoctorCard';
import { StakeItkModal } from '../components/agent0/StakeItkModal';
import { type DeviceAgentStatus } from '../services/deviceAgents';
import { type Agent0Record } from '../services/agent0';
import { BASE_SEPOLIA_CHAIN_ID, EXPLORER_URL } from '../constants';
import { BASE_SEPOLIA_IDENTITY_REGISTRY } from '../services/agent0';


const short = (val?: string | null, start = 12, end = 8) => {
  if (!val) return 'Unavailable';
  if (val.length <= start + end + 1) return val;
  return `${val.slice(0, start)}…${val.slice(-end)}`;
};

export function AgentIdentityHubPage() {
  const { agents, selectedAgent, setSelectedAgent } = useDashboard();
  const [activeTab, setActiveTab] = useState<'device' | 'fleet' | 'agent0' | 'anchors' | 'doctor' | 'a2a' | 'architecture'>('device');
  const [copiedDid, setCopiedDid] = useState<string | null>(null);

  // Modals
  const [registerOpen, setRegisterOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [mintOpen, setMintOpen] = useState(false);
  const [a2aModalOpen, setA2aModalOpen] = useState(false);
  const [stakeOpen, setStakeOpen] = useState(false);
  const [stakeRecord, setStakeRecord] = useState<Agent0Record | null>(null);

  const handleStakeDeviceAgent = (deviceAgent: DeviceAgentStatus) => {
    const passport = deviceAgent.erc8004 || deviceAgent.erc8004Identities[0] || null;
    setStakeRecord({
      agentId: `device:${deviceAgent.handle}`,
      tokenId: passport?.token_id || '',
      chainId: passport?.chain_id || BASE_SEPOLIA_CHAIN_ID,
      name: deviceAgent.name,
      description: `${deviceAgent.deploymentScope} fleet agent · placement: ${deviceAgent.runtime} · sources: ${deviceAgent.sources.join(', ') || 'not reported'}`,
      image: null,
      agentURI: passport?.registration_uri || '',
      // No fallback wallet: an agent with no controller reported must not be
      // staked under an invented address.
      owner: passport?.nft_owner || deviceAgent.ethAddress || '',
      walletAddress: passport?.agent_wallet || deviceAgent.ethAddress || '',
      active: true,
      x402Support: false,
      services: [],
      registrations: [],
      trustModels: ['integrity-attestation'],
      integrityDid: deviceAgent.id,
      bindingStatus: passport?.binding_state,
      isConfinedWallet: true,
    });
    setStakeOpen(true);
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDid(id);
      setTimeout(() => setCopiedDid(null), 2000);
    } catch (e) {
      console.warn('Clipboard failed', e);
    }
  };

  return (
    <div className="agent-identity-hub-page" style={{ padding: '1rem 1.25rem', maxWidth: '1360px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Header Banner */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(0, 229, 255, 0.08) 0%, rgba(99, 102, 241, 0.06) 100%)',
        border: '1px solid rgba(0, 229, 255, 0.2)',
        borderRadius: 0,
        padding: '1rem 1.1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.7rem',
        position: 'relative',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.2)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
              <span style={{
                background: 'rgba(0, 229, 255, 0.15)',
                color: '#00e5ff',
                padding: '0.2rem 0.65rem',
                borderRadius: 0,
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase'
              }}>
                Identity Core & Passports
              </span>
              <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                Base Sepolia ({BASE_SEPOLIA_CHAIN_ID}) · Ed25519 Pure
              </span>
            </div>
            <h1 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0, letterSpacing: '-0.02em', color: '#f8fafc' }}>
              Autonomous Agent Identity Architecture
            </h1>
            <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: '0.3rem 0 0 0', maxWidth: '820px', lineHeight: 1.45 }}>
              Cryptographically verified autonomous agents across Antigravity, Claude Code, and Codex. Bound to on-chain Base Sepolia ERC-8004 public passports, isolated Ed25519 keypairs, and real-time BCC intent containment.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              onClick={() => setMintOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 0.8rem',
                borderRadius: 0,
                background: 'linear-gradient(135deg, #00e5ff, #0284c7)',
                color: '#03121d',
                fontWeight: 700,
                fontSize: '0.85rem',
                border: 'none',
                cursor: 'pointer',
                boxShadow: '0 4px 14px rgba(0, 229, 255, 0.3)'
              }}
            >
              <PlusCircle size={16} /> Mint ERC-8004
            </button>
            <button
              onClick={() => setRegisterOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 0.75rem',
                borderRadius: 0,
                background: 'rgba(255, 255, 255, 0.05)',
                color: '#f8fafc',
                fontWeight: 600,
                fontSize: '0.85rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                cursor: 'pointer'
              }}
            >
              Register DID
            </button>
            <button
              onClick={() => setClaimOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.45rem 0.75rem',
                borderRadius: 0,
                background: 'rgba(255, 255, 255, 0.05)',
                color: '#f8fafc',
                fontWeight: 600,
                fontSize: '0.85rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                cursor: 'pointer'
              }}
            >
              Claim Ownership
            </button>
          </div>
        </div>

        {/* Identity Registry Bar */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          paddingTop: '1rem',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Base Sepolia Registry</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
              <code style={{ fontSize: '0.85rem', color: '#00e5ff', fontFamily: 'monospace' }}>
                {short(BASE_SEPOLIA_IDENTITY_REGISTRY, 10, 6)}
              </code>
              <a
                href={`${EXPLORER_URL}/address/${BASE_SEPOLIA_IDENTITY_REGISTRY}`}
                target="_blank"
                rel="noreferrer"
                style={{ color: '#64748b', display: 'flex', alignItems: 'center' }}
                title="View on Basescan"
              >
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Selected Agent</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
              <strong style={{ color: '#38bdf8', fontSize: '0.9rem' }}>
                {selectedAgent?.alias || selectedAgent?.name || 'Select an agent below'}
              </strong>
              <span style={{ color: '#94a3b8', fontSize: '0.72rem' }}>
                passport token shown on its fleet card
              </span>
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Sovereign Actor Model</span>
            <div style={{ marginTop: '0.2rem' }}>
              <span style={{ color: '#a78bfa', fontSize: '0.85rem', fontWeight: 600 }}>Policy-Confined SovereignAgent</span>
            </div>
          </div>
          <div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>DID Service Backlink</span>
            <div style={{ marginTop: '0.2rem' }}>
              <span style={{ color: '#34d399', fontSize: '0.85rem', fontWeight: 600 }}>RFC 8785 canonical JSON</span>
            </div>
          </div>
        </div>
      </div>


      {/* Registration workflow: one guided path, Oracle then ERC-8004 */}
      <div style={{
        display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem',
        padding: '0.65rem 0.85rem', border: '1px solid rgba(0,229,255,0.18)',
        background: 'rgba(15,23,42,0.6)', fontSize: '0.82rem', color: '#cbd5e1',
      }}>
        <strong style={{ color: '#f8fafc' }}>Register an agent:</strong>
        <span>1. Generate/import Ed25519 key (DID = key hash)</span><span style={{ color: '#475569' }}>→</span>
        <span>2. Register with the Oracle (signed proof, gasless)</span><span style={{ color: '#475569' }}>→</span>
        <span>3. Optional on-chain AgentRegistry record</span><span style={{ color: '#475569' }}>→</span>
        <span>4. Mint ERC-8004 passport + bind at Oracle</span>
        <button onClick={() => setRegisterOpen(true)} style={{
          marginLeft: 'auto', padding: '0.45rem 0.85rem', borderRadius: 0, border: 'none',
          background: 'linear-gradient(135deg, #00e5ff, #0284c7)', color: '#03121d',
          fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer',
        }}>Start registration</button>
      </div>

      {/* Account fleet: one projection, no hardcoded roster */}
      <FleetOverview selectedAgent={selectedAgent} onSelectAgent={setSelectedAgent} />

      {/* Navigation Sub-Tabs */}
      <div style={{
        display: 'flex',
        gap: '0.5rem',
        borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
        paddingBottom: '0.75rem',
        marginTop: '0.5rem',
        flexWrap: 'wrap'
      }}>
        <button
          type="button"
          onClick={() => setActiveTab('device')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'device' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'device' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <Laptop size={16} /> Device Agents & Wallets
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('anchors')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'anchors' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'anchors' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <History size={16} /> Anchored Behavior & BCC
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('doctor')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'doctor' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'doctor' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <Stethoscope size={16} /> Protocol Doctor
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fleet')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'fleet' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'fleet' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <Layers size={16} /> Scoped Namespaces ({agents.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('agent0')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'agent0' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'agent0' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <Globe size={16} /> Agent0 Universal Directory
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('a2a')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'a2a' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'a2a' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <Radio size={16} /> A2A Dispatcher
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('architecture')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 1.15rem',
            borderRadius: 0,
            border: 'none',
            background: activeTab === 'architecture' ? 'rgba(0, 229, 255, 0.12)' : 'transparent',
            color: activeTab === 'architecture' ? '#00e5ff' : '#94a3b8',
            fontWeight: 600,
            fontSize: '0.9rem',
            cursor: 'pointer'
          }}
        >
          <FileCode size={16} /> Proofs & Backlinks
        </button>
      </div>

      {/* Sub-Tab Content */}
      {activeTab === 'device' && (
        <DeviceAgentsRoster
          onStakeAgent={handleStakeDeviceAgent}
          onViewAnchors={() => setActiveTab('anchors')}
        />
      )}

      {activeTab === 'anchors' && (
        <AnchoredBehaviorViewer />
      )}

      {activeTab === 'doctor' && (
        <ProtocolDoctorCard />
      )}
      {activeTab === 'fleet' && <FleetEvidenceTable />}

      {activeTab === 'agent0' && (
        <div>
          <Agent0Explorer />
        </div>
      )}

      {activeTab === 'a2a' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* A2A Topology Hero */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(14, 165, 233, 0.06) 100%)',
            border: '1px solid rgba(16, 185, 129, 0.2)',
            borderRadius: 0,
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                  <span style={{
                    background: 'rgba(16, 185, 129, 0.15)',
                    color: '#34d399',
                    padding: '0.2rem 0.6rem',
                    borderRadius: 0,
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase'
                  }}>
                    Agent-to-Agent Protocol
                  </span>
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                    RFC 8785 Canonical JSON · Mutual Ed25519 DID Auth
                  </span>
                </div>
                <h3 style={{ margin: 0, fontSize: '1.4rem', color: '#f8fafc', fontWeight: 800 }}>
                  Cryptographic A2A Inter-Agent Mesh
                </h3>
                <p style={{ margin: '0.4rem 0 0 0', color: '#94a3b8', fontSize: '0.9rem', maxWidth: '800px', lineHeight: 1.6 }}>
                  Direct peer-to-peer verification and capability delegation across isolated agent harnesses. Enables deterministic telemetry streaming, canary policy distribution, and micro-task dispatch without shared master keys.
                </p>
              </div>

              <button
                onClick={() => setA2aModalOpen(true)}
                style={{
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 0,
                  padding: '0.7rem 1.4rem',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)'
                }}
              >
                <Cpu size={16} />
                Dispatch A2A Task
              </button>
            </div>
          </div>

          {/* Secure Channels Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(480px, 1fr))', gap: '1.5rem' }}>
            {/* Shield Pair A2A Channel */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <ShieldCheck size={20} color="#34d399" />
                  <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#f8fafc' }}>
                    Shield Defense Secure A2A Channel
                  </span>
                </div>
                <span style={{
                  background: 'rgba(16, 185, 129, 0.15)',
                  color: '#34d399',
                  padding: '0.2rem 0.6rem',
                  borderRadius: 0,
                  fontSize: '0.75rem',
                  fontWeight: 700
                }}>
                  MUTUAL DID AUTH
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: 0, border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.95rem' }}>xibalba.shield</div>
                  <div style={{ fontSize: '0.75rem', color: '#34d399' }}>Jev Classifier · Edge Daemon</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace' }}>edge daemon DID on fleet card</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '0 1rem' }}>
                  <span style={{ fontSize: '0.65rem', color: '#34d399', letterSpacing: '0.08em', fontWeight: 700 }}>A2A ENVELOPE</span>
                  <div style={{ width: '80px', height: '2px', background: 'linear-gradient(90deg, #10b981, #00e5ff)', margin: '4px 0' }} />
                  <span style={{ fontSize: '0.62rem', color: '#94a3b8' }}>RFC 8785 Ed25519</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.95rem' }}>xibalba.hermes</div>
                  <div style={{ fontSize: '0.75rem', color: '#38bdf8' }}>Hermes Reasoning · Fleet Coordinator</div>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace' }}>guardian DID on fleet card</div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', fontSize: '0.82rem', color: '#cbd5e1' }}>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                  <span style={{ color: '#34d399', fontWeight: 700 }}>▲ Uplink:</span>
                  <span>High-velocity eBPF <code>sys_enter_execve</code> telemetry &amp; <code>freeze_process</code> containment events stream from local edge to cloud.</span>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                  <span style={{ color: '#38bdf8', fontWeight: 700 }}>▼ Downlink:</span>
                  <span>Hermes distributes signed OPA canary policy bundles and fleet-wide threat mitigation directives down to edge daemons.</span>
                </div>
              </div>
            </div>

            {/* Triad A2A Channel */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(0, 229, 255, 0.3)',
              borderRadius: 0,
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Cpu size={20} color="#00e5ff" />
                  <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#f8fafc' }}>
                    Engineering Triad A2A Federation
                  </span>
                </div>
                <span style={{
                  background: 'rgba(0, 229, 255, 0.15)',
                  color: '#00e5ff',
                  padding: '0.2rem 0.6rem',
                  borderRadius: 0,
                  fontSize: '0.75rem',
                  fontWeight: 700
                }}>
                  FEDERATED
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(0,0,0,0.3)', padding: '1rem', borderRadius: 0, border: '1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.95rem' }}>agy</div>
                  <div style={{ fontSize: '0.75rem', color: '#00e5ff' }}>Orchestrator</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.95rem' }}>xibalba.claude</div>
                  <div style={{ fontSize: '0.75rem', color: '#f59e0b' }}>Code Author</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: '#f8fafc', fontSize: '0.95rem' }}>quant</div>
                  <div style={{ fontSize: '0.75rem', color: '#a855f7' }}>Verification</div>
                </div>
              </div>

              <div style={{ fontSize: '0.82rem', color: '#cbd5e1', lineHeight: 1.5 }}>
                Subagent delegation, cross-worktree code verification, and multi-agent consensus are signed via explicit A2A capability envelopes anchored to the Integrity Oracle.
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'architecture' && (
        <div style={{
          background: 'rgba(15, 23, 42, 0.5)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 0,
          padding: '2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.5rem'
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#f8fafc' }}>
              3-Tier Modular Agent0 & ERC-8004 Architecture
            </h3>
            <p style={{ color: '#94a3b8', fontSize: '0.9rem', marginTop: '0.35rem', lineHeight: 1.6 }}>
              How offline Ed25519 DIDs bind directly to Base Sepolia on-chain ERC-8004 identity NFTs and policy-confined SovereignAgent wallets.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
            <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: 0, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
              <span style={{ fontSize: '0.75rem', color: '#38bdf8', fontWeight: 700, textTransform: 'uppercase' }}>Tier 0</span>
              <h4 style={{ margin: '0.4rem 0', color: '#f8fafc' }}>Pure Ed25519 DID</h4>
              <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: 0, lineHeight: 1.5 }}>
                Gas-free, local cryptographic identity (<code style={{ color: '#00e5ff' }}>did:integrity:&lt;sha256&gt;</code>). Used for instant offline signing, process attribution, and local telemetry.
              </p>
            </div>

            <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: 0, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
              <span style={{ fontSize: '0.75rem', color: '#a78bfa', fontWeight: 700, textTransform: 'uppercase' }}>Tier 1</span>
              <h4 style={{ margin: '0.4rem 0', color: '#f8fafc' }}>On-Chain SovereignAgent</h4>
              <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: 0, lineHeight: 1.5 }}>
                Policy-confined actor wallet bound in the Integrity Oracle AgentRegistry. Controls smart contract execution with strict drawdown guardrails.
              </p>
            </div>

            <div style={{ background: 'rgba(0, 0, 0, 0.3)', padding: '1.25rem', borderRadius: 0, border: '1px solid rgba(255, 255, 255, 0.05)' }}>
              <span style={{ fontSize: '0.75rem', color: '#34d399', fontWeight: 700, textTransform: 'uppercase' }}>Tier 2</span>
              <h4 style={{ margin: '0.4rem 0', color: '#f8fafc' }}>ERC-8004 Public Passport</h4>
              <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: 0, lineHeight: 1.5 }}>
                Standardized on-chain identity NFT with two-way DID backlink. Discovered by universal AI agent explorers and compliant with HTTP 402 micro-settlement.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {registerOpen && (
        <RegisterAgentModal
          isOpen={registerOpen}
          onClose={() => setRegisterOpen(false)}
          onSuccess={() => setRegisterOpen(false)}
        />
      )}
      {claimOpen && (
        <ClaimAgentModal
          isOpen={claimOpen}
          defaultDid={selectedAgent?.id}
          onClose={() => setClaimOpen(false)}
          onSuccess={() => setClaimOpen(false)}
        />
      )}
      {mintOpen && (
        <Agent0RegisterModal
          isOpen={mintOpen}
          onClose={() => setMintOpen(false)}
          onSuccess={() => setMintOpen(false)}
        />
      )}
      <Agent0A2ADispatcher
        isOpen={a2aModalOpen}
        onClose={() => setA2aModalOpen(false)}
      />
      <StakeItkModal
        isOpen={stakeOpen}
        onClose={() => setStakeOpen(false)}
        record={stakeRecord}
      />
    </div>
  );
}
