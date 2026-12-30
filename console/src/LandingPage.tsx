import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ChevronDown,
  FileCheck2,
  FileCode2,
  FileText,
  Lock,
  LockKeyhole,
  Send,
  Shield,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import ControlLoopDiagram, { CONTROL_LOOP_STEPS } from './landing/ControlLoopDiagram';
import {
  AS_OF,
  AS_OF_COMMIT,
  CONFORMANCE_LEVELS,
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

const PHASE_TONE: Record<PhaseState, { tone: Tone; label: string }> = {
  complete: { tone: 'ok', label: 'Complete' },
  'in-progress': { tone: 'warn', label: 'In progress' },
  'not-started': { tone: 'muted', label: 'Not started' },
  'not-claimed': { tone: 'err', label: 'Not claimed' },
};

const OPEN_LOOP_FAILURES = [
  {
    kicker: '01 · Setpoint Drift',
    title: 'Policies without signed constraints',
    body: 'Prompt instructions can drift or be overridden. Without a signed constraint vector C verified before execution, the system has no immutable reference.',
  },
  {
    kicker: '02 · Unbounded Feedback',
    title: 'Reputation mistaken for permission',
    body: 'An open loop treats a score as an authorization grant. In Integrity, AIS is evidence derived from signed spans—it may only widen a finite bound, never turn a deny into an allow.',
  },
  {
    kicker: '03 · Unverified Telemetry',
    title: 'Unsigned logs treated as proof',
    body: 'Vendor OTLP traces help operators debug, yet they can be spoofed. Integrity strictly separates untrusted observability from signed execution receipts anchored on chain.',
  },
];

const CONSOLE_SURFACES = [
  { to: '/identity', icon: Users, kicker: 'Ontology v0.7', title: 'Subjects & Identity', desc: 'Inspect durable SubjectId vs. LegacyKeyId agents, ERC-8004 passports, and xb:runsOn host conflicts.' },
  { to: '/wallets', icon: Wallet, kicker: 'Treasury & ERC-8004', title: 'Agent Wallets', desc: 'Live Base Sepolia ETH/ITK balances, custody separation, allowances, on-chain token reads, and mint/link flows.' },
  { to: '/intelligence', icon: Activity, kicker: 'Bounded Gain', title: 'AIS & Control Zones', desc: 'Monitor authoritative AIS components, Green/Yellow/Red zones, and the zero-tolerance collapse invariant.' },
  { to: '/gate', icon: Lock, kicker: 'Pre-Execution', title: 'BCC Gate & OPA', desc: 'Live Bounded Context Constraints mode, audit spool capacity, loaded Rego v1 policies, and token verification.' },
  { to: '/contracts', icon: FileCode2, kicker: 'Base Sepolia 84532', title: 'Deployed Contracts', desc: 'Live eth_getCode bytecode verification across 19 singletons + ERC-8004 registries, signer gas health, and domains.' },
  { to: '/shield', icon: Shield, kicker: 'Live Snapshots', title: 'Shield & Cortex', desc: 'Real-time eBPF sensor decisions, responder readiness, Cortex outbox delivery, and bitemporal memory telemetry.' },
];

const FAQS = [
  {
    q: 'Why isn’t pre-action prompt screening enough?',
    a: 'Feed-forward screening is valuable as a first filter, but it cannot guarantee what a state transition will actually produce. The Integrity hook evaluates the constraint vector C against the post-state and reverts out-of-bounds transitions fail-closed.',
  },
  {
    q: 'What happens when the Oracle or chain is unreachable?',
    a: 'Local operation is a required invariant. Shield keeps enforcing and Cortex keeps storing while anchoring or hosted services are unavailable; receipts queue locally and anchor later. Queued receipts are honestly labeled as unanchored—never settlement proof.',
  },
  {
    q: 'What stops a compromised agent from lying to telemetry?',
    a: 'Only signed ingest feeds AIS; unsigned OTLP is strictly barred from scoring. The Oracle re-derives numeric signals itself rather than trusting client arithmetic, and withheld evidence shows up visibly as missing.',
  },
  {
    q: 'Is this HIPAA compliant or mainnet-ready?',
    a: 'No. This repository is a testnet/prototype protocol specification with a narrow experimental reference implementation. Real-PHI operation requires SOC 2 Type II and a BAA; mainnet readiness is explicitly not claimed.',
  },
];

export default function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contact, setContact] = useState({ name: '', organization: '', email: '', use_case: 'Pilot deployment', message: '' });
  const [contactMsg, setContactMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  const submitPilot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setContactMsg(null);
    try {
      const res = await fetch(`${USERAPI_URL}/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contact),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `HTTP ${res.status}`);
      }
      setContactMsg({ ok: true, text: 'Pilot inquiry submitted. We will follow up by email.' });
      setContact({ name: '', organization: '', email: '', use_case: 'Pilot deployment', message: '' });
    } catch (err) {
      setContactMsg({
        ok: false,
        text: `Unable to reach ${USERAPI_URL}/contact (${err instanceof Error ? err.message : 'offline'}).`,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ic-landing">
      <header className="ic-landing-nav">
        <div className="ic-landing-nav-inner">
          <a href="#top" className="ic-row" style={{ gap: 10, textDecoration: 'none', color: 'var(--text)' }}>
            <img src="/logo.png" alt="Integrity Protocol" className="ic-landing-logo" />
            <div>
              <div className="ic-brand-title">Integrity Console</div>
              <div className="ic-brand-sub">PROTOCOL v0.7.0</div>
            </div>
          </a>
          <nav className="ic-landing-links" aria-label="Landing sections">
            <a href="#open-loop">Open Loop</a>
            <a href="#loop">Closed Loop</a>
            <a href="#console">Console</a>
            <a href="#status">Status</a>
            <a href="#faq">FAQ</a>
            <a href="#pilot">Pilot</a>
          </nav>
          <div className="ic-row" style={{ gap: 8 }}>
            <Link to="/docs" className="ic-btn ic-btn-sm">Docs</Link>
            <Link to="/auth" className="ic-btn ic-btn-sm">Sign In</Link>
            <Link to="/dashboard" className="ic-btn ic-btn-primary ic-btn-sm">
              Open Console <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </header>

      <main id="top" className="ic-landing-main">
        {/* Split Hero */}
        <section className="ic-hero-grid">
          <div className="ic-stack" style={{ gap: 16 }}>
            <div className="ic-row" style={{ gap: 8 }}>
              <Pill tone="accent"><ShieldCheck size={12} /> Integrity Protocol v0.7</Pill>
              <Pill tone="muted">Oracle · BCC · Shield · Cortex · Base Sepolia</Pill>
            </div>
            <h1 className="ic-hero-title">
              Close the loop on<br />autonomous agents.
            </h1>
            <p className="ic-hero-sub">
              One operational console for durable <span className="mono">xb:Subject</span> identities, ERC-8004 passports,
              Bounded Context Constraints, on-chain Base Sepolia contracts, and live snapshots of Xibalba Shield and Super-Cortex.
            </p>
            <div className="ic-tiny ic-muted" style={{ maxWidth: 600 }}>
              {MANDATED_SELF_DESCRIPTION}
            </div>
            <div className="ic-row" style={{ gap: 10 }}>
              <Link to="/dashboard" className="ic-btn ic-btn-primary">
                Open Command Center <ArrowRight size={14} />
              </Link>
              <Link to="/identity" className="ic-btn">Inspect Subjects &amp; Fleet</Link>
              <a href={DOCUMENT_AUTHORITY.specificationPdf.path} target="_blank" rel="noreferrer" className="ic-btn-quiet">
                <FileText size={13} /> Spec PDF
              </a>
            </div>
          </div>

          <aside className="ic-panel" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="ic-row" style={{ justifyContent: 'space-between' }}>
              <span className="ic-kpi-label">Unified Protocol Stack</span>
              <Pill tone="accent">v0.7.0</Pill>
            </div>
            <div className="ic-panel-inset ic-stack" style={{ gap: 3 }}>
              <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                <strong className="ic-small">Integrity Oracle</strong>
                <span className="mono ic-tiny ic-faint">AIS · Directory</span>
              </div>
              <div className="ic-tiny ic-muted">Authoritative AIS scoring, provenance verification, and anchoring coverage.</div>
            </div>
            <div className="ic-panel-inset ic-stack" style={{ gap: 3 }}>
              <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                <strong className="ic-small">BCC Middleware</strong>
                <span className="mono ic-tiny ic-faint">OPA · Spool</span>
              </div>
              <div className="ic-tiny ic-muted">Bounded Context Constraints deterministic gate and durable audit spool.</div>
            </div>
            <div className="ic-panel-inset ic-stack" style={{ gap: 3 }}>
              <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                <strong className="ic-small">Base Sepolia (84532)</strong>
                <span className="mono ic-tiny ic-faint">19 Singletons</span>
              </div>
              <div className="ic-tiny ic-muted">Live eth_getCode verification, IntegrityToken, and ERC-8004 registries.</div>
            </div>
            <div className="ic-panel-inset ic-stack" style={{ gap: 3 }}>
              <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                <strong className="ic-small">Shield &amp; Cortex</strong>
                <span className="mono ic-tiny ic-faint">Live Snapshots</span>
              </div>
              <div className="ic-tiny ic-muted">eBPF decisions, responder readiness, outbox counters, and memory strata.</div>
            </div>
          </aside>
        </section>

        {/* Three Things an Open Loop Cannot Do */}
        <section id="open-loop" className="ic-section">
          <div style={{ marginBottom: 16 }}>
            <div className="ic-kpi-label">Control Theory Framing</div>
            <h2 className="ic-section-title">Three things an open loop cannot do.</h2>
          </div>
          <div className="ic-grid-3" style={{ marginBottom: 0 }}>
            {OPEN_LOOP_FAILURES.map((f) => (
              <div key={f.kicker} className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 8 }}>
                <div className="ic-kpi-label">{f.kicker}</div>
                <h3 style={{ margin: 0, fontSize: 15 }}>{f.title}</h3>
                <p className="ic-small ic-muted" style={{ margin: 0 }}>{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Closed Loop Diagram */}
        <section id="loop" className="ic-section">
          <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 }}>
            <div>
              <div className="ic-kpi-label">Normative Flow · SPEC.md §2</div>
              <h2 className="ic-section-title">The loop, closed.</h2>
            </div>
            <div className="ic-row" style={{ gap: 6 }}>
              {CONFORMANCE_LEVELS.map((l) => (
                <Pill key={l.level} tone="muted" title={l.requires}>{l.level}</Pill>
              ))}
            </div>
          </div>
          <div className="ic-panel" style={{ padding: 20, marginBottom: 12 }}>
            <ControlLoopDiagram />
            <ol className="sr-only">
              {CONTROL_LOOP_STEPS.map((s) => <li key={s}>{s}</li>)}
            </ol>
          </div>
          <div className="ic-banner ic-banner-warn" style={{ marginBottom: 0 }}>
            <span><strong>Deployed-vs-live disclosure:</strong> {HOOK_DEPLOYMENT_GAP}</span>
          </div>
        </section>

        {/* Inside the Reimagined Console */}
        <section id="console" className="ic-section">
          <div style={{ marginBottom: 16 }}>
            <div className="ic-kpi-label">Live Telemetry &amp; Governance</div>
            <h2 className="ic-section-title">Inside the reimagined v0.7 Console.</h2>
          </div>
          <div className="ic-grid-3" style={{ marginBottom: 0 }}>
            {CONSOLE_SURFACES.map((s) => {
              const Icon = s.icon;
              return (
                <Link
                  key={s.to}
                  to={s.to}
                  className="ic-panel ic-stack"
                  style={{ marginBottom: 0, gap: 8, textDecoration: 'none', color: 'var(--text)' }}
                >
                  <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                    <span className="ic-kpi-label">{s.kicker}</span>
                    <Icon size={15} style={{ color: 'var(--accent)' }} />
                  </div>
                  <h3 style={{ margin: 0, fontSize: 15 }}>{s.title}</h3>
                  <p className="ic-small ic-muted" style={{ margin: 0 }}>{s.desc}</p>
                  <span className="ic-tiny" style={{ color: 'var(--accent)', marginTop: 'auto' }}>Open {s.to} →</span>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Honest Protocol Status Matrix */}
        <section id="status" className="ic-section">
          <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 }}>
            <div>
              <div className="ic-kpi-label">No Synthetic Progress Bars</div>
              <h2 className="ic-section-title">Where the protocol actually is.</h2>
            </div>
            <span className="mono ic-tiny ic-faint">as of {AS_OF} · {AS_OF_COMMIT}</span>
          </div>
          <p className="ic-small ic-muted" style={{ margin: '0 0 14px', maxWidth: 780 }}>{PROGRESS_NOTE}</p>
          <div className="ic-grid-2" style={{ marginBottom: 0 }}>
            {MISSION_PHASES.map((p) => {
              const meta = PHASE_TONE[p.state];
              return (
                <div key={p.gate} className="ic-panel ic-stack" style={{ marginBottom: 0, gap: 8 }}>
                  <div className="ic-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div className="ic-kpi-label">{p.stage}</div>
                      <h3 style={{ margin: '4px 0 0', fontSize: 14.5 }}>{p.gate}</h3>
                    </div>
                    <Pill tone={meta.tone}>{meta.label}</Pill>
                  </div>
                  <p className="ic-small ic-muted" style={{ margin: 0 }}>{p.detail}</p>
                  <ul className="ic-tiny ic-muted" style={{ margin: 0, paddingLeft: 18 }}>
                    {p.open.slice(0, 4).map((item) => <li key={item} style={{ marginBottom: 3 }}>{item}</li>)}
                  </ul>
                  <div className="mono ic-tiny ic-faint" style={{ marginTop: 'auto' }}>{p.source}</div>
                </div>
              );
            })}
          </div>
        </section>

        {/* FAQ + Pilot Contact */}
        <div className="ic-grid-2" style={{ marginBottom: 0, alignItems: 'start' }}>
          <section id="faq" className="ic-section">
            <div style={{ marginBottom: 14 }}>
              <div className="ic-kpi-label">Engineering Review</div>
              <h2 className="ic-section-title">Questions a control engineer would ask.</h2>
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
                    {open ? <p className="ic-small ic-muted" style={{ margin: '10px 0 0' }}>{f.a}</p> : null}
                  </div>
                );
              })}
            </div>
          </section>

          <section id="pilot" className="ic-panel" style={{ marginBottom: 0 }}>
            <div className="ic-panel-head">
              <div>
                <div className="ic-kpi-label">Pilot Program</div>
                <h3 style={{ fontSize: 16, marginTop: 3 }}>Talk to us about a pilot</h3>
              </div>
              <FileCheck2 size={16} style={{ color: 'var(--accent)' }} />
            </div>
            <form onSubmit={submitPilot} className="ic-stack" style={{ gap: 9 }}>
              <div className="ic-grid-2" style={{ gap: 8, marginBottom: 0 }}>
                <input className="ic-input" placeholder="Full name" required value={contact.name} onChange={e => setContact(c => ({ ...c, name: e.target.value }))} />
                <input className="ic-input" placeholder="Organization" required value={contact.organization} onChange={e => setContact(c => ({ ...c, organization: e.target.value }))} />
              </div>
              <input className="ic-input" type="email" placeholder="Work email" required value={contact.email} onChange={e => setContact(c => ({ ...c, email: e.target.value }))} />
              <select className="ic-select" value={contact.use_case} onChange={e => setContact(c => ({ ...c, use_case: e.target.value }))}>
                <option>Pilot deployment</option>
                <option>Shield + BCC integration</option>
                <option>ERC-8004 passport verification</option>
                <option>Architecture review</option>
              </select>
              <textarea className="ic-textarea" rows={3} required placeholder="Which autonomous agents or tool actions are you placing inside a verifiable control loop?" value={contact.message} onChange={e => setContact(c => ({ ...c, message: e.target.value }))} />
              <button type="submit" className="ic-btn ic-btn-primary" disabled={sending}>
                <Send size={13} /> {sending ? 'Sending…' : 'Request Pilot Access'}
              </button>
              {contactMsg ? (
                <div className={`ic-banner ${contactMsg.ok ? 'ic-banner-ok' : 'ic-banner-warn'}`} style={{ marginBottom: 0, padding: '8px 10px' }}>
                  <span>{contactMsg.text}</span>
                </div>
              ) : null}
            </form>
          </section>
        </div>

        {/* Specification Download Band */}
        <section className="ic-panel" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div className="ic-kpi-label">{DOCUMENT_AUTHORITY.normative.name} · {DOCUMENT_AUTHORITY.normative.version}</div>
            <h3 style={{ margin: '4px 0 4px', fontSize: 16 }}>Read the Integrity Protocol specification in full detail.</h3>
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

      <footer className="ic-landing-foot">
        <div className="ic-landing-nav-inner" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="ic-row" style={{ gap: 10 }}>
            <img src="/logo.png" alt="Integrity Protocol" className="ic-landing-logo" style={{ width: 22, height: 22 }} />
            <span className="ic-small ic-muted">Integrity Console · <span className="mono">v0.7.0</span></span>
          </div>
          <div className="ic-row ic-tiny ic-muted" style={{ gap: 14 }}>
            <Link to="/docs">Docs</Link>
            <Link to="/wiki">Wiki</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/auth" className="ic-row" style={{ gap: 4 }}><LockKeyhole size={11} /> Auth0 Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
