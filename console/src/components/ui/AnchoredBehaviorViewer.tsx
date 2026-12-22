import React, { useState, useEffect, useCallback } from 'react';
import { Layers, RefreshCw, ShieldAlert, ArrowUpRight } from 'lucide-react';
import { fetchDeviceAgents } from '../../services/deviceAgents';
import { oracle, type ProvenanceEntryDto } from '../../services/oracle';
import { bccMiddleware, type BccIntentAuditLog } from '../../services/bccMiddleware';
import { EXPLORER_URL } from '../../constants';
import { ViewToggle, useViewMode } from './ViewToggle';

interface AnchorRow extends ProvenanceEntryDto { agentHandle: string }

/**
 * Anchored proofs, from the Oracle only.
 *
 * This table previously rendered generated sample rows (all attributed to
 * @agy) plus a block poller that synthesized @xibalba.agy anchors with
 * invented roots/tx hashes -- neither was real, and xibalba.agy was deleted
 * in the 2026-12-22 cleanup. It now reads each fleet agent's real
 * on-chain-anchored provenance chain (GET /v1/agent/{did}/provenance) and
 * the durable BCC audit log. An empty result is shown as empty: as of
 * 2026-12-22 no fleet agent has anchored provenance rows.
 */
export function AnchoredBehaviorViewer() {
  const [activeTab, setActiveTab] = useState<'anchors' | 'bcc-intents'>('anchors');
  const [anchors, setAnchors] = useState<AnchorRow[]>([]);
  const [intents, setIntents] = useState<BccIntentAuditLog[]>([]);
  const [filterQuery, setFilterQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [agentCount, setAgentCount] = useState(0);
  const [viewMode, setViewMode] = useViewMode('anchors-bcc', 'list');

  const loadData = useCallback(async () => {
    setIsRefreshing(true);
    setError(null);
    try {
      const agents = await fetchDeviceAgents();
      const real = agents.filter(a => !a.synthetic);
      setAgentCount(real.length);
      const perAgent = await Promise.all(real.map(async a => {
        try {
          const rows = await oracle.getProvenance(a.id);
          return rows.map(r => ({ ...r, agentHandle: a.handle || a.name }));
        } catch {
          return [];
        }
      }));
      setAnchors(perAgent.flat().sort((x, y) =>
        String(y.anchored_at || y.created_at || '').localeCompare(String(x.anchored_at || x.created_at || ''))));
      try {
        setIntents(await bccMiddleware.getIntentLog(50));
      } catch {
        setIntents([]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fleet projection unavailable');
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const q = filterQuery.toLowerCase();
  const filteredAnchors = anchors.filter(a =>
    a.root.toLowerCase().includes(q) || a.agentHandle.toLowerCase().includes(q) || a.tx_hash.toLowerCase().includes(q));
  const filteredIntents = intents.filter(i =>
    i.action.toLowerCase().includes(q) || i.agentLabel.toLowerCase().includes(q) ||
    i.reason.toLowerCase().includes(q));

  const tabBtn = (active: boolean): React.CSSProperties => ({
    padding: '0.45rem 0.85rem', borderRadius: 0, border: 'none',
    background: active ? 'rgba(0, 229, 255, 0.15)' : 'transparent',
    color: active ? '#00e5ff' : '#8b949e',
    fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: '0.4rem',
  });
  const chicago = (iso?: string | null) => iso
    ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago' })
    : 'not reported';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem',
        padding: '0.6rem 0.85rem', background: '#0d1117', border: '1px solid #30363d', borderRadius: 0,
      }}>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button onClick={() => setActiveTab('anchors')} style={tabBtn(activeTab === 'anchors')}>
            <Layers size={15} /> Anchored Merkle Roots ({anchors.length})
          </button>
          <button onClick={() => setActiveTab('bcc-intents')} style={tabBtn(activeTab === 'bcc-intents')}>
            <ShieldAlert size={15} /> BCC Audit Log ({intents.length})
          </button>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <ViewToggle mode={viewMode} onChange={setViewMode} label="Anchors and BCC" />
          <input
            type="text" placeholder="Filter records or roots..." value={filterQuery}
            onChange={e => setFilterQuery(e.target.value)}
            style={{ background: '#161b22', border: '1px solid #30363d', borderRadius: 0, padding: '0.4rem 0.8rem', color: '#c9d1d9', fontSize: '0.85rem', width: '220px' }}
          />
          <button onClick={() => void loadData()} disabled={isRefreshing}
            style={{ padding: '0.4rem 0.8rem', borderRadius: 0, border: '1px solid #30363d', background: '#21262d', color: '#c9d1d9', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '0.75rem 1rem', border: '1px solid rgba(248,113,113,0.4)', color: '#fca5a5', fontSize: '0.85rem' }}>
          Could not load fleet agents: {error}
        </div>
      )}

      {viewMode === 'cards' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
          {activeTab === 'anchors' ? filteredAnchors.map(anchor => (
            <div key={`${anchor.agent_id}:${anchor.leaf}:${anchor.tx_hash}`} style={{ background: '#0d1117', border: '1px solid #30363d', padding: '1rem', fontFamily: 'monospace', fontSize: '0.8rem', color: '#c9d1d9' }}>
              <div style={{ color: '#00e5ff', fontWeight: 700 }}>@{anchor.agentHandle}</div>
              <div style={{ color: '#8b949e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', margin: '0.4rem 0' }} title={anchor.root}>Root {anchor.root}</div>
              <div style={{ color: '#8b949e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={anchor.leaf}>Leaf {anchor.leaf}</div>
              <div style={{ color: '#8b949e' }}>{chicago(anchor.anchored_at)}</div>
              {anchor.tx_hash ? <a href={`${EXPLORER_URL}/tx/${anchor.tx_hash}`} target="_blank" rel="noopener noreferrer" style={{ color: '#58a6ff' }}>Verify on explorer</a> : <span style={{ color: '#6e7681' }}>Pending</span>}
            </div>
          )) : filteredIntents.map(intent => (
            <div key={intent.id} style={{ background: '#0d1117', border: '1px solid #30363d', padding: '1rem', fontFamily: 'monospace', fontSize: '0.8rem', color: '#c9d1d9' }}>
              <div style={{ color: intent.authorized ? '#34d399' : '#f87171', fontWeight: 700 }}>{intent.authorized ? 'ALLOWED' : 'BLOCKED'} · {intent.agentLabel}</div>
              <div style={{ margin: '0.4rem 0' }}>{intent.action}</div>
              <div style={{ color: '#8b949e' }}>{intent.reason}</div>
              <div style={{ color: '#8b949e' }}>{chicago(intent.timestamp)}</div>
            </div>
          ))}
          {((activeTab === 'anchors' && filteredAnchors.length === 0) || (activeTab !== 'anchors' && filteredIntents.length === 0)) && !isRefreshing && (
            <div style={{ color: '#8b949e', fontSize: '0.88rem' }}>No rows — nothing is sampled or simulated.</div>
          )}
        </div>
      ) : activeTab === 'anchors' ? (
        <div style={{ background: '#0d1117', border: '1px solid #30363d', borderRadius: 0, overflowX: 'auto' }}>
          <div style={{
            display: 'grid', gridTemplateColumns: '150px 1.4fr 1.4fr 170px 110px', minWidth: 760,
            padding: '0.6rem 1rem', background: '#161b22', borderBottom: '1px solid #30363d',
            fontSize: '0.75rem', fontWeight: 600, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            <div>Agent</div><div>Merkle Root</div><div>Leaf</div><div>Anchored</div>
            <div style={{ textAlign: 'right' }}>Explorer</div>
          </div>
          {filteredAnchors.length === 0 && !isRefreshing && (
            <div style={{ padding: '1.25rem 1rem', color: '#8b949e', fontSize: '0.88rem', lineHeight: 1.6 }}>
              No anchored provenance rows for any of the {agentCount} fleet agents.
              Anchors appear here only when an agent's Merkle leaf is committed on-chain
              (Oracle provenance endpoint); nothing is sampled or simulated.
            </div>
          )}
          {filteredAnchors.map(anchor => (
            <div key={`${anchor.agent_id}:${anchor.leaf}:${anchor.tx_hash}`} style={{
              display: 'grid', gridTemplateColumns: '150px 1.4fr 1.4fr 170px 110px', minWidth: 760,
              padding: '0.65rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.05)',
              alignItems: 'center', fontSize: '0.82rem', fontFamily: 'monospace',
            }}>
              <div style={{ color: '#f0f6fc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>@{anchor.agentHandle}</div>
              <div style={{ color: '#8b949e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{anchor.root}</div>
              <div style={{ color: '#8b949e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{anchor.leaf}</div>
              <div style={{ color: '#8b949e', fontSize: '0.75rem' }}>{chicago(anchor.anchored_at)}</div>
              <div style={{ textAlign: 'right' }}>
                {anchor.tx_hash ? (
                  <a href={`${EXPLORER_URL}/tx/${anchor.tx_hash}`} target="_blank" rel="noopener noreferrer"
                    style={{ color: '#58a6ff', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                    Verify <ArrowUpRight size={13} />
                  </a>
                ) : <span style={{ color: '#6e7681' }}>Pending</span>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ background: '#0d1117', border: '1px solid #30363d', borderRadius: 0, overflowX: 'auto' }}>
          <div style={{
            display: 'grid', gridTemplateColumns: '170px 150px 1.6fr 170px', minWidth: 720,
            padding: '0.6rem 1rem', background: '#161b22', borderBottom: '1px solid #30363d',
            fontSize: '0.75rem', fontWeight: 600, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.05em',
          }}>
            <div>Agent</div><div>Decision</div><div>Action</div><div>Timestamp</div>
          </div>
          {filteredIntents.length === 0 && !isRefreshing && (
            <div style={{ padding: '1.25rem 1rem', color: '#8b949e', fontSize: '0.88rem', lineHeight: 1.6 }}>
              No BCC audit rows yet. Rows appear when BCC middleware reports ALLOW/DENY
              decisions to the Oracle; nothing is sampled or simulated.
            </div>
          )}
          {filteredIntents.map(intent => (
            <div key={intent.id} style={{
              display: 'grid', gridTemplateColumns: '170px 150px 1.6fr 170px', minWidth: 720,
              padding: '0.65rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.05)',
              alignItems: 'center', fontSize: '0.82rem', fontFamily: 'monospace',
            }}>
              <div style={{ color: '#f0f6fc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{intent.agentLabel}</div>
              <div style={{ color: '#58a6ff' }}>{intent.authorized ? 'ALLOWED' : 'BLOCKED'}</div>
              <div style={{ color: '#c9d1d9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{intent.action} — {intent.reason}</div>
              <div style={{ color: '#8b949e', fontSize: '0.75rem' }}>{chicago(intent.timestamp)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
