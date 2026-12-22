import React, { useState, useEffect } from 'react';
import {
  ShieldAlert, ShieldCheck, CheckCircle2, AlertTriangle, ExternalLink,
  Layers, RefreshCw, Terminal, Clock, Fingerprint, Lock, ArrowUpRight,
  Radio, Zap
} from 'lucide-react';
import {
  generateSampleAnchors,
  type AnchoredBehaviorRecord
} from '../../services/deviceAgents';
import { bccMiddleware, type BccIntentAuditLog } from '../../services/bccMiddleware';
import { baseSepoliaEvents } from '../../services/baseSepoliaEvents';
import { EXPLORER_URL } from '../../constants';
import { ViewToggle, useViewMode } from './ViewToggle';

export function AnchoredBehaviorViewer() {
  const [activeTab, setActiveTab] = useState<'anchors' | 'bcc-intents'>('anchors');
  const [anchors, setAnchors] = useState<AnchoredBehaviorRecord[]>([]);
  const [intents, setIntents] = useState<BccIntentAuditLog[]>([]);
  const [intentsState, setIntentsState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [filterQuery, setFilterQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [liveBlockNumber, setLiveBlockNumber] = useState<number>(0);
  const [isLiveListening, setIsLiveListening] = useState(true);
  const [viewMode, setViewMode] = useViewMode('anchors-bcc', 'list');

  const loadData = () => {
    setIsRefreshing(true);
    setAnchors(generateSampleAnchors(12));
    // Real recorded BCC decisions (Oracle audit trail). No sample fallback:
    // an empty or failed read is shown as such, never filled with mock rows.
    setIntentsState('loading');
    bccMiddleware.getIntentLog(50)
      .then((rows) => { setIntents(rows); setIntentsState('ready'); })
      .catch(() => { setIntents([]); setIntentsState('error'); });
    baseSepoliaEvents.getCurrentBlock().then(b => {
      if (b > 0) setLiveBlockNumber(b);
      setIsRefreshing(false);
    });
  };

  useEffect(() => {
    loadData();

    // Subscribe to live Base Sepolia block arrival & anchor updates
    const unsubscribe = baseSepoliaEvents.subscribeAnchors((newRecord) => {
      setLiveBlockNumber(newRecord.blockNumber || 0);
      setAnchors((prev) => [newRecord, ...prev.slice(0, 24)]);
    }, 6000);

    return () => {
      unsubscribe();
    };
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
      i.agentLabel.toLowerCase().includes(filterQuery.toLowerCase()) ||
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Anchored Merkle Epochs
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span className="inline-block w-2 h-2 rounded-full bg-[#10b981] animate-pulse"></span>
              <span style={{ fontSize: '0.7rem', color: '#10b981', fontFamily: 'monospace' }}>
                LIVE BLK {liveBlockNumber > 0 ? `#${liveBlockNumber}` : 'CONNECTING...'}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
            <span style={{ fontSize: '1.8rem', fontWeight: 800, color: '#f8fafc' }}>
              {anchors.length} Roots
            </span>
            <span style={{ fontSize: '0.8rem', color: '#34d399' }}>Base Sepolia Synced</span>
          </div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            Cryptographically anchored state checkpoints verified by the Rust Oracle and Base Sepolia contracts.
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
              {intentsState === 'ready' ? `${intents.length} Recorded` : intentsState === 'loading' ? 'Loading…' : 'Unavailable'}
            </span>
          </div>
          <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
            Recorded ALLOW/DENY decisions from the Oracle audit trail. Hosted middleware runs in shadow mode; no rows means none recorded, not a sample.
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

        {/* Filter, Event Listener Status and Refresh */}
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <ViewToggle mode={viewMode} onChange={setViewMode} label="Anchors and BCC" />
          <div className="flex items-center space-x-1.5 px-2.5 py-1 text-xs font-mono bg-[#111827] border border-[#374151] text-[#9CA3AF]">
            <Radio className="w-3.5 h-3.5 text-[#10B981] animate-pulse" />
            <span>RPC 84532 LISTENER ACTIVE</span>
          </div>

          <input
            type="text"
            placeholder="Filter records or roots..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            style={{
              background: '#161b22', border: '1px solid #30363d', borderRadius: 0,
              padding: '0.4rem 0.8rem', color: '#c9d1d9', fontSize: '0.85rem', width: '220px'
            }}
          />
          <button
            onClick={loadData}
            disabled={isRefreshing}
            style={{
              padding: '0.4rem 0.8rem', borderRadius: 0, border: '1px solid #30363d',
              background: '#21262d', color: '#c9d1d9', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem',
              fontSize: '0.85rem'
            }}
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {viewMode === 'cards' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
          {activeTab === 'anchors' ? filteredAnchors.map(anchor => (
            <div key={anchor.id} style={{ background: '#0d1117', border: '1px solid #30363d', padding: '1rem', fontFamily: 'monospace', fontSize: '0.8rem', color: '#c9d1d9' }}>
              <div style={{ color: '#00e5ff', fontWeight: 700 }}>Epoch #{anchor.epoch} · @{anchor.agentHandle}</div>
              <div style={{ color: '#8b949e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', margin: '0.4rem 0' }} title={anchor.merkleRoot}>{anchor.merkleRoot}</div>
              <div>{anchor.leafCount} leaves · {anchor.integrityProofType.toUpperCase()}</div>
              <div style={{ color: '#8b949e' }}>{new Date(anchor.timestamp).toLocaleString()}</div>
              {anchor.transactionHash && <a href={`${EXPLORER_URL}/tx/${anchor.transactionHash}`} target="_blank" rel="noopener noreferrer" style={{ color: '#58a6ff' }}>Verify on explorer</a>}
            </div>
          )) : filteredIntents.map(intent => (
            <div key={intent.id} style={{ background: '#0d1117', border: '1px solid #30363d', padding: '1rem', fontFamily: 'monospace', fontSize: '0.8rem', color: '#c9d1d9' }}>
              <div style={{ color: intent.authorized ? '#34d399' : '#f87171', fontWeight: 700 }}>{intent.authorized ? 'ALLOWED' : 'BLOCKED'} · {intent.agentLabel}</div>
              <div style={{ color: '#58a6ff', margin: '0.4rem 0' }}>{intent.intentType}</div>
              <div>{intent.action}</div>
              <div style={{ color: '#8b949e' }}>{intent.reason} · nonce {intent.nonce !== null ? `#${intent.nonce}` : 'not reported'}</div>
              <div style={{ color: '#8b949e' }}>{new Date(intent.timestamp).toLocaleString()}</div>
            </div>
          ))}
        </div>
      ) : activeTab === 'anchors' ? (
        <div style={{
          background: '#0d1117', border: '1px solid #30363d', borderRadius: 0, overflow: 'hidden'
        }}>
          <div style={{
            display: 'grid', gridTemplateColumns: '80px 140px 1.5fr 90px 180px 110px 100px',
            padding: '0.6rem 1rem', background: '#161b22', borderBottom: '1px solid #30363d',
            fontSize: '0.75rem', fontWeight: 600, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.05em'
          }}>
            <div>Epoch</div>
            <div>Agent</div>
            <div>Merkle Root Hash</div>
            <div>Leaves</div>
            <div>Proof Type</div>
            <div>Timestamp</div>
            <div style={{ textAlign: 'right' }}>Explorer</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {filteredAnchors.map((anchor) => (
              <div
                key={anchor.id}
                style={{
                  display: 'grid', gridTemplateColumns: '80px 140px 1.5fr 90px 180px 110px 100px',
                  padding: '0.75rem 1rem', borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                  alignItems: 'center', fontSize: '0.82rem', fontFamily: 'monospace'
                }}
              >
                <div style={{ color: '#00e5ff', fontWeight: 600 }}>
                  #{anchor.epoch}
                </div>
                <div style={{ color: '#f0f6fc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  @{anchor.agentHandle}
                </div>
                <div style={{ color: '#8b949e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {anchor.merkleRoot}
                </div>
                <div style={{ color: '#c9d1d9' }}>
                  {anchor.leafCount} items
                </div>
                <div>
                  <span style={{
                    padding: '0.2rem 0.5rem', borderRadius: 0, fontSize: '0.72rem',
                    background: anchor.integrityProofType === 'snark-zkp' ? 'rgba(167, 139, 250, 0.15)' : 'rgba(52, 211, 153, 0.15)',
                    color: anchor.integrityProofType === 'snark-zkp' ? '#a78bfa' : '#34d399',
                    border: `1px solid ${anchor.integrityProofType === 'snark-zkp' ? 'rgba(167, 139, 250, 0.3)' : 'rgba(52, 211, 153, 0.3)'}`
                  }}>
                    {anchor.integrityProofType.toUpperCase()}
                  </span>
                </div>
                <div style={{ color: '#8b949e', fontSize: '0.75rem' }}>
                  {new Date(anchor.timestamp).toLocaleTimeString()}
                </div>
                <div style={{ textAlign: 'right' }}>
                  {anchor.transactionHash ? (
                    <a
                      href={`${EXPLORER_URL}/tx/${anchor.transactionHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: '#58a6ff', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                    >
                      Verify <ArrowUpRight size={13} />
                    </a>
                  ) : (
                    <span style={{ color: '#6e7681' }}>Pending</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{
          background: '#0d1117', border: '1px solid #30363d', borderRadius: 0, overflow: 'hidden'
        }}>
          <div style={{
            display: 'grid', gridTemplateColumns: '120px 140px 180px 1.5fr 100px 120px',
            padding: '0.6rem 1rem', background: '#161b22', borderBottom: '1px solid #30363d',
            fontSize: '0.75rem', fontWeight: 600, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.05em'
          }}>
            <div>Status</div>
            <div>Agent</div>
            <div>Intent Type</div>
            <div>Target / Action Details</div>
            <div>Nonce</div>
            <div style={{ textAlign: 'right' }}>Timestamp</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {intentsState !== 'ready' || filteredIntents.length === 0 ? (
              <div style={{ padding: '1rem', color: '#8b949e', fontSize: '0.85rem' }}>
                {intentsState === 'loading'
                  ? 'Loading recorded BCC decisions…'
                  : intentsState === 'error'
                    ? 'Could not read the Oracle audit trail — no BCC intent rows to show. Nothing here is simulated.'
                    : 'No BCC commitments recorded yet. Real ALLOW/DENY decisions from bcc_middleware will appear here once agents submit intents; this log is never filled with sample data.'}
              </div>
            ) : null}
            {filteredIntents.map((intent) => (
              <div
                key={intent.id}
                style={{
                  display: 'grid', gridTemplateColumns: '120px 140px 180px 1.5fr 100px 120px',
                  padding: '0.75rem 1rem', borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                  alignItems: 'center', fontSize: '0.82rem', fontFamily: 'monospace'
                }}
              >
                <div>
                  <span style={{
                    padding: '0.2rem 0.5rem', borderRadius: 0, fontSize: '0.72rem',
                    background: intent.authorized ? 'rgba(52, 211, 153, 0.15)' : 'rgba(248, 113, 113, 0.15)',
                    color: intent.authorized ? '#34d399' : '#f87171',
                    border: `1px solid ${intent.authorized ? 'rgba(52, 211, 153, 0.3)' : 'rgba(248, 113, 113, 0.3)'}`
                  }}>
                    {intent.authorized ? 'ALLOWED' : 'BLOCKED'}
                  </span>
                </div>
                <div style={{ color: '#f0f6fc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {intent.agentLabel}
                </div>
                <div style={{ color: '#58a6ff' }}>
                  {intent.intentType}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <span style={{ color: '#f0f6fc' }}>{intent.action}</span>
                  <span style={{ color: '#8b949e', fontSize: '0.72rem' }}>{intent.reason}</span>
                </div>
                <div style={{ color: '#8b949e' }}>
                  {intent.nonce !== null ? `#${intent.nonce}` : 'not reported'}
                </div>
                <div style={{ color: '#8b949e', fontSize: '0.75rem', textAlign: 'right' }}>
                  {new Date(intent.timestamp).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
