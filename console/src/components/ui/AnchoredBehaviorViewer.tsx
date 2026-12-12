import React, { useState, useEffect } from 'react';
import {
  ShieldAlert, ShieldCheck, CheckCircle2, AlertTriangle, ExternalLink,
  Layers, RefreshCw, Terminal, Clock, Fingerprint, Lock, ArrowUpRight
} from 'lucide-react';
import {
  generateSampleAnchors, generateSampleBccIntents,
  type AnchoredBehaviorRecord, type BccIntentAuditLog
} from '../../services/deviceAgents';
import { EXPLORER_URL } from '../../constants';

export function AnchoredBehaviorViewer() {
  const [activeTab, setActiveTab] = useState<'anchors' | 'bcc-intents'>('anchors');
  const [anchors, setAnchors] = useState<AnchoredBehaviorRecord[]>([]);
  const [intents, setIntents] = useState<BccIntentAuditLog[]>([]);
  const [filterQuery, setFilterQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadData = () => {
    setIsRefreshing(true);
    setAnchors(generateSampleAnchors(12));
    setIntents(generateSampleBccIntents(16));
    setTimeout(() => setIsRefreshing(false), 400);
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredAnchors = anchors.filter(
    (a) =>
      a.merkleRoot.toLowerCase().includes(filterQuery.toLowerCase()) ||
      a.agentHandle.toLowerCase().includes(filterQuery.toLowerCase()) ||
      a.epoch.toString().includes(filterQuery)
  );

  const filteredIntents = intents.filter(
    (i) =>
      i.action.toLowerCase().includes(filterQuery.toLowerCase()) ||
      i.agentHandle.toLowerCase().includes(filterQuery.toLowerCase()) ||
      i.reason.toLowerCase().includes(filterQuery.toLowerCase())
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Overview Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
        <div style={{
          background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 0, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.4rem'
        }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Anchored Merkle Epochs
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#f8fafc' }}>
              {anchors.length} Roots
            </span>
            <span style={{ fontSize: '0.8rem', color: '#34d399' }}>Base Sepolia Synced</span>
          </div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            Cryptographically anchored state checkpoints verified by the Rust Oracle.
          </span>
        </div>

        <div style={{
          background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 0, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.4rem'
        }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            BCC Pre-Execution Policy Gate
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#00e5ff' }}>
              Fail-Closed Active
            </span>
          </div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            Every tool invocation evaluated before process execution via OPA/Rego.
          </span>
        </div>

        <div style={{
          background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: 0, padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.4rem'
        }}>
          <span style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Cryptographic Integrity Proofs
          </span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#a78bfa' }}>
              RFC 8785 + UltraPlonk
            </span>
          </div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            Deterministic intent envelopes with zero-knowledge zk-SNARK attestation.
          </span>
        </div>
      </div>

      {/* Control Bar */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem',
        padding: '0.75rem 1rem', background: '#0d1117', border: '1px solid #30363d', borderRadius: 0
      }}>
        {/* Tab switchers */}
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            onClick={() => setActiveTab('anchors')}
            style={{
              padding: '0.5rem 1rem', borderRadius: 0, border: 'none',
              background: activeTab === 'anchors' ? 'rgba(0, 229, 255, 0.15)' : 'transparent',
              color: activeTab === 'anchors' ? '#00e5ff' : '#8b949e',
              fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem'
            }}
          >
            <Layers size={15} /> Anchored Merkle Roots ({anchors.length})
          </button>
          <button
            onClick={() => setActiveTab('bcc-intents')}
            style={{
              padding: '0.5rem 1rem', borderRadius: 0, border: 'none',
              background: activeTab === 'bcc-intents' ? 'rgba(0, 229, 255, 0.15)' : 'transparent',
              color: activeTab === 'bcc-intents' ? '#00e5ff' : '#8b949e',
              fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem'
            }}
          >
            <ShieldAlert size={15} /> Intercepted BCC Intent Log ({intents.length})
          </button>
        </div>

        {/* Filter and Refresh */}
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="Filter records or roots..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            style={{
              background: '#161b22', border: '1px solid #30363d', borderRadius: 0,
              padding: '0.45rem 0.75rem', color: '#f8fafc', fontSize: '0.82rem', width: '220px'
            }}
          />
          <button
            onClick={loadData}
            disabled={isRefreshing}
            style={{
              display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.45rem 0.75rem',
              background: '#21262d', border: '1px solid #30363d', color: '#f8fafc', fontSize: '0.82rem',
              cursor: 'pointer', borderRadius: 0
            }}
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Main Content Table */}
      {activeTab === 'anchors' ? (
        <div style={{ border: '1px solid #30363d', background: '#0d1117', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#161b22', borderBottom: '1px solid #30363d', color: '#8b949e' }}>
                <th style={{ padding: '0.75rem 1rem' }}>Epoch</th>
                <th style={{ padding: '0.75rem 1rem' }}>Agent Handle</th>
                <th style={{ padding: '0.75rem 1rem' }}>Anchored Merkle Root</th>
                <th style={{ padding: '0.75rem 1rem' }}>Leaves</th>
                <th style={{ padding: '0.75rem 1rem' }}>Proof Protocol</th>
                <th style={{ padding: '0.75rem 1rem' }}>On-Chain Anchor</th>
                <th style={{ padding: '0.75rem 1rem' }}>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredAnchors.map((row) => (
                <tr key={row.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                  <td style={{ padding: '0.75rem 1rem', fontFamily: 'monospace', color: '#00e5ff', fontWeight: 600 }}>
                    #{row.epoch}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#f8fafc', fontWeight: 600 }}>
                    {row.agentHandle}
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <code style={{ color: '#38bdf8', fontSize: '0.8rem' }}>
                      {row.merkleRoot.slice(0, 14)}...{row.merkleRoot.slice(-10)}
                    </code>
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1' }}>
                    {row.leafCount} items
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <span style={{
                      background: 'rgba(99, 102, 241, 0.15)', color: '#a78bfa',
                      padding: '0.15rem 0.45rem', fontSize: '0.75rem', borderRadius: 0
                    }}>
                      {row.integrityProofType}
                    </span>
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    {row.transactionHash ? (
                      <a
                        href={`${EXPLORER_URL}/tx/${row.transactionHash}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          display: 'flex', alignItems: 'center', gap: '0.3rem',
                          color: '#34d399', textDecoration: 'none', fontSize: '0.8rem'
                        }}
                      >
                        <code>{row.transactionHash.slice(0, 8)}...</code>
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      <span style={{ color: '#8b949e' }}>Pending</span>
                    )}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#8b949e', fontSize: '0.8rem' }}>
                    {new Date(row.timestamp).toLocaleTimeString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ border: '1px solid #30363d', background: '#0d1117', overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: '#161b22', borderBottom: '1px solid #30363d', color: '#8b949e' }}>
                <th style={{ padding: '0.75rem 1rem' }}>Decision</th>
                <th style={{ padding: '0.75rem 1rem' }}>Intent Action</th>
                <th style={{ padding: '0.75rem 1rem' }}>Agent</th>
                <th style={{ padding: '0.75rem 1rem' }}>Intended State Hash</th>
                <th style={{ padding: '0.75rem 1rem' }}>Enforcement Reason</th>
                <th style={{ padding: '0.75rem 1rem' }}>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredIntents.map((i) => (
                <tr key={i.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                      padding: '0.2rem 0.5rem', borderRadius: 0, fontSize: '0.75rem', fontWeight: 700,
                      background: i.authorized ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                      color: i.authorized ? '#34d399' : '#f87171'
                    }}>
                      {i.authorized ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                      {i.authorized ? 'PERMIT' : 'BLOCK'}
                    </span>
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#f8fafc', fontWeight: 600 }}>
                    {i.action}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1' }}>
                    {i.agentHandle}
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <code style={{ color: '#00e5ff', fontSize: '0.78rem' }}>
                      {i.intendedStateHash.slice(0, 12)}...
                    </code>
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: i.authorized ? '#8b949e' : '#fca5a5', fontSize: '0.8rem' }}>
                    {i.reason}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#8b949e', fontSize: '0.8rem' }}>
                    {new Date(i.timestamp).toLocaleTimeString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
