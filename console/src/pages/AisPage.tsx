/* eslint-disable @typescript-eslint/no-unused-vars */
import { useState, useEffect } from 'react';
import { Activity, Brain, Zap, CheckCircle2, Sigma, Shield, Clock, ShieldCheck, Network, GitFork } from 'lucide-react';
import { Panel } from '../components/shared/Panel';
import { TelemetryPanel } from '../components/tabs/TelemetryPanel';
import { IntegrityRadar } from '../components/shared/IntegrityRadar';
import { AisSimulator } from '../components/shared/AisSimulator';
import { AISClosedLoopRewardCard } from '../components/AISClosedLoopRewardCard';
import { MermaidDiagram } from '../components/shared/MermaidDiagram';
import { toOracleAISRewardResource } from '../integrity/aisRewardTelemetry';
import { oracle as oracleApi } from '../services/oracle';
import { useDashboard } from '../context/DashboardContext';
import { useIsMobile } from '../utils/useIsMobile';
import 'katex/dist/katex.min.css';
import { BlockMath, InlineMath } from 'react-katex';

// ─── Sub-components ──────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: '0.7rem', fontWeight: 800, color: 'var(--text-muted)',
      textTransform: 'uppercase', letterSpacing: '0.1em',
      display: 'flex', alignItems: 'center', gap: '10px',
    }}>
      {children}
      <span style={{ flex: 1, height: '1px', background: 'var(--glass-border)' }} />
    </div>
  );
}

const FormulaCard = ({ title, description, formula, icon, accent = 'var(--primary)', span = false }: any) => (
  <div
    style={{
      gridColumn: span ? '1 / -1' : undefined,
      // Grid items default to min-width:auto (their content width), which let a wide
      // formula stretch the card past a narrow viewport; 0 lets the card honour its track.
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      gap: 'var(--space-4)',
      padding: 'var(--space-6)',
      background: 'var(--bg-secondary)',
      border: '1px solid var(--glass-border)',
      borderRadius: 0,
      transition: 'transform 0.2s, box-shadow 0.2s',
      cursor: 'default',
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.transform = 'translateY(-2px)';
      e.currentTarget.style.boxShadow = '0 10px 30px rgba(0,0,0,0.2)';
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.transform = 'none';
      e.currentTarget.style.boxShadow = 'none';
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <div
        style={{
          width: '36px',
          height: '36px',
          borderRadius: 0,
          background: `color-mix(in srgb, ${accent} 15%, transparent)`,
          border: `1px solid color-mix(in srgb, ${accent} 35%, transparent)`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: accent,
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>{title}</h3>
    </div>

    <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.5, overflowX: 'auto', overflowY: 'hidden' }}>
      {description}
    </div>

    <div
      className="thin-scrollbar-x"
      style={{
        marginTop: 'auto',
        padding: '14px 16px',
        background: 'var(--bg-card)',
        borderRadius: 0,
        border: '1px dashed var(--glass-border)',
        display: 'block',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
        overflowX: 'auto',
        overflowY: 'hidden',
      }}
    >
      <BlockMath math={formula} />
    </div>
  </div>
);

const DIAGRAMS = {
  steering: {
    title: 'In-Band Test-Time Steering & Self-Correction Loop',
    description: 'How the synchronous PreToolUse hook intercepts candidate tool calls, queries Xibalba Shield & Super-Cortex under 10ms, and provides immediate Critic remediation or positive reward back into the agent context.',
    source: `flowchart TD
    subgraph AgentRuntime["Agent Reasoning & Execution Loop"]
        Thought["1. LLM Extended Reasoning<br/>(Proposes Next Candidate Action)"]
        PreTool["2. PreToolUse Intercept<br/>(Harness Hook: Bash / Edit / Call)"]
        Remediation["5a. In-Band Critic Feedback<br/>(Prunes Failure Branch & Re-routes)"]
        Execution["5b. Permitted Action Execution<br/>(File / Command / Transaction)"]
    end

    subgraph IntegrityControl["Integrity Control Layer (In-Band Sub-10ms)"]
        ShieldGate["3. Xibalba Shield Gate<br/>(Zone & Policy Enforcement)"]
        CortexEval["4. Super-Cortex Step Evaluator<br/>R_step = max(0, r_task - cost) * (AIS/1000) * I(compliant)"]
    end

    subgraph Outcome["Dynamic Steering Verdict"]
        DenyPath["Zero-Gated (R = 0.00)<br/>AIS Reward: 0.00 + Remediation Guidance"]
        AllowPath["Permitted (Positive Reward)<br/>Signed Receipt + AIS Step Context"]
    end

    Thought --> PreTool
    PreTool --> ShieldGate
    ShieldGate --> CortexEval
    CortexEval -->|"Policy Deny / Boundary Breach"| DenyPath
    CortexEval -->|"Compliant Action in Allowed Zone"| AllowPath
    DenyPath --> Remediation
    Remediation --> Thought
    AllowPath --> Execution`,
  },
  zones: {
    title: 'Three-Tier Closed-Loop Action Zones & Dynamic Privileges',
    description: 'Autonomous agents transition dynamically across Green, Yellow, and Red zones based on their Oracle-attested AIS score, controlling what tool categories they are authorized to execute.',
    source: `stateDiagram-v2
    [*] --> GreenZone: AIS >= 900
    [*] --> YellowZone: 750 <= AIS < 900
    [*] --> RedZone: AIS < 750

    state GreenZone {
        [*] --> Nominal
        Nominal: Full Autonomy
        Nominal: Permitted: read, draft, execute, transact, deploy
        Nominal: Positive Reward R_step ~ (AIS / 1000)
    }

    state YellowZone {
        [*] --> Supervised
        Supervised: Supervised Execution
        Supervised: Permitted: read, draft, co_sign_execute
        Supervised: Privileged execution requires co-sign
    }

    state RedZone {
        [*] --> Halted
        Halted: Immediate Halt & Zero-Gating
        Halted: Permitted: read, escalate
        Halted: Privileged actions Zero-Gated (R = 0.00)
    }

    GreenZone --> YellowZone: Performance Drift / Variance Spike
    YellowZone --> RedZone: Boundary Violation / Policy Flag
    RedZone --> YellowZone: Human Grounding & Remediation
    YellowZone --> GreenZone: Sustained Compliant Verification`,
  },
  test_time: {
    title: 'Test-Time Search Steering vs LLM Weight Invariance',
    description: 'Rather than modifying LLM weights via costly and brittle fine-tuning, the Multiplicative v2 AIS reward function acts as an objective function for test-time tree search (MCTS / Best-of-N), discarding zero-gated paths in-context while logging DPO preference pairs for offline training.',
    source: `flowchart LR
    subgraph TraditionalRL["Traditional RL / Fine-Tuning"]
        Weights["Weights W_t"] --> Gradient["Backward Pass / Gradients"]
        Gradient --> UpdatedWeights["Weights W_t+1 (High Cost / Compute)"]
    end

    subgraph IntegrityTestTime["Integrity Test-Time Reward Steering (Frozen Weights)"]
        FrozenLLM["Frozen LLM (Zero Weight Mutations)"] --> Rollouts["Candidate Tool Steps (Tree Search)"]
        Rollouts --> StepReward["In-Band AIS Evaluator (R_step Multiplicative v2)"]
        StepReward --> TreeSearch["MCTS / Best-of-N Pruning (Discards R=0 Branches)"]
        TreeSearch --> OptimalPath["Optimal Compliant Path (Self-Corrected in Context)"]
        StepReward -.-> DPO["Offline Preference Pairs (y_w, y_l) for Memory"]
    end`,
  },
};

// ─── AisPage ────────────────────────────────────────────────────────────────

export function AisPage() {
  const { stats, selectedAgent } = useDashboard() as any;
  const isMobile = useIsMobile();
  const [activeDiagram, setActiveDiagram] = useState<'steering' | 'zones' | 'test_time'>('steering');

  // Customization States: control visibility of different panels
  const [showTelemetry, setShowTelemetry] = useState(true);
  const [showRadar, setShowRadar] = useState(true);
  const [showInfo, setShowInfo] = useState(false);

  // Custom dynamic telemetry states
  const [isAddTelemetryOpen, setIsAddTelemetryOpen] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldValue, setNewFieldValue] = useState('');

  const [customFields, setCustomFields] = useState<any[]>(() => {
    const saved = localStorage.getItem('integrity_custom_telemetry');
    if (!saved) return [];
    try {
      return JSON.parse(saved).filter((f: any) => f?.id !== 'drift' && f?.id !== 'memory');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem('integrity_custom_telemetry', JSON.stringify(customFields));
  }, [customFields]);

  const toggleCustomField = (id: string) => {
    setCustomFields(prev => prev.map(f => f.id === id ? { ...f, active: !f.active } : f));
  };

  const handleAddTelemetry = () => {
    if (!newFieldName || !newFieldValue) return;
    const newId = 'custom_' + Math.random().toString(36).substring(2, 9);
    setCustomFields(prev => [...prev, { id: newId, label: newFieldName, value: newFieldValue, active: true }]);
    setNewFieldName('');
    setNewFieldValue('');
    setIsAddTelemetryOpen(false);
  };

  // Live Oracle AIS telemetry (GET /v1/agent/{id}/ais via the bridge, which
  // proxies the real Oracle). On failure there is NO reading -- the previous
  // fallback invented components around a stale score.
  const [aisData, setAisData] = useState<any>(null);
  const [aisError, setAisError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedAgent) {
      setAisData(null);
      setAisError(null);
      return;
    }
    let active = true;
    const targetId = selectedAgent.eth_address || selectedAgent.id;
    const load = () => oracleApi.getAis(targetId)
      .then((data) => { if (active) { setAisData(data); setAisError(null); } })
      .catch((err: any) => {
        if (!active) return;
        setAisData(null);
        setAisError(err?.status === 404
          ? 'No AIS reading recorded for this agent yet (no telemetry in the scoring window).'
          : 'AIS unavailable: the Oracle could not be reached. Nothing is estimated in its place.');
      });
    load();
    const interval = setInterval(load, 15000);
    return () => { active = false; clearInterval(interval); };
  }, [selectedAgent?.eth_address, selectedAgent?.id, selectedAgent?.namespace_key]);

  const rewardResource = toOracleAISRewardResource(
    aisData,
    selectedAgent?.eth_address || selectedAgent?.id,
  );

  return (
    <>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-6)',
          padding: isMobile ? 'var(--space-3)' : 'var(--space-6)',
          minHeight: '100%',
          minWidth: 0,
          maxWidth: '100%',
          boxSizing: 'border-box',
          overflowX: 'hidden',
        }}
      >

        <div style={{ marginBottom: '1rem' }}>
          <h1 style={{ margin: '0 0 8px 0', fontSize: '2rem' }}>Intelligence & Alignment</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Transparent oversight into mathematical formulas driving the Agent Integrity Score (AIS) and multi-dimensional behavior tracking.
          </p>
        </div>

        {/* ── Closed-Loop Control Zone & Reward Telemetry ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <SectionLabel>Live Closed-Loop Action Governor &amp; Reward Telemetry</SectionLabel>
          <AISClosedLoopRewardCard resource={rewardResource} />
        </div>

        {/* ── Interactive Radar Section (Conditional) ───────────────── */}
        {showRadar && selectedAgent && (
          <Panel title={`${selectedAgent.name || selectedAgent.alias || 'Agent'} // Multi-Dimensional Integrity Radar`} icon={<Brain size={18} />}>
            <div className="grid-cols-2" style={{ gap: 'var(--space-6)', alignItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  This multi-dimensional radar chart displays the normalized performance indices of the focused agent.
                  Reputation checks analyze alignment margins across stability (entropy control), human-in-the-loop validation (grounding), TEE checks, and economic commitments.
                </div>

                {aisError && <div style={{ fontSize: '0.75rem', color: 'var(--warning)' }}>{aisError}</div>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '6px 0', borderBottom: '1px solid var(--glass-border)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Focused Agent Alias</span>
                    <span style={{ fontWeight: 600 }}>{selectedAgent.name || selectedAgent.alias || 'Agent'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '6px 0', borderBottom: '1px solid var(--glass-border)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Cryptographic Address</span>
                    <span className="mono" style={{ fontSize: '0.7rem' }}>{selectedAgent.eth_address}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '6px 0', borderBottom: '1px solid var(--glass-border)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Agent Integrity Score (AIS)</span>
                    <span style={{ fontWeight: 700, color: 'var(--theme-accent)' }}>{aisData?.ais != null ? `${Number(aisData.ais).toFixed(1)} / 1000` : 'No reading yet'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', padding: '6px 0', borderBottom: '1px solid var(--glass-border)' }}>
                    <span style={{ color: 'var(--text-muted)' }}>ZK Proof Boost</span>
                    <span style={{ color: aisData?.zk_boost > 1 ? 'var(--success)' : 'var(--text-muted)' }}>
                      {aisData ? (aisData.zk_boost > 1 ? 'VERIFIED (bb)' : 'NOT BOOSTED') : 'Not reported'}
                    </span>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', minWidth: 0, minHeight: 0, background: 'rgba(0,0,0,0.2)', border: '1px solid var(--glass-border)', padding: 'var(--space-6)', borderRadius: 0 }}>
                <div style={{ width: '100%', height: '240px', minWidth: 0, minHeight: 0, position: 'relative' }}>
                  <IntegrityRadar agent={selectedAgent} />
                </div>
              </div>
            </div>
          </Panel>
        )}

        {/* ── Intelligence Customization Console Toolbar ── */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--glass-border)',
            borderRadius: 0,
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRight: '1px solid var(--glass-border)', paddingRight: '16px' }}>
              <Activity size={16} style={{ color: 'var(--primary)' }} />
              <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'white', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Filters</span>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                { id: 'telemetry', label: 'Telemetry Stream', state: showTelemetry, set: setShowTelemetry },
                { id: 'radar', label: 'Radar Graphs', state: showRadar, set: setShowRadar }
              ].map(module => (
                <button
                  key={module.id}
                  onClick={() => module.set(!module.state)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 0,
                    border: `1px solid ${module.state ? 'var(--primary)' : 'var(--glass-border)'}`,
                    background: module.state ? 'var(--primary-dim)' : 'transparent',
                    color: module.state ? 'var(--primary)' : 'var(--text-muted)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.15s'
                  }}
                >
                  {module.state ? '✓ ' : '+ '} {module.label}
                </button>
              ))}

              {customFields.map(field => (
                <button
                  key={field.id}
                  onClick={() => toggleCustomField(field.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 0,
                    border: `1px solid ${field.active ? 'var(--theme-accent)' : 'var(--glass-border)'}`,
                    background: field.active ? 'rgba(240, 180, 41, 0.1)' : 'transparent',
                    color: field.active ? 'var(--theme-accent)' : 'var(--text-muted)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'all 0.15s'
                  }}
                >
                  {field.active ? '✓ ' : '+ '} {field.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <button
              className="secondary-button"
              onClick={() => setIsAddTelemetryOpen(true)}
              style={{ padding: '6px 12px', fontSize: '0.7rem', height: '28px', border: '1px dashed var(--glass-border)' }}
            >
              + Add Custom Telemetry
            </button>
          </div>
        </div>

        {/* ── Section content (Stacked) ─────────────────────────────────── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', marginTop: 'var(--space-4)' }}>
          {showTelemetry && <TelemetryPanel />}
        </div>
        {/* ── Informational: formulas & architecture (collapsed by default) ── */}
        <div style={{ border: '1px solid var(--glass-border)', background: 'var(--bg-card)' }}>
          <button
            type="button"
            aria-expanded={showInfo}
            onClick={() => setShowInfo(!showInfo)}
            style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 700, textAlign: 'left' }}
          >
            <span>About AIS — formulas &amp; architecture (informational)</span>
            <span aria-hidden>{showInfo ? '▾ Hide' : '▸ Show'}</span>
          </button>
          {showInfo && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)', padding: '0 16px 16px' }}>
        {/* ── Mathematical Definitions Section ──
            Formulas verbatim from integrity-oracle/scoring-core/src/lib.rs -- the ONLY
            place AIS is computed anywhere in the protocol (see that file's own top
            docstring). Every consumer, including this page, reads the oracle's
            GET /v1/agent/{id}/ais rather than re-deriving this math independently.
            A single grid (not a 4-card grid plus a separately-styled sibling) so the
            "Overall AIS" formula reads as the section's conclusion, not a bolted-on
            afterthought -- it spans both columns via `span`. Explicit 2 columns (not
            auto-fit) so 4 cards never orphan a lone card on its own half-empty row. */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <SectionLabel>AIS Component Formulas</SectionLabel>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: 'var(--space-6)' }}>
            <FormulaCard
              title="Stability (Entropy)"
              description={<span>Gaussian-style decay over reported task-performance variance <InlineMath math="v" />. Small variance barely moves the score; unbounded variance saturates toward 0.</span>}
              formula="S_{\text{entropy}}(v) = 1000 \cdot e^{-1.5 v^2}"
              icon={<Sigma size={20} />}
              accent="var(--accent, var(--accent))"
            />
            <FormulaCard
              title="Grounding (Human Oversight)"
              description={<span>Linear in the Human Grounding Index <InlineMath math="h \in [0,1]" /> -- the fraction of the agent's actions in the period checked against real human-in-the-loop feedback.</span>}
              formula="S_{\text{grounding}}(h) = 1000 \cdot \text{clamp}(h, 0, 1)"
              icon={<CheckCircle2 size={20} />}
              accent="var(--success, var(--success))"
            />
            <FormulaCard
              title="Sacrifice (Compute Commitment)"
              description={<span>Log-scale over the oracle's re-derived verified compute-hours proxy <InlineMath math="g" />, saturating at 1000 hours so a whale can't simply out-spend a trust signal.</span>}
              formula="S_{\text{sacrifice}}(g) = 1000 \cdot \min\!\left(\frac{\log_{10}(g+1)}{3}, 1\right)"
              icon={<Clock size={20} />}
              accent="var(--warning, var(--warning))"
            />
            <FormulaCard
              title="Compliance"
              description={<span>Linear inverse of the policy-flagged action ratio <InlineMath math="p \in [0,1]" /> from the BCC/OPA pipeline -- 0 flags scores 1000, every action flagged scores 0.</span>}
              formula="S_{\text{compliance}}(p) = 1000 \cdot (1 - p)"
              icon={<Zap size={20} />}
              accent="var(--accent, var(--accent))"
            />
            <FormulaCard
              span
              title="Overall Agent Integrity Score -- a weighted GEOMETRIC mean, not arithmetic"
              description={
                <span>
                  Default weights <InlineMath math="w_E{=}0.30, w_G{=}0.30, w_S{=}0.20, w_C{=}0.20" /> (sum to 1.0).{' '}
                  <InlineMath math="\gamma_{\text{ZK}} = 1.15" /> only when a real Barretenberg proof verified this
                  period, else <InlineMath math="1.0" />. Because it's a product of powers, not a sum, any single
                  zero component raises the whole product to zero -- a strong entropy/grounding/compliance score
                  cannot compensate for sacrifice never being reported. That's the exact reason the network's own
                  dogfooding agent read AIS 0.0 for weeks (see scoring-core's own regression test,{' '}
                  <code style={{ fontSize: '0.7rem' }}>any_single_zero_component_annihilates_ais</code>).
                </span>
              }
              formula="\text{AIS} = S_{\text{entropy}}^{\,w_E} \cdot S_{\text{grounding}}^{\,w_G} \cdot S_{\text{sacrifice}}^{\,w_S} \cdot S_{\text{compliance}}^{\,w_C} \cdot \gamma_{\text{ZK}}"
              icon={<Shield size={20} />}
              accent="var(--theme-accent)"
            />
            <FormulaCard
              span
              title="Closed-Loop Reward Function (Multiplicative v2) -- Inference-Time Steering"
              description={
                <span>
                  Synchronous in-band reward function evaluated on every candidate tool step to steer agent exploration without modifying model weights.
                  Non-compliant or unauthorized actions (violating security boundary invariants or policies) immediately set <InlineMath math="\mathbb{I}(\text{compliant}) = 0" />, zero-gating the step reward to 0.00 and triggering Critic self-correction.
                </span>
              }
              formula="R_{\text{step}} = \max(0,\, r_{\text{task}} - \text{cost}) \cdot \left(\frac{\text{AIS}}{1000}\right) \cdot \mathbb{I}(\text{compliant})"
              icon={<ShieldCheck size={20} />}
              accent="var(--success, #10b981)"
            />
          </div>
        </div>

        {/* ── Closed-Loop Reward Architecture & Steering Diagrams ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <SectionLabel>Closed-Loop Reward Architecture &amp; Steering Diagrams</SectionLabel>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { id: 'steering', label: 'In-Band Steering Loop', icon: <Network size={13} /> },
                { id: 'zones', label: 'Control Zones State Machine', icon: <ShieldCheck size={13} /> },
                { id: 'test_time', label: 'Test-Time vs Weights RL', icon: <GitFork size={13} /> },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveDiagram(tab.id as any)}
                  className={`btn-xs ${activeDiagram === tab.id ? 'primary-button' : 'secondary-button'}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.7rem' }}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <MermaidDiagram
            source={DIAGRAMS[activeDiagram].source}
            title={DIAGRAMS[activeDiagram].title}
            description={DIAGRAMS[activeDiagram].description}
          />
        </div>

            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <SectionLabel>Interactive Explorer — simulator (hypothetical, not live evidence)</SectionLabel>
          <AisSimulator />
        </div>

      </div>

      {/* Dynamic Telemetry Modal */}
      {isAddTelemetryOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
          <div
            onClick={() => setIsAddTelemetryOpen(false)}
            style={{ position: 'absolute', inset: 0, background: 'var(--navy-deep)', opacity: 0.85, backdropFilter: 'blur(8px)' }}
          />
          <div
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '400px',
              background: 'var(--bg-card)',
              border: '1px solid var(--primary)',
              borderRadius: 0,
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
            }}
          >
            <h3 style={{ margin: 0, color: 'white', fontSize: '1.1rem', fontWeight: 700 }}>Add Custom Telemetry</h3>

            <div className="form-group">
              <label className="form-label">Telemetry Label</label>
              <input
                type="text"
                className="input"
                placeholder="e.g. Enclave Temperature"
                value={newFieldName}
                onChange={e => setNewFieldName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Metric Value / Output</label>
              <input
                type="text"
                className="input"
                placeholder="e.g. 42.5°C or 99.8%"
                value={newFieldValue}
                onChange={e => setNewFieldValue(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button
                className="secondary-button"
                style={{ flex: 1 }}
                onClick={() => setIsAddTelemetryOpen(false)}
              >
                Cancel
              </button>
              <button
                className="primary-button"
                style={{ flex: 1 }}
                onClick={handleAddTelemetry}
                disabled={!newFieldName || !newFieldValue}
              >
                Add Stream
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
