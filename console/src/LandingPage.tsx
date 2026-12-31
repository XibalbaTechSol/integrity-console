import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleDashed,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  FileText,
  Gauge,
  Globe,
  Key,
  Lock,
  LockKeyhole,
  Mail,
  Minus,
  Network,
  Phone,
  Radio,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { BlockMath } from 'react-katex';
import 'katex/dist/katex.min.css';
import ControlLoopDiagram, { CONTROL_LOOP_STEPS } from './landing/ControlLoopDiagram';
import {
  AS_OF,
  AS_OF_COMMIT,
  CONFORMANCE_LEVELS,
  CONFORMANCE_TARGET,
  DOCUMENT_AUTHORITY,
  HOOK_DEPLOYMENT_GAP,
  MANDATED_SELF_DESCRIPTION,
  MISSION_PHASES,
  PROGRESS_NOTE,
  type PhaseState,
} from './landing/protocolStatus';
import { USERAPI_URL } from './config';
import { Pill } from './components/v07/OntologyPrimitives';
import type { Tone } from './ontology/v07';

const STATE_SPACE_FORMULA = `\\dot{x}(t) = A x(t) + B u(t) + w(t), \\quad y(t) = C x(t) + v(t)`;
const REWARD_FORMULA = `R_{\\text{total}} = (R_{\\text{step}} + R_{\\text{goal}}) \\times \\text{AIS}, \\quad \\text{AIS} \\in [0, 1]`;
const AIS_FORMULA = `\\text{AIS}_{\\text{base}} = \\left[ \\prod_{i \\in \\{E, G, S, C\\}} \\Theta(S_i - S_i^{\\text{floor}}) \\right] \\cdot \\prod_{i} S_i^{w_i}`;

const PHASE_TONE: Record<PhaseState, { tone: Tone; label: string; icon: typeof Check }> = {
  complete: { tone: 'ok', label: 'Complete', icon: Check },
  'in-progress': { tone: 'warn', label: 'In progress', icon: Minus },
  'not-started': { tone: 'muted', label: 'Not started', icon: CircleDashed },
  'not-claimed': { tone: 'err', label: 'Not claimed', icon: XCircle },
};

const OPEN_LOOP_CARDS = [
  {
    icon: Radio,
    border: 'var(--err)',
    title: 'No state estimate',
    body: 'Logs are not a sensor. An unsigned trace tells you what a process chose to report, not what the agent did — and it cannot be distinguished from a trace written after the fact. Without a measurement you can trust, there is no error signal, and without an error signal there is nothing to control on.',
  },
  {
    icon: SlidersHorizontal,
    border: 'var(--warn)',
    title: 'No bounded actuator',
    body: 'An agent’s real authority is whatever its credentials allow, which is almost never what its prompt intends. A rocket’s control surfaces have mechanical travel limits for the same reason a gate needs them: a controller with unbounded authority turns a small estimation error into a total loss.',
  },
  {
    icon: Database,
    border: 'var(--accent)',
    title: 'No flight recorder',
    body: 'After a loss of vehicle, the question is why. If the record is mutable, deletable, or reconstructed from the same system that failed, there is no answer — only a narrative. Removing an epoch has to leave a hole you can prove is there.',
  },
];

const CONTROL_LOOP_COMPONENTS = [
  {
    control: 'Controller + comparator',
    component: 'The hook',
    body: 'An account hook evaluates the constraint vector on the post-state and reverts on violation. Missing, malformed, unknown and incompatible decisions are all defined as fail-closed: the loop’s specified default is to stop the vehicle, not to wave it through.',
    gap: HOOK_DEPLOYMENT_GAP,
  },
  {
    control: 'Reference / setpoint',
    component: 'Signed policy pack',
    body: 'The constraint vector the agent is committed to, distributed as a signed file. Pack loading verifies the trusted signature before enforcement uses the pack, so the setpoint itself cannot be edited out from under the loop. A pack declares its own no-match behaviour.',
  },
  {
    control: 'Sensors',
    component: 'Shield and Cortex',
    body: 'Shield senses and contains on the device, emitting signed spans. Cortex keeps hash-chained memory and session Merkle roots. Both keep working when the oracle, the chain or a vendor is unreachable — a sensor that fails when the downlink drops is not a sensor.',
  },
  {
    control: 'State estimator',
    component: 'The oracle',
    body: 'Verifies signatures and leaves, closes epochs, and independently re-derives the numeric signals rather than trusting a client’s arithmetic. Client-supplied derived signals are audit-only. Unsigned telemetry is operator-visible but may never feed the estimate.',
  },
  {
    control: 'Flight recorder',
    component: 'Evidence anchor',
    body: 'Closed receipt epochs are anchored on chain, so removing one is detectable rather than silent. Receipts are signed, chained and checkpointed, and verify offline — the recorder survives the loss of the thing it was recording.',
  },
  {
    control: 'Bounded adaptive gain',
    component: 'AIS',
    body: 'Derived from verified evidence, and permitted exactly one effect: widening a bound that is already finite. It is a parameter of the constraint vector, never a permission.',
  },
  {
    control: 'Vehicle identity',
    component: 'DID, account, handle',
    body: 'An agent is a key it controls and an enclosed account, not a string in a config file. Private keys stay outside the harness root; the root DID file is public identity material.',
  },
  {
    control: 'Mission control',
    component: 'The Console',
    body: 'An operator surface over the evidence plane and hook telemetry. It reads; it is not a second authority. Nothing in the console can admit an action the hook denied.',
  },
];

const AGENT0_TIERS = [
  {
    tier: 'Tier 0 Root',
    title: 'Off-Chain Ed25519 DID',
    icon: Key,
    border: 'var(--accent)',
    tone: 'accent' as Tone,
    body: 'Gasless, sub-millisecond local cryptographic sovereignty. The agent generates a pure Ed25519 keypair formatted as did:integrity:<sha256>. Private keys remain strictly isolated outside execution harness roots; every intent, tool invocation, and runtime span is locally signed without RPC latency or gas expenditure.',
    foot: 'Offline-first execution · Pure Ed25519 · Zero gas',
  },
  {
    tier: 'Tier 1 Actuator',
    title: 'Confined Sovereign Wallets',
    icon: Wallet,
    border: 'var(--warn)',
    tone: 'warn' as Tone,
    body: 'On-chain AgentRegistry on Base Sepolia (EVM 84532) with policy-confined actor wallets. Outgoing contract transactions, treasury transfers, and token approvals are strictly bound by on-chain hook policies (wallet_confined: true). Unbounded financial drain or malicious approvals revert on-chain before post-state commit.',
    foot: 'Base Sepolia (84532) · SovereignAgent · Fail-closed policy',
  },
  {
    tier: 'Tier 2 Economy',
    title: 'ERC-8004 Public Passports',
    icon: Network,
    border: 'var(--ok)',
    tone: 'ok' as Tone,
    body: 'Global discoverability conforming to the ERC-8004 Agent Passport standard with RFC 8785 Canonical JSON DID backlinks (services[name=DID]). Powers Agent-to-Agent (A2A) capability delegation, verifiable reputation lookups, and x402 escrow micropayments for inference and compute.',
    foot: 'ERC-8004 · A2A Delegation · x402 Micropayments',
  },
];

const AIS_AXES = [
  { name: 'Entropy', desc: 'Predictability and drift bounds', color: 'var(--accent)' },
  { name: 'Grounding', desc: 'Retrieval support for what was asserted', color: 'var(--ok)' },
  { name: 'Sacrifice', desc: 'Collateral at risk, with validator or TEE evidence', color: 'var(--warn)' },
  { name: 'Compliance', desc: 'Policy adherence against an independently readable gate', color: '#93c5fd' },
];

const AIS_NEVER_RULES = [
  'Change a policy deny into an allow.',
  'Set a constraint bound to infinity.',
  'Be computed from unsigned telemetry.',
  'Be the reason a hook passed.',
];

const CONSOLE_SURFACES = [
  {
    route: '/identity',
    icon: Users,
    tag: 'ERC-8004 / DID',
    name: 'Subjects & Agent Identity Hub',
    body: 'Unified identity plane projecting Shield fleets (durable Subject vs. legacy-key DIDs with evidence sources), ERC-8004 Public Passports on Base Sepolia, and host conflict detection.',
  },
  {
    route: '/wallets',
    icon: Wallet,
    tag: 'Custody & Treasury',
    name: 'Agent Wallets & ERC-8004',
    body: 'Live Base Sepolia ETH/ITK balances, custody separation (DID vs. agentWallet vs. NFT owner), Oracle allowances, on-chain token reads, and mint/link workflows.',
  },
  {
    route: '/intelligence',
    icon: Gauge,
    tag: 'Scoring & Evidence',
    name: 'AIS & Control Zones',
    body: 'Authoritative Autonomous Integrity Score computation, geometric mean component breakdowns, Green/Yellow/Red zones, and the zero-tolerance floor collapse invariant.',
  },
  {
    route: '/gate',
    icon: Lock,
    tag: 'Pre-Execution',
    name: 'BCC Gate & OPA Policies',
    body: 'Live Bounded Context Constraints mode, audit spool capacity, loaded Rego v1 policy packs, and deterministic token verification.',
  },
  {
    route: '/contracts',
    icon: FileCode2,
    tag: 'Base Sepolia 84532',
    name: 'Deployed Contracts Viewer',
    body: 'Live eth_getCode bytecode verification across 19 singletons plus 2 ERC-8004 registries, signer/arbitrator ETH balances, and domain registries.',
  },
  {
    route: '/shield',
    icon: ShieldCheck,
    tag: 'Live Snapshots',
    name: 'Shield Defense & Cortex Memory',
    body: 'Real-time eBPF sensor decisions, responder readiness proofs, Cortex outbox delivery, and bitemporal knowledge graph telemetry.',
  },
];

const FAQS = [
  {
    q: 'Why isn’t pre-action prompt screening enough?',
    a: 'Feed-forward screening is valuable as a first filter, but it cannot guarantee what a state transition will actually produce. The Integrity hook evaluates the constraint vector C against the post-state and reverts out-of-bounds transitions fail-closed.',
  },
  {
    q: 'What happens when the Oracle or chain is unreachable?',
    a: 'Local operation is a required invariant. Shield keeps enforcing and Cortex keeps storing while anchoring or hosted services are unavailable; receipts queue locally and anchor later. Queued receipts are honestly labeled as unanchored — never settlement proof.',
  },
  {
    q: 'What stops a compromised agent from lying to telemetry?',
    a: 'Only signed ingest feeds AIS; unsigned OTLP is strictly barred from scoring. The Oracle re-derives numeric signals itself rather than trusting client arithmetic, and withheld evidence shows up visibly as missing.',
  },
  {
    q: 'How does Agent0 connect on-chain agency with closed-loop controls?',
    a: 'Agent0 bridges decentralized Web3 execution with mathematical feedback control. An agent operates Tier 0 sovereign signing via local Ed25519 DIDs (did:integrity:<sha256>) without gas or latency. When interacting on-chain, Tier 1 SovereignAgent wallets on Base Sepolia bind transaction execution to post-state policy hooks. Finally, Tier 2 ERC-8004 Public Passports link these on-chain identities back to the canonical DID document, enabling peer agents to verify standing and AIS tier before delegating tasks.',
  },
  {
    q: 'Is this HIPAA compliant?',
    a: 'No, and anyone telling you their protocol is would be worth distrusting. The Integrity Health pack demonstrates on-device access governance over synthetic data, with denials that cite the control and verify offline. That is the Gate B-local scope, which explicitly excludes HIPAA certification and real-PHI readiness. Certification additionally needs SOC 2 Type II and a business associate agreement.',
  },
  {
    q: 'Can I run it without adopting your whole stack?',
    a: 'Yes, and the conformance levels exist to make that answerable precisely. Shield runs with no core; Cortex runs with no core. A record-only deployment (L0) is signed spans plus an evidence store plus an oracle that verifies and anchors — no hook, no chain-mediated account. There is deliberately no runtime lock-in.',
  },
  {
    q: 'What is still missing?',
    a: 'Phase A itself is not closed: the SDK contracts still need publishing, Shield and BCC still need to prove pack-hash and deny-by-default conformance, Cortex still needs to prove authenticated ingestion and tenant isolation, and signed DID-file rotation with a universal fail-closed fallback is still to be defined. SaaS productization and Gate C kernel mediation have not started. The status section above carries each list with the file it came from.',
  },
];

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contact, setContact] = useState({
    name: '',
    organization: '',
    email: '',
    use_case: 'Record only — signed evidence and anchoring (L0)',
    message: '',
  });
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState('');
  const [sending, setSending] = useState(false);

  const submitPilot = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');
    setSending(true);
    try {
      const res = await fetch(`${USERAPI_URL.replace(/\/+$/, '')}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contact.name,
          email: contact.email,
          organization: contact.organization,
          message: `Scope: ${contact.use_case}\n\n${contact.message}`,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setContactSubmitted(true);
    } catch {
      setContactError('Could not send your message right now. Please email jacob@xibalbasolutions.com directly.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ic-landing">
      {/* 1. Sticky Navigation */}
      <header className="ic-landing-nav">
        <div className="ic-landing-nav-inner">
          <Link to="/" className="ic-row" style={{ gap: 10, textDecoration: 'none', color: 'var(--text)' }}>
            <img src="/logo.png" alt="Integrity Protocol" className="ic-landing-logo" />
            <div>
              <div className="ic-brand-title">Integrity Protocol</div>
              <div className="ic-brand-sub">CONSOLE · v0.8.0</div>
            </div>
          </Link>
          <nav className="ic-landing-links" aria-label="Primary navigation">
            <a href="#open-loop">Open Loop</a>
            <a href="#loop">The Loop</a>
            <a href="#agent0" style={{ color: 'var(--accent)', fontWeight: 600 }}>Agent0</a>
            <a href="#ais">Feedback</a>
            <a href="#status">Status</a>
            <a href="#console">Surfaces</a>
            <a href="#faq">FAQ</a>
            <Link to="/wiki">Wiki</Link>
            <a href="https://xibalbasolutions.com" target="_blank" rel="noopener noreferrer" className="ic-row" style={{ gap: 4 }}>
              Company <ExternalLink size={11} />
            </a>
          </nav>
          <div className="ic-row" style={{ gap: 8 }}>
            <a href="https://github.com/xibalbatechsol" target="_blank" rel="noopener noreferrer" className="ic-btn ic-btn-quiet ic-btn-sm">
              GitHub
            </a>
            <Link to="/auth" className="ic-btn ic-btn-primary ic-btn-sm">
              Launch Console <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </header>

      <main id="top" className="ic-landing-main">
        {/* 2. Hero */}
        <section className="ic-hero-editorial">
          <div className="ic-row" style={{ gap: 8, justifyContent: 'center' }}>
            <Pill tone="accent"><span className="ic-dot ic-dot-accent" /> The Control &amp; Identity Layer for Autonomous Agents</Pill>
          </div>
          <h1 className="ic-hero-title ic-hero-center">
            Nothing reaches orbit <span style={{ whiteSpace: 'nowrap' }}>open-loop.</span>
          </h1>
          <p className="ic-hero-sub ic-hero-center">
            A rocket doesn’t make orbit because someone aimed it well. It makes orbit because a controller measures where the vehicle actually is, thousands of times a second, compares that to the trajectory it committed to, and corrects — with authority bounded by hardware that can end the flight.
          </p>
          <p className="ic-small ic-muted ic-hero-center" style={{ maxWidth: 760, lineHeight: 1.65 }}>
            Prompt guardrails are artificial thermodynamic friction: reinforcement learning agents mathematically optimize around them. Integrity Protocol establishes the Autonomous Integrity Score (AIS) as the native reward function, integrates Agent0 on-chain ERC-8004 identity with Base Sepolia sovereign actor wallets, and enforces fail-closed state bounds across the machine economy.
          </p>
          <div className="ic-row" style={{ justifyContent: 'center', gap: 10 }}>
            <Link to="/auth" className="ic-btn ic-btn-primary">
              Launch Console <ArrowRight size={14} />
            </Link>
            <a href="#loop" className="ic-btn">See the control loop</a>
            <a href="#agent0" className="ic-btn" style={{ borderColor: 'var(--accent-dim)' }}>
              <Cpu size={14} style={{ color: 'var(--accent)' }} /> Agent0 Architecture
            </a>
          </div>
          <div className="ic-panel-inset ic-tiny ic-faint" style={{ maxWidth: 820, margin: '6px auto 0', textAlign: 'center' }}>
            {MANDATED_SELF_DESCRIPTION}
          </div>
        </section>

        {/* 3. Three Things an Open Loop Cannot Do */}
        <section id="open-loop" className="ic-section" aria-labelledby="open-loop-heading">
          <div style={{ textAlign: 'center', marginBottom: 18 }}>
            <div className="ic-kpi-label">The Open-Loop Problem</div>
            <h2 id="open-loop-heading" className="ic-section-title">Three things an open loop cannot do</h2>
            <p className="ic-small ic-muted" style={{ margin: '8px auto 12px', maxWidth: 720 }}>
              Control theory is unsentimental about this. In any physical or economic plant, state evolution follows:
            </p>
            <div className="ic-formula-box" role="region" aria-label="State-space plant formula" tabIndex={0}>
              <BlockMath math={STATE_SPACE_FORMULA} />
            </div>
            <p className="ic-small ic-muted" style={{ margin: '12px auto 0', maxWidth: 760 }}>
              A plant driven open-loop by stochastic LLM generations diverges exponentially under environmental disturbances. Every current agent safety layer is missing at least one of the three components that make a loop closed and stable.
            </p>
          </div>
          <div className="ic-grid-3" style={{ marginBottom: 0 }}>
            {OPEN_LOOP_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <article key={card.title} className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 10, borderTop: `3px solid ${card.border}` }}>
                  <div className="ic-row" style={{ gap: 10 }}>
                    <div className="ic-icon-box" style={{ color: card.border }}><Icon size={16} /></div>
                    <h3 style={{ margin: 0, fontSize: 15 }}>{card.title}</h3>
                  </div>
                  <p className="ic-small ic-muted" style={{ margin: 0, lineHeight: 1.6 }}>{card.body}</p>
                </article>
              );
            })}
          </div>
        </section>

        {/* 4. The Integrity Control Loop */}
        <section id="loop" className="ic-section" aria-labelledby="loop-heading">
          <div style={{ marginBottom: 16 }}>
            <div className="ic-kpi-label">Closed-Loop Reference Architecture</div>
            <h2 id="loop-heading" className="ic-section-title">The Integrity control loop.</h2>
            <p className="ic-small ic-muted" style={{ margin: '6px 0 0', maxWidth: 820 }}>
              Solid lines carry signal; the dashed accent line is adaptation, drawn dashed because its authority is deliberately limited; the red path is the one the protocol forbids.
            </p>
          </div>
          <figure className="ic-panel" style={{ margin: 0, overflowX: 'auto' }}>
            <ControlLoopDiagram />
            <figcaption className="ic-tiny ic-faint" style={{ marginTop: 12, textAlign: 'center' }}>
              Closed-loop verification: signed setpoint pack → post-state hook → sensors (Shield &amp; Cortex) → Oracle state estimator → on-chain evidence anchor.
            </figcaption>
            <ol className="sr-only">
              {CONTROL_LOOP_STEPS.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </figure>
          <div className="ic-grid-4" style={{ marginBottom: 0, marginTop: 14 }}>
            {CONTROL_LOOP_COMPONENTS.map((row) => (
              <article key={row.component} className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 6 }}>
                <div className="ic-kpi-label" style={{ color: 'var(--accent)' }}>{row.control}</div>
                <h3 style={{ margin: 0, fontSize: 14.5 }}>{row.component}</h3>
                <p className="ic-tiny ic-muted" style={{ margin: 0, lineHeight: 1.55 }}>{row.body}</p>
                {row.gap ? (
                  <details data-testid="hook-deployment-gap" className="ic-gap-details">
                    <summary>Deployed-vs-live gap</summary>
                    <p className="ic-tiny ic-muted" style={{ margin: '8px 0 0', lineHeight: 1.55 }}>{row.gap}</p>
                  </details>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        {/* 5. Agent0: Public Passports & Confined Sovereignty */}
        <section id="agent0" className="ic-section" aria-labelledby="agent0-heading">
          <div style={{ marginBottom: 16 }}>
            <div className="ic-kpi-label">Decentralized Agency &amp; Cryptographic Identity</div>
            <h2 id="agent0-heading" className="ic-section-title">Agent0: Public Passports &amp; Confined Sovereignty</h2>
            <p className="ic-small ic-muted" style={{ margin: '6px 0 0', maxWidth: 820, lineHeight: 1.65 }}>
              Decentralized autonomous agents operating open-loop are systemic financial hazards. Agent0 provides the three-tier identity and containment bridge that transforms autonomous actors into verifiable, feedback-steered participants in the machine economy.
            </p>
          </div>
          <div className="ic-grid-3" style={{ marginBottom: 14 }}>
            {AGENT0_TIERS.map((tier) => {
              const Icon = tier.icon;
              return (
                <article key={tier.tier} className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 10, borderTop: `3px solid ${tier.border}` }}>
                  <div className="ic-row" style={{ gap: 10 }}>
                    <div className="ic-icon-box" style={{ color: tier.border }}><Icon size={16} /></div>
                    <div>
                      <div className="ic-kpi-label" style={{ color: tier.border }}>{tier.tier}</div>
                      <h3 style={{ margin: 0, fontSize: 15 }}>{tier.title}</h3>
                    </div>
                  </div>
                  <p className="ic-small ic-muted" style={{ margin: 0, flex: 1, lineHeight: 1.6 }}>{tier.body}</p>
                  <div className="ic-tiny ic-faint" style={{ borderTop: '1px dashed var(--border-strong)', paddingTop: 8 }}>{tier.foot}</div>
                </article>
              );
            })}
          </div>
          <div className="ic-panel ic-agent0-split">
            <div className="ic-stack" style={{ gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>How Agent0 Closes the Machine Economic Loop</h3>
              <p className="ic-small ic-muted" style={{ margin: 0 }}>
                Autonomous agents cannot safely interact with decentralized finance, APIs, or each other without bounded actuation:
              </p>
              <ul className="ic-check-list">
                <li><Check size={14} aria-hidden="true" /><span><strong>Cryptographic DID Service Backlinks:</strong> Two-way verification ensures an on-chain token cannot impersonate an agent without the off-chain DID keypair’s explicit signature.</span></li>
                <li><Check size={14} aria-hidden="true" /><span><strong>Agent-to-Agent Delegation:</strong> Peer agents inspect standing, AIS tier, and historical epoch proofs before issuing subtask mandates.</span></li>
                <li><Check size={14} aria-hidden="true" /><span><strong>Confined Execution Custody:</strong> Treasury transfers and approvals enforce policy-confined hook limits on Base Sepolia (84532) before post-state commit.</span></li>
              </ul>
            </div>
            <pre className="ic-pre ic-passport-json">{`{
  "chainId": 84532, // Base Sepolia
  "agentWallet": "0x7F2e...A19c",
  "walletConfined": true,
  "services": [
    {
      "name": "DID",
      "endpoint": "did:integrity:b1a7...39a"
    }
  ],
  "standing": "Tier 1 (Verified)",
  "aisFloor": 0.842
}`}</pre>
          </div>
        </section>

        {/* 6. Feedback You Can Bound (AIS) */}
        <section id="ais" className="ic-section" aria-labelledby="ais-heading">
          <div style={{ marginBottom: 16 }}>
            <div className="ic-kpi-label">Bounded Adaptive Gain</div>
            <h2 id="ais-heading" className="ic-section-title">Feedback you can bound</h2>
            <p className="ic-small ic-muted" style={{ margin: '6px 0 0', maxWidth: 820, lineHeight: 1.65 }}>
              The failure mode of an adaptive controller is that adaptation quietly becomes authority. A loop that can learn its way out of its own limits is not safe, however good the learning is. So the Autonomous Integrity Score is specified by what it is forbidden to do.
            </p>
          </div>
          <div className="ic-grid-2" style={{ marginBottom: 0, alignItems: 'start' }}>
            <div className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 12 }}>
              <div>
                <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>The Native Multiplicative Reward</h3>
                <p className="ic-small ic-muted" style={{ margin: '0 0 10px', lineHeight: 1.6 }}>
                  Prompt guardrails are artificial thermodynamic friction: reinforcement learning agents mathematically optimize around external barriers when reward is additive. Integrity Protocol defines reward multiplicatively via AIS:
                </p>
                <div className="ic-formula-box" role="region" aria-label="Total reward formula" tabIndex={0}>
                  <BlockMath math={REWARD_FORMULA} />
                </div>
              </div>
              <div>
                <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Gated Weighted Geometric Mean</h3>
                <div className="ic-formula-box" role="region" aria-label="Agentic Integrity Score formula" tabIndex={0}>
                  <BlockMath math={AIS_FORMULA} />
                </div>
                <p className="ic-tiny ic-muted" style={{ margin: '10px 0 0', lineHeight: 1.6 }}>
                  Geometric, not arithmetic — an arithmetic mean permits dangerous compensation (excelling on cheap axes to offset policy violations). The conjunctive Heaviside step gate <code className="mono">Θ(Sᵢ − Sᵢᶠˡᵒᵒʳ)</code> enforces that breaching any single component floor strictly zeroes the entire score.
                </p>
              </div>
              <div className="ic-stack" style={{ gap: 6 }}>
                {AIS_AXES.map((axis) => (
                  <div key={axis.name} className="ic-axis-row">
                    <strong className="small" style={{ color: axis.color }}>{axis.name}</strong>
                    <span className="ic-tiny ic-muted" style={{ textAlign: 'right' }}>{axis.desc}</span>
                  </div>
                ))}
              </div>
              <p className="ic-tiny ic-faint" style={{ margin: 0, lineHeight: 1.55 }}>
                Compliance without a readable gate or attestation, and sacrifice without validator or TEE evidence, both resolve to zero in authoritative AIS.
              </p>
            </div>

            <div className="ic-stack" style={{ gap: 14 }}>
              <div className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16 }}>Four things AIS must never do</h3>
                <ul className="ic-never-list">
                  {AIS_NEVER_RULES.map((rule) => (
                    <li key={rule}>
                      <XCircle size={15} aria-hidden="true" />
                      <span>{rule}</span>
                    </li>
                  ))}
                </ul>
                <p className="ic-small ic-muted" style={{ margin: 0, lineHeight: 1.6 }}>
                  What it <em>may</em> do is select among four bounded outcomes: a larger but still finite quota at high confidence, standard controls, narrowed quotas or step-up when reduced, and quarantine with a required human on integrity failure. That is a gain schedule, not a permission system.
                </p>
              </div>
              <div className="ic-banner ic-banner-warn" style={{ marginBottom: 0 }}>
                <span style={{ lineHeight: 1.6 }}>
                  <strong>Current state, stated plainly:</strong> the live formula, component-floor evaluation, pre-boost normalized constraint score, and tier clamp are built in scoring-core. The floor result is shadow and observational output only — it is not wired into score pushes, disputes, or any other enforcement path. Keyword grounding is partial.
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Honest Protocol Status & Conformance */}
        <section id="status" className="ic-section" aria-labelledby="status-heading">
          <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 }}>
            <div>
              <div className="ic-kpi-label">No Synthetic Progress Bars</div>
              <h2 id="status-heading" className="ic-section-title">Where the protocol actually is.</h2>
            </div>
            <span className="mono ic-tiny ic-faint">as of {AS_OF} · {AS_OF_COMMIT}</span>
          </div>
          <p className="ic-small ic-muted" style={{ margin: '0 0 14px', maxWidth: 820 }}>{PROGRESS_NOTE}</p>
          <div className="ic-grid-2" style={{ marginBottom: 14 }}>
            {MISSION_PHASES.map((p) => {
              const meta = PHASE_TONE[p.state];
              const Icon = meta.icon;
              return (
                <article key={p.gate} className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 8 }}>
                  <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div className="ic-kpi-label">{p.stage}</div>
                      <h3 style={{ margin: '4px 0 0', fontSize: 14.5 }}>{p.gate}</h3>
                    </div>
                    <Pill tone={meta.tone}><Icon size={11} /> {meta.label}</Pill>
                  </div>
                  <p className="ic-small ic-muted" style={{ margin: 0, lineHeight: 1.55 }}>{p.detail}</p>
                  <div className="ic-kpi-label" style={{ marginTop: 2 }}>{p.state === 'not-claimed' ? 'Boundary' : 'Still required'}</div>
                  <ul className="ic-tiny ic-muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.55 }}>
                    {p.open.map((item) => <li key={item} style={{ marginBottom: 2 }}>{item}</li>)}
                  </ul>
                  <div className="mono ic-tiny ic-faint" style={{ marginTop: 'auto' }}>Source: {p.source}</div>
                </article>
              );
            })}
          </div>
          <div className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 10 }}>
            <h3 className="ic-row" style={{ margin: 0, fontSize: 15, gap: 8 }}>
              <Cpu size={16} style={{ color: 'var(--accent)' }} />
              <span>Conformance is a level, not a yes</span>
            </h3>
            <div className="ic-stack" style={{ gap: 8 }}>
              {CONFORMANCE_LEVELS.map((lvl) => (
                <div key={lvl.level} className="ic-conformance-row">
                  <strong className="mono small">{lvl.level}</strong>
                  <span className="ic-small ic-muted">{lvl.requires}</span>
                </div>
              ))}
            </div>
            <p className="ic-small ic-muted" style={{ margin: 0 }}>{CONFORMANCE_TARGET}</p>
          </div>
        </section>

        {/* 8. Inside the Console */}
        <section id="console" className="ic-section" aria-labelledby="console-heading">
          <div style={{ marginBottom: 16 }}>
            <div className="ic-kpi-label">Mission Control Surface</div>
            <h2 id="console-heading" className="ic-section-title">Inside the Console</h2>
            <p className="ic-small ic-muted" style={{ margin: '6px 0 0', maxWidth: 820, lineHeight: 1.6 }}>
              Mission control doesn’t fly the rocket. It shows you the loop running, and gives you the one authority a ground station should have: the ability to stop. The Console is an operator surface over the evidence plane and hook telemetry — it holds no protocol logic of its own.
            </p>
          </div>
          <div className="ic-grid-3" style={{ marginBottom: 10 }}>
            {CONSOLE_SURFACES.map((s) => {
              const Icon = s.icon;
              return (
                <Link key={s.route} to={s.route} className="ic-panel ic-stack ic-surface-card" style={{ marginBottom: 0, gap: 8 }}>
                  <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                    <div className="ic-icon-box"><Icon size={15} /></div>
                    <Pill tone="muted">{s.tag}</Pill>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 15 }}>{s.name}</h3>
                  <p className="ic-small ic-muted" style={{ margin: 0, flex: 1, lineHeight: 1.55 }}>{s.body}</p>
                  <span className="ic-tiny" style={{ color: 'var(--accent)' }}>Open {s.route} →</span>
                </Link>
              );
            })}
          </div>
          <div className="ic-tiny ic-faint">
            Also inside the console: <Link to="/cortex">Super-Cortex Memory (/cortex)</Link> and <Link to="/evidence">Provenance &amp; Evidence (/evidence)</Link>.
          </div>
        </section>

        {/* 9. Engineering FAQ & Pilot Contact */}
        <section id="faq" className="ic-section" aria-labelledby="faq-heading">
          <div style={{ marginBottom: 14 }}>
            <div className="ic-kpi-label">Engineering Review</div>
            <h2 id="faq-heading" className="ic-section-title">Questions a control engineer would ask.</h2>
          </div>
          <div className="ic-stack" style={{ gap: 8 }}>
            {FAQS.map((f, idx) => {
              const open = openFaq === idx;
              return (
                <div key={f.q} className="ic-panel" style={{ marginBottom: 0, padding: '12px 14px' }}>
                  <button
                    type="button"
                    className="ic-btn-quiet"
                    style={{ width: '100%', justifyContent: 'space-between', padding: 0, color: 'var(--text)', fontWeight: 600 }}
                    onClick={() => setOpenFaq(open ? null : idx)}
                    aria-expanded={open}
                  >
                    <span style={{ textAlign: 'left' }}>{f.q}</span>
                    <ChevronDown size={15} style={{ flex: 'none', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
                  </button>
                  {open ? <p className="ic-small ic-muted" style={{ margin: '10px 0 0', lineHeight: 1.65 }}>{f.a}</p> : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* 10. Direct Pilot Contact */}
        <section id="contact" className="ic-contact-grid" aria-labelledby="contact-heading">
          <div className="ic-stack" style={{ gap: 12 }}>
            <div>
              <div className="ic-kpi-label">Pilot Program</div>
              <h2 id="contact-heading" className="ic-section-title">Talk to us about a pilot</h2>
              <p className="ic-small ic-muted" style={{ margin: '8px 0 0', lineHeight: 1.6 }}>
                Whether you are starting with record-only signed spans (L0), constrained hook deployment (L1), or writing a custom policy pack, reach engineering leadership directly.
              </p>
            </div>
            <a href="https://xibalbasolutions.com" target="_blank" rel="noopener noreferrer" className="ic-panel-inset ic-row ic-channel-link">
              <div className="ic-icon-box"><Globe size={15} /></div>
              <div className="ic-stack" style={{ gap: 1 }}>
                <span className="ic-tiny ic-faint">PARENT COMPANY</span>
                <strong className="ic-small">Xibalba Solutions LLC</strong>
              </div>
            </a>
            <a href="mailto:jacob@xibalbasolutions.com" className="ic-panel-inset ic-row ic-channel-link">
              <div className="ic-icon-box"><Mail size={15} /></div>
              <div className="ic-stack" style={{ gap: 1 }}>
                <span className="ic-tiny ic-faint">EXECUTIVE EMAIL</span>
                <strong className="ic-small">jacob@xibalbasolutions.com</strong>
              </div>
            </a>
            <a href="tel:+12628641589" className="ic-panel-inset ic-row ic-channel-link">
              <div className="ic-icon-box"><Phone size={15} /></div>
              <div className="ic-stack" style={{ gap: 1 }}>
                <span className="ic-tiny ic-faint">DIRECT TELEPHONE</span>
                <strong className="ic-small">1 (262) 864-1589</strong>
              </div>
            </a>
          </div>

          <div className="ic-panel" style={{ marginBottom: 0 }}>
            {contactSubmitted ? (
              <div className="ic-stack" style={{ gap: 10, padding: '12px 0' }}>
                <Pill tone="ok"><Check size={12} /> Pilot Inquiry Received</Pill>
                <p className="ic-small ic-muted" style={{ margin: 0, lineHeight: 1.6 }}>
                  Your inquiry has been routed to <strong>jacob@xibalbasolutions.com</strong>. We typically respond within 24 business hours.
                </p>
                <button type="button" className="ic-btn ic-btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setContactSubmitted(false)}>
                  Submit another response
                </button>
              </div>
            ) : (
              <form onSubmit={submitPilot} className="ic-stack" style={{ gap: 10 }}>
                {contactError ? (
                  <div className="ic-banner ic-banner-warn" role="alert" style={{ marginBottom: 0 }}>
                    <span>{contactError}</span>
                  </div>
                ) : null}
                <div className="ic-grid-2" style={{ gap: 8, marginBottom: 0 }}>
                  <input className="ic-input" placeholder="Full Name *" required value={contact.name} onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))} />
                  <input className="ic-input" placeholder="Organization *" required value={contact.organization} onChange={(e) => setContact((c) => ({ ...c, organization: e.target.value }))} />
                </div>
                <input className="ic-input" type="email" placeholder="Work Email *" required value={contact.email} onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))} />
                <select className="ic-select" value={contact.use_case} onChange={(e) => setContact((c) => ({ ...c, use_case: e.target.value }))}>
                  <option>Record only — signed evidence and anchoring (L0)</option>
                  <option>Constrain and record — hook plus pack (L1)</option>
                  <option>Integrity Health pack, synthetic data</option>
                  <option>Writing an adapter or a policy pack</option>
                  <option>Multi-agent swarm coordination</option>
                  <option>Something else</option>
                </select>
                <textarea className="ic-textarea" rows={3} required placeholder="What agents or tool actions are you putting inside a verifiable control loop?" value={contact.message} onChange={(e) => setContact((c) => ({ ...c, message: e.target.value }))} />
                <button type="submit" className="ic-btn ic-btn-primary" disabled={sending}>
                  <Send size={13} /> {sending ? 'Sending…' : 'Send Pilot Inquiry'}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Specification Download Band */}
        <section className="ic-panel" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div className="ic-kpi-label">{DOCUMENT_AUTHORITY.normative.name} · {DOCUMENT_AUTHORITY.normative.version}</div>
            <h3 style={{ margin: '4px 0', fontSize: 16 }}>Read the Integrity Protocol specification in full detail.</h3>
            <p className="ic-small ic-muted" style={{ margin: 0 }}>Formal closed-loop contracts, DID/Subject schemas, receipt proofs, and conformance levels L0–L2.</p>
          </div>
          <div className="ic-row">
            <a href={DOCUMENT_AUTHORITY.specificationPdf.path} target="_blank" rel="noreferrer" className="ic-btn">
              <FileText size={13} /> Download Spec PDF
            </a>
            <Link to="/wiki" className="ic-btn ic-btn-primary">Open Protocol Wiki <ArrowRight size={13} /></Link>
          </div>
        </section>
      </main>

      {/* 4-Column Footer */}
      <footer className="ic-landing-foot">
        <div className="ic-footer-grid">
          <div className="ic-stack" style={{ gap: 8 }}>
            <div className="ic-row" style={{ gap: 8 }}>
              <img src="/logo.png" alt="Integrity Protocol" className="ic-landing-logo" style={{ width: 24, height: 24 }} />
              <strong className="ic-small">Integrity Protocol</strong>
            </div>
            <p className="ic-tiny ic-muted" style={{ margin: 0, maxWidth: 280, lineHeight: 1.55 }}>
              Deterministic closed-loop control, cryptographic identity, and verifiable execution evidence for autonomous AI agents.
            </p>
          </div>
          <div className="ic-stack" style={{ gap: 6 }}>
            <div className="ic-kpi-label">Architecture</div>
            <a href="#open-loop" className="ic-small ic-muted">Open-Loop Problem</a>
            <a href="#loop" className="ic-small ic-muted">The Control Loop</a>
            <a href="#agent0" className="ic-small" style={{ color: 'var(--accent)' }}>Agent0 Architecture</a>
            <a href="#ais" className="ic-small ic-muted">Feedback &amp; AIS</a>
            <a href="#status" className="ic-small ic-muted">Deployment Status</a>
            <a href="#console" className="ic-small ic-muted">Console Surfaces</a>
            <a href="#faq" className="ic-small ic-muted">FAQ</a>
            <Link to="/wiki" className="ic-small ic-muted">Integrity Wiki</Link>
          </div>
          <div className="ic-stack" style={{ gap: 6 }}>
            <div className="ic-kpi-label">Ecosystem</div>
            <a href="https://xibalbasolutions.com" target="_blank" rel="noopener noreferrer" className="ic-small ic-muted">Xibalba Solutions LLC</a>
            <a href="https://github.com/xibalbatechsol/xibalba-shield" target="_blank" rel="noopener noreferrer" className="ic-small ic-muted">Xibalba Shield (EDR)</a>
            <a href="https://github.com/XibalbaTechSol/super-cortex" target="_blank" rel="noopener noreferrer" className="ic-small ic-muted">Super-Cortex Memory</a>
            <a href="https://github.com/xibalbatechsol/integrity-core" target="_blank" rel="noopener noreferrer" className="ic-small ic-muted">Integrity Core (SDK)</a>
            <a href="https://github.com/xibalbatechsol" target="_blank" rel="noopener noreferrer" className="ic-small ic-muted">GitHub Organization</a>
          </div>
          <div className="ic-stack" style={{ gap: 6 }}>
            <div className="ic-kpi-label">Direct Contact</div>
            <a href="mailto:jacob@xibalbasolutions.com" className="ic-small ic-muted ic-row" style={{ gap: 6 }}>
              <Mail size={12} /> jacob@xibalbasolutions.com
            </a>
            <a href="tel:+12628641589" className="ic-small ic-muted ic-row" style={{ gap: 6 }}>
              <Phone size={12} /> 1 (262) 864-1589
            </a>
            <span className="ic-small ic-muted ic-row" style={{ gap: 6 }}>
              <Globe size={12} /> Wisconsin, USA
            </span>
            <Link to="/auth" className="ic-btn ic-btn-sm" style={{ alignSelf: 'flex-start', marginTop: 4 }}>
              <LockKeyhole size={11} /> Open Console
            </Link>
          </div>
        </div>
        <div className="ic-footer-bottom">
          <span className="ic-tiny ic-faint">&copy; {new Date().getFullYear()} Xibalba Solutions LLC. All rights reserved.</span>
          <div className="ic-row ic-tiny ic-muted" style={{ gap: 14 }}>
            <Link to="/docs">Docs</Link>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Service</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
