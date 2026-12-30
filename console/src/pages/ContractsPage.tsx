import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, Copy, ExternalLink, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import deployments from '../deployments.baseSepolia.json';
import { BASE_SEPOLIA_IDENTITY_REGISTRY, BASE_SEPOLIA_REPUTATION_REGISTRY } from '../services/agent0';
import { oracle } from '../services/oracle';
import { useFleet } from '../context/FleetContext';
import {
  EmptyState,
  KpiCard,
  Pill,
  UpstreamPill,
} from '../components/v07/OntologyPrimitives';
import {
  fetchEthBalance,
  fetchLiveChainHead,
  fetchLiveGasPrice,
  verifyContractBytecode,
  type SystemSnapshot,
} from '../services/systemSnapshot';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
}

type ContractCategory =
  | 'All'
  | 'Identity & Naming'
  | 'AIS & Governance'
  | 'Safety & Guards'
  | 'Healthcare / HIPAA'
  | 'Capital & Staking'
  | 'ERC-8004 Registries';

interface ContractRow {
  name: string;
  address: string;
  category: Exclude<ContractCategory, 'All'>;
  source: string;
}

interface BytecodeStatus {
  loading: boolean;
  deployed: boolean;
  bytes: number;
  latencyMs: number;
  error: string | null;
}

const CATEGORIES: ContractCategory[] = [
  'All',
  'Identity & Naming',
  'AIS & Governance',
  'Safety & Guards',
  'Healthcare / HIPAA',
  'Capital & Staking',
  'ERC-8004 Registries',
];

function classifyContract(name: string): Exclude<ContractCategory, 'All'> {
  const n = name.toLowerCase();
  if (n.includes('erc8004') || n.includes('identityregistry') || n.includes('reputationregistry')) return 'ERC-8004 Registries';
  if (n.includes('ehr') || n.includes('hipaa') || n.includes('coveredentity') || n.includes('baa')) return 'Healthcare / HIPAA';
  if (n.includes('capital') || n.includes('stake') || n.includes('token') || n.includes('market')) return 'Capital & Staking';
  if (n.includes('ais') || n.includes('governance') || n.includes('domain') || n.includes('ultraplonk')) return 'AIS & Governance';
  if (n.includes('hook') || n.includes('safeoperation') || n.includes('safeaccount') || n.includes('verifier')) return 'Safety & Guards';
  return 'Identity & Naming';
}

function CopyAddr({ value, truncate = false }: { value: string; truncate?: boolean }) {
  const [copied, setCopied] = useState(false);
  const display = truncate && value.length > 22 ? `${value.slice(0, 12)}…${value.slice(-8)}` : value;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch { /* ignore */ }
  };
  return (
    <span className="ic-did" title={value}>
      <span>{display}</span>
      <button type="button" onClick={copy} aria-label={`Copy ${value}`}>
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </button>
    </span>
  );
}

const dep = deployments as {
  chainId: number;
  network: string;
  rpcUrl: string;
  explorerUrl: string;
  _synced_from_commit?: string;
  singletons?: Record<string, string>;
  protocolAddresses?: Record<string, string>;
  domains?: Record<string, string>;
  experimentalPhase1Reference?: Record<string, string>;
  experimentalPhase2LicenceReference?: Record<string, string | number>;
};

export function ContractsPage() {
  const fleet = useFleet();
  const { snapshot, refreshSnapshot } = useOutletContext<OutletCtx>();
  const rpcUrl = dep.rpcUrl || 'https://sepolia.base.org';
  const explorerUrl = dep.explorerUrl || 'https://sepolia.basescan.org';

  const allContracts = useMemo<ContractRow[]>(() => {
    const singletons = Object.entries(dep.singletons || {}).map(([name, address]) => ({
      name,
      address,
      category: classifyContract(name),
      source: 'deployments.baseSepolia.json',
    }));
    const registries: ContractRow[] = [
      {
        name: 'ERC8004IdentityRegistry',
        address: BASE_SEPOLIA_IDENTITY_REGISTRY,
        category: 'ERC-8004 Registries',
        source: 'Agent0 Base Sepolia',
      },
      {
        name: 'ERC8004ReputationRegistry',
        address: BASE_SEPOLIA_REPUTATION_REGISTRY,
        category: 'ERC-8004 Registries',
        source: 'Agent0 Base Sepolia',
      },
    ];
    return [...singletons, ...registries];
  }, []);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ContractCategory>('All');
  const [chainHead, setChainHead] = useState<{ blockNumber: number | null; latencyMs: number; error: string | null } | null>(null);
  const [gasPrice, setGasPrice] = useState<{ gwei: number | null; latencyMs: number; error: string | null } | null>(null);
  const [codeMap, setCodeMap] = useState<Record<string, BytecodeStatus>>({});
  const [signerBalances, setSignerBalances] = useState<Record<string, { eth: string | null; error: string | null }>>({});
  const [verifyingAll, setVerifyingAll] = useState(false);

  // Per-agent resolved primitives inspector
  const [selectedDid, setSelectedDid] = useState('');
  const [primitives, setPrimitives] = useState<Record<string, string> | null>(null);
  const [primitivesErr, setPrimitivesErr] = useState('');
  const [primitivesLoading, setPrimitivesLoading] = useState(false);

  const verifyAll = useCallback(async () => {
    setVerifyingAll(true);
    try {
      const [head, gas] = await Promise.all([fetchLiveChainHead(rpcUrl), fetchLiveGasPrice(rpcUrl)]);
      setChainHead(head);
      setGasPrice(gas);

      // Fetch signer ETH balances
      const signers = Object.entries(dep.protocolAddresses || {});
      const sResults = await Promise.all(signers.map(async ([role, addr]) => [role, await fetchEthBalance(addr, rpcUrl)] as const));
      const nextSigners: Record<string, { eth: string | null; error: string | null }> = {};
      sResults.forEach(([role, res]) => { nextSigners[role] = { eth: res.eth, error: res.error }; });
      setSignerBalances(nextSigners);

      // Mark all pending then verify in batches of 5 to avoid bursting public RPC
      setCodeMap(prev => {
        const next = { ...prev };
        allContracts.forEach(c => { next[c.address] = { loading: true, deployed: false, bytes: 0, latencyMs: 0, error: null }; });
        return next;
      });
      for (let i = 0; i < allContracts.length; i += 5) {
        const batch = allContracts.slice(i, i + 5);
        const results = await Promise.all(
          batch.map(async c => [c.address, await verifyContractBytecode(c.address, rpcUrl)] as const),
        );
        setCodeMap(prev => {
          const next = { ...prev };
          results.forEach(([addr, res]) => {
            next[addr] = { loading: false, ...res };
          });
          return next;
        });
      }
    } finally {
      setVerifyingAll(false);
    }
  }, [allContracts, rpcUrl]);

  useEffect(() => {
    void verifyAll();
  }, [verifyAll]);

  const loadPrimitives = async (did: string) => {
    setSelectedDid(did);
    setPrimitives(null);
    setPrimitivesErr('');
    if (!did) return;
    setPrimitivesLoading(true);
    try {
      const detail = await oracle.getAgent(did);
      const raw = (detail as unknown as { primitives?: Record<string, unknown> | null }).primitives;
      if (!raw || typeof raw !== 'object') {
        setPrimitivesErr('Oracle returned no resolved per-agent primitives for this DID.');
      } else {
        const clean: Record<string, string> = {};
        Object.entries(raw).forEach(([k, v]) => {
          if (typeof v === 'string' && v.startsWith('0x')) clean[k] = v;
        });
        if (Object.keys(clean).length === 0) {
          setPrimitivesErr('No contract addresses present in agent primitives payload.');
        } else {
          setPrimitives(clean);
        }
      }
    } catch (err) {
      setPrimitivesErr(err instanceof Error ? err.message : 'Oracle unavailable');
    } finally {
      setPrimitivesLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allContracts.filter(c => {
      if (category !== 'All' && c.category !== category) return false;
      if (q && !`${c.name} ${c.address} ${c.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allContracts, query, category]);

  const verifiedCount = useMemo(
    () => allContracts.filter(c => codeMap[c.address]?.deployed).length,
    [allContracts, codeMap],
  );
  const failedCount = useMemo(
    () => allContracts.filter(c => codeMap[c.address] && !codeMap[c.address].loading && !codeMap[c.address].deployed).length,
    [allContracts, codeMap],
  );

  const phase1Entries = Object.entries(dep.experimentalPhase1Reference || {}).filter(([, v]) => String(v).startsWith('0x'));
  const phase2Entries = Object.entries(dep.experimentalPhase2LicenceReference || {}).filter(([, v]) => String(v).startsWith('0x'));

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Deployed Contracts Viewer</h2>
          <p>
            Live on-chain verification for <span className="mono">integrity-core</span> singletons and ERC-8004 registries on <strong>Base Sepolia</strong> (<span className="mono">chainId {dep.chainId}</span>), synced from commit <span className="mono">{dep._synced_from_commit || 'unknown'}</span>.
          </p>
        </div>
        <div className="ic-row">
          <UpstreamPill label="Oracle" state={snapshot?.oracle?.state || 'unknown'} latencyMs={snapshot?.oracle?.latency_ms} />
          <button type="button" className="ic-btn ic-btn-primary ic-btn-sm" disabled={verifyingAll} onClick={() => { void verifyAll(); void refreshSnapshot(true); }}>
            <RefreshCw size={12} /> {verifyingAll ? 'Verifying…' : 'Verify All Bytecode Live'}
          </button>
        </div>
      </div>

      <div className="ic-grid-4">
        <KpiCard
          label="Network / Chain ID"
          value={`${dep.chainId}`}
          sub={dep.network}
          tone="accent"
        />
        <KpiCard
          label="Live Block Height"
          value={chainHead?.blockNumber != null ? `#${chainHead.blockNumber.toLocaleString()}` : (snapshot?.oracle?.directory?.block_number != null ? `#${snapshot.oracle.directory.block_number.toLocaleString()}` : '—')}
          sub={chainHead?.error ? chainHead.error : (chainHead ? `${chainHead.latencyMs}ms RPC` : 'eth_blockNumber')}
          tone={chainHead?.error ? 'warn' : 'ok'}
        />
        <KpiCard
          label="Live Gas Price"
          value={gasPrice?.gwei != null ? `${gasPrice.gwei.toFixed(4)} Gwei` : '—'}
          sub={gasPrice?.error ? gasPrice.error : (gasPrice ? `${gasPrice.latencyMs}ms RPC` : 'eth_gasPrice')}
        />
        <KpiCard
          label="Live Bytecode Verified"
          value={`${verifiedCount} / ${allContracts.length}`}
          sub={failedCount > 0 ? `${failedCount} failed / unverified` : 'eth_getCode on Base Sepolia'}
          tone={verifiedCount === allContracts.length ? 'ok' : failedCount > 0 ? 'warn' : undefined}
        />
      </div>

      {/* Protocol Signers & Registered Domains */}
      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Protocol Signers &amp; Gas Health</h3>
            <Pill tone="muted">eth_getBalance</Pill>
          </div>
          <div className="ic-stack">
            {Object.entries(dep.protocolAddresses || {}).map(([role, addr]) => {
              const bal = signerBalances[role];
              return (
                <div key={role} className="ic-panel-inset ic-row" style={{ justifyContent: 'space-between' }}>
                  <div className="ic-stack" style={{ gap: 4, minWidth: 0 }}>
                    <strong className="ic-small mono">{role}</strong>
                    <CopyAddr value={addr} truncate />
                  </div>
                  <div className="ic-row" style={{ gap: 8 }}>
                    <span className="mono ic-small" style={{ fontWeight: 600 }}>
                      {bal?.eth != null ? `${bal.eth} ETH` : (bal?.error ? 'RPC err' : 'checking…')}
                    </span>
                    <a className="ic-btn ic-btn-sm" href={`${explorerUrl}/address/${addr}`} target="_blank" rel="noreferrer">
                      <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3>Registered Domains (bytes32)</h3>
            <Pill tone="accent">DomainRegistry</Pill>
          </div>
          <div className="ic-stack">
            {Object.entries(dep.domains || {}).map(([domain, hash]) => (
              <div key={domain} className="ic-panel-inset ic-stack" style={{ gap: 4 }}>
                <div className="ic-row" style={{ justifyContent: 'space-between' }}>
                  <strong className="ic-small mono">{domain}</strong>
                  <Pill tone="ok">Registered</Pill>
                </div>
                <CopyAddr value={hash} truncate />
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Main Contract Table */}
      <section className="ic-panel" style={{ marginTop: 14 }}>
        <div className="ic-panel-head">
          <div>
            <h3>Singletons &amp; ERC-8004 Registries</h3>
            <p>{filtered.length} of {allContracts.length} contracts shown</p>
          </div>
          <div className="ic-row">
            <div className="ic-row" style={{ background: 'var(--bg-inset)', border: '1px solid var(--border)', borderRadius: 4, padding: '0 8px' }}>
              <Search size={13} className="ic-faint" />
              <input
                type="search"
                className="ic-input"
                style={{ border: 'none', background: 'transparent', padding: '5px 4px', width: 190 }}
                placeholder="Filter contract or 0x…"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <select className="ic-select" aria-label="Filter contract category" value={category} onChange={e => setCategory(e.target.value as ContractCategory)}>
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="ic-table-wrap">
          <table className="ic-table">
            <thead>
              <tr>
                <th>Contract</th>
                <th>Category</th>
                <th>Address</th>
                <th>Live Bytecode (eth_getCode)</th>
                <th>Explorer</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(c => {
                const st = codeMap[c.address];
                return (
                  <tr key={c.name}>
                    <td>
                      <div style={{ fontWeight: 600 }} className="mono ic-small">{c.name}</div>
                      <div className="ic-tiny ic-faint">{c.source}</div>
                    </td>
                    <td><Pill tone="muted">{c.category}</Pill></td>
                    <td><CopyAddr value={c.address} truncate /></td>
                    <td>
                      {!st || st.loading ? (
                        <Pill tone="muted">Checking…</Pill>
                      ) : st.deployed ? (
                        <Pill tone="ok">
                          <ShieldCheck size={11} /> {st.bytes.toLocaleString()}B · {st.latencyMs}ms
                        </Pill>
                      ) : (
                        <Pill tone="err" title={st.error || 'No bytecode'}>
                          {st.error ? st.error.slice(0, 28) : 'Empty (0x)'}
                        </Pill>
                      )}
                    </td>
                    <td>
                      <a href={`${explorerUrl}/address/${c.address}`} target="_blank" rel="noreferrer" className="ic-btn ic-btn-sm">
                        BaseScan <ExternalLink size={11} />
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Per-Agent Resolved Primitives */}
      <section className="ic-panel">
        <div className="ic-panel-head">
          <div>
            <h3>Per-Agent Resolved Primitives</h3>
            <p>Queries <span className="mono">oracle.getAgent(did).primitives</span> for Slasher, StateAnchor, and ActionAnchor addresses.</p>
          </div>
          <select className="ic-select" value={selectedDid} onChange={e => { void loadPrimitives(e.target.value); }}>
            <option value="">Select agent DID…</option>
            {fleet.real.map(a => (
              <option key={a.id} value={a.id}>{a.handle ? `@${a.handle}` : a.id.slice(0, 28)}</option>
            ))}
          </select>
        </div>
        {primitivesLoading ? (
          <div className="ic-small ic-muted">Querying Oracle for per-agent primitive contracts…</div>
        ) : primitives ? (
          <div className="ic-table-wrap">
            <table className="ic-table">
              <thead><tr><th>Primitive</th><th>Address</th><th>Explorer</th></tr></thead>
              <tbody>
                {Object.entries(primitives).map(([k, addr]) => (
                  <tr key={k}>
                    <td className="mono ic-small" style={{ fontWeight: 600 }}>{k}</td>
                    <td><CopyAddr value={addr} /></td>
                    <td><a href={`${explorerUrl}/address/${addr}`} target="_blank" rel="noreferrer" className="ic-btn ic-btn-sm">BaseScan <ExternalLink size={11} /></a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={primitivesErr ? 'No primitives returned' : 'Select an agent above'}
            description={primitivesErr || 'Choose a fleet agent to inspect its live per-agent contract set from Integrity Oracle.'}
          />
        )}
      </section>

      {/* Experimental Non-Production References */}
      <details className="ic-panel">
        <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 13.5 }}>
          Experimental Phase 1 / Phase 2 Reference Deployments (NOT production)
        </summary>
        <div className="ic-stack" style={{ marginTop: 12 }}>
          <div className="ic-banner ic-banner-warn" style={{ marginBottom: 0 }}>
            <span><strong>Phase 1 Disclosure:</strong> {dep.experimentalPhase1Reference?.disclosure}</span>
          </div>
          <div className="ic-kv-grid">
            {phase1Entries.map(([name, addr]) => (
              <div key={name} className="ic-kv">
                <div className="ic-kv-k">{name}</div>
                <div className="ic-kv-v"><CopyAddr value={String(addr)} truncate /></div>
              </div>
            ))}
          </div>
          <div className="ic-banner ic-banner-warn" style={{ marginBottom: 0 }}>
            <span><strong>Phase 2 Disclosure:</strong> {String(dep.experimentalPhase2LicenceReference?.disclosure || '')}</span>
          </div>
          <div className="ic-kv-grid">
            {phase2Entries.map(([name, addr]) => (
              <div key={name} className="ic-kv">
                <div className="ic-kv-k">{name}</div>
                <div className="ic-kv-v"><CopyAddr value={String(addr)} truncate /></div>
              </div>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}
