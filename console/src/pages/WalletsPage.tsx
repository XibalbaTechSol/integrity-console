import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Check, Copy, ExternalLink, Link2, RefreshCw, Send, ShieldCheck, Wallet } from 'lucide-react';
import deployments from '../deployments.baseSepolia.json';
import { useDashboard } from '../context/DashboardContext';
import { useFleet } from '../context/FleetContext';
import {
  BASE_SEPOLIA_IDENTITY_REGISTRY,
  fetchAgent0Record,
  registerAgent0WithWallet,
  type Agent0Record,
} from '../services/agent0';
import { oracle, type WalletResponse } from '../services/oracle';
import { userapi } from '../services/userapi';
import {
  DidChip,
  EmptyState,
  KpiCard,
  Pill,
  UpstreamPill,
  type UnifiedAgent,
} from '../components/v07/OntologyPrimitives';
import {
  fetchErc20Balance,
  fetchEthBalance,
  type SystemSnapshot,
} from '../services/systemSnapshot';
import { formatPassportKey, formatTimeAgo, normalizeBindingState } from '../ontology/v07';

interface OutletCtx {
  snapshot: SystemSnapshot | null;
  refreshSnapshot: (force?: boolean) => Promise<void>;
  inspectAgent: (a: UnifiedAgent) => void;
}

const dep = deployments as {
  rpcUrl?: string;
  explorerUrl?: string;
  singletons?: Record<string, string>;
};

const RPC_URL = dep.rpcUrl || 'https://sepolia.base.org';
const EXPLORER = dep.explorerUrl || 'https://sepolia.basescan.org';
const ITK_ADDRESS = dep.singletons?.IntegrityToken || '0x0E87D408732BeC3d3997d9eCE2E20A6679C35655';

function CopyAddr({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch { /* ignore */ }
  };
  return (
    <span className="ic-did" title={value}>
      <span>{value.length > 18 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value}</span>
      <button type="button" onClick={copy} aria-label={`Copy address ${value}`}>
        {copied ? <Check size={12} /> : <Copy size={12} />}
      </button>
    </span>
  );
}

interface ChainBalance {
  eth: string | null;
  itk: string | null;
  error: string | null;
}

export function WalletsPage() {
  const fleet = useFleet();
  const dashboard = useDashboard();
  const { snapshot, refreshSnapshot, inspectAgent } = useOutletContext<OutletCtx>();

  const [balances, setBalances] = useState<Record<string, ChainBalance>>({});
  const [loadingBalances, setLoadingBalances] = useState(false);

  // Operator account treasury (UserAPI)
  const [acctWallet, setAcctWallet] = useState<{ app_wallet_address: string; balance: number } | null>(null);
  const [acctErr, setAcctErr] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [transferAmt, setTransferAmt] = useState('');
  const [transferMsg, setTransferMsg] = useState('');

  // Selected agent Oracle wallet view
  const [selectedDid, setSelectedDid] = useState('');
  const [agentWalletData, setAgentWalletData] = useState<WalletResponse | null>(null);
  const [agentWalletErr, setAgentWalletErr] = useState('');
  const [loadingAgentWallet, setLoadingAgentWallet] = useState(false);

  // ERC-8004 on-chain inspector
  const [tokenQuery, setTokenQuery] = useState('10774');
  const [tokenRecord, setTokenRecord] = useState<Agent0Record | null>(null);
  const [tokenErr, setTokenErr] = useState('');
  const [tokenLoading, setTokenLoading] = useState(false);

  // ERC-8004 mint form
  const [mintName, setMintName] = useState('');
  const [mintDesc, setMintDesc] = useState('');
  const [mintDid, setMintDid] = useState('');
  const [mintWallet, setMintWallet] = useState('');
  const [mintStatus, setMintStatus] = useState('');
  const [mintBusy, setMintBusy] = useState(false);

  // Link existing token at Oracle
  const [linkDid, setLinkDid] = useState('');
  const [linkTokenId, setLinkTokenId] = useState('');
  const [linkStatus, setLinkStatus] = useState('');

  const fleetAddresses = useMemo(() => {
    const set = new Set<string>();
    if (dashboard.walletAddress && /^0x[a-fA-F0-9]{40}$/.test(dashboard.walletAddress)) {
      set.add(dashboard.walletAddress);
    }
    fleet.real.forEach(a => {
      [a.agentWallet, a.controller, a.passportOwner, a.ethAddress].forEach(addr => {
        if (addr && /^0x[a-fA-F0-9]{40}$/.test(addr)) set.add(addr);
      });
      (a.erc8004Identities || []).forEach(c => {
        if (c.agent_wallet && /^0x[a-fA-F0-9]{40}$/.test(c.agent_wallet)) set.add(c.agent_wallet);
        if (c.nft_owner && /^0x[a-fA-F0-9]{40}$/.test(c.nft_owner)) set.add(c.nft_owner);
      });
    });
    return Array.from(set);
  }, [fleet.real, dashboard.walletAddress]);

  const loadBalances = useCallback(async () => {
    if (fleetAddresses.length === 0) return;
    setLoadingBalances(true);
    try {
      const results = await Promise.all(
        fleetAddresses.map(async addr => {
          const [ethRes, itkRes] = await Promise.all([
            fetchEthBalance(addr, RPC_URL),
            fetchErc20Balance(ITK_ADDRESS, addr, 18, RPC_URL),
          ]);
          return [
            addr,
            {
              eth: ethRes.eth,
              itk: itkRes.formatted,
              error: ethRes.error || itkRes.error || null,
            },
          ] as const;
        }),
      );
      const next: Record<string, ChainBalance> = {};
      results.forEach(([addr, bal]) => { next[addr] = bal; });
      setBalances(next);
    } finally {
      setLoadingBalances(false);
    }
  }, [fleetAddresses]);

  useEffect(() => {
    void loadBalances();
  }, [loadBalances]);

  const loadAccountWallet = useCallback(async () => {
    try {
      const res = await userapi.getWallet();
      setAcctWallet(res);
      setAcctErr('');
    } catch (err) {
      setAcctWallet(null);
      setAcctErr(err instanceof Error ? err.message : 'UserAPI offline / sign-in required');
    }
  }, []);

  useEffect(() => {
    void loadAccountWallet();
  }, [loadAccountWallet]);

  const loadAgentWallet = useCallback(async (did: string) => {
    setSelectedDid(did);
    setAgentWalletData(null);
    setAgentWalletErr('');
    if (!did) return;
    setLoadingAgentWallet(true);
    try {
      const w = await oracle.getWallet(did);
      setAgentWalletData(w);
    } catch (err) {
      setAgentWalletErr(err instanceof Error ? err.message : 'Oracle wallet unavailable');
    } finally {
      setLoadingAgentWallet(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedDid && fleet.real.length > 0) {
      setSelectedDid(fleet.real[0].id);
      setMintDid(prev => prev || fleet.real[0].id);
      setLinkDid(prev => prev || fleet.real[0].id);
      void loadAgentWallet(fleet.real[0].id);
    }
  }, [selectedDid, fleet.real, loadAgentWallet]);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(transferAmt);
    if (!transferTo.trim() || !Number.isFinite(amount) || amount <= 0) {
      setTransferMsg('Enter a valid recipient address and positive amount.');
      return;
    }
    setTransferMsg('Submitting transfer to UserAPI…');
    try {
      const res = await userapi.walletTransfer(transferTo.trim(), amount);
      setTransferMsg(`Transfer ${res.status}. New balance: ${res.new_balance}`);
      setTransferAmt('');
      void loadAccountWallet();
    } catch (err) {
      setTransferMsg(`Failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const inspectToken = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const id = tokenQuery.trim();
    if (!id) return;
    setTokenLoading(true);
    setTokenErr('');
    setTokenRecord(null);
    try {
      const rec = await fetchAgent0Record(id);
      setTokenRecord(rec);
    } catch (err) {
      setTokenErr(err instanceof Error ? err.message : 'Failed to read ERC-8004 token from Base Sepolia');
    } finally {
      setTokenLoading(false);
    }
  };

  const handleMint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mintName.trim()) return;
    setMintBusy(true);
    setMintStatus('Starting ERC-8004 passport mint…');
    try {
      const res = await registerAgent0WithWallet(
        {
          name: mintName.trim(),
          description: mintDesc.trim() || 'Xibalba Integrity Protocol Agent Passport',
          did: mintDid.trim() || undefined,
          agentWallet: mintWallet.trim() || dashboard.walletAddress || undefined,
        },
        setMintStatus,
      );
      setMintStatus(`Minted token #${res.tokenId} (tx ${res.txHash.slice(0, 12)}…)`);
      setTokenQuery(res.tokenId);
      setTokenRecord(res.record);
    } catch (err) {
      setMintStatus(`Mint failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setMintBusy(false);
    }
  };

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkDid.trim() || !linkTokenId.trim()) return;
    setLinkStatus('Linking ERC-8004 token at Integrity Oracle…');
    try {
      const res = await oracle.linkErc8004(linkDid.trim(), {
        chain_id: 84532,
        identity_registry_address: BASE_SEPOLIA_IDENTITY_REGISTRY,
        agent_token_id: linkTokenId.trim(),
      });
      setLinkStatus(`Linked: ${JSON.stringify(res)}`);
    } catch (err) {
      setLinkStatus(`Link failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const opBal = dashboard.walletAddress ? balances[dashboard.walletAddress] : undefined;

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Agent Wallets &amp; Treasury</h2>
          <p>
            Manage live Base Sepolia operational wallets, ITK balances, spending allowances, and bound <strong>ERC-8004</strong> passports. Under v0.7, <strong>Token Custody (`xb:nftOwner`)</strong> is kept strictly separate from <strong>Operational Identity (`xb:currentDid`)</strong>.
          </p>
        </div>
        <div className="ic-row">
          <UpstreamPill label="Oracle" state={snapshot?.oracle?.state || 'unknown'} latencyMs={snapshot?.oracle?.latency_ms} />
          <select
            className="ic-select mono"
            aria-label="Switch Shield tenant"
            value={fleet.selectedTenant || fleet.tenantId || 'tenant-a'}
            onChange={e => fleet.setSelectedTenant(e.target.value)}
          >
            {fleet.availableTenants.map(t => (
              <option key={t} value={t}>tenant: {t}</option>
            ))}
          </select>
          <button type="button" className="ic-btn ic-btn-sm" disabled={loadingBalances} onClick={() => { void loadBalances(); void loadAccountWallet(); void refreshSnapshot(true); }}>
            <RefreshCw size={12} /> Refresh Live Balances
          </button>
        </div>
      </div>

      {/* Operator Wallet & Account Treasury */}
      <div className="ic-grid-4">
        <KpiCard
          label="Connected Browser Wallet"
          value={dashboard.walletAddress ? `${dashboard.walletAddress.slice(0, 6)}…${dashboard.walletAddress.slice(-4)}` : 'Not connected'}
          sub={dashboard.walletAddress ? 'Base Sepolia (EIP-1193)' : 'Click Connect Wallet in topbar'}
          tone={dashboard.walletAddress ? 'ok' : undefined}
        />
        <KpiCard
          label="Operator ETH Balance"
          value={opBal?.eth != null ? `${opBal.eth} ETH` : '—'}
          sub={opBal?.error || 'Live eth_getBalance'}
        />
        <KpiCard
          label="Operator ITK Balance"
          value={opBal?.itk != null ? `${opBal.itk} ITK` : '—'}
          sub={`Token ${ITK_ADDRESS.slice(0, 8)}…`}
          tone="accent"
        />
        <KpiCard
          label="Account Treasury (UserAPI)"
          value={acctWallet ? `${acctWallet.balance} ITK` : '—'}
          sub={acctWallet ? `${acctWallet.app_wallet_address.slice(0, 10)}…` : (acctErr || 'UserAPI offline')}
        />
      </div>

      {/* Fleet Agent Wallets Table */}
      <section className="ic-panel">
        <div className="ic-panel-head">
          <div>
            <h3>Fleet Agent Wallets &amp; Custody Separation</h3>
            <p>{fleet.real.length} real subject(s) in <span className="mono">{fleet.tenantId || fleet.selectedTenant || 'default'}</span> — {fleetAddresses.length} unique on-chain EVM address(es) tracked live.</p>
          </div>
          <Pill tone="accent">ONTOLOGY v0.7.0</Pill>
        </div>
        {fleet.real.length === 0 ? (
          <EmptyState title="No fleet agents loaded" description={fleet.error || 'Switch tenant or enroll agents to inspect wallets.'} />
        ) : (
          <div className="ic-table-wrap">
            <table className="ic-table">
              <thead>
                <tr>
                  <th>Agent Subject</th>
                  <th>Operational Wallet / Controller</th>
                  <th>ERC-8004 Custody (xb:nftOwner)</th>
                  <th>Live ETH / ITK</th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {fleet.real.map(a => {
                  const opAddr = a.agentWallet || a.controller || '';
                  const cred = a.erc8004 || a.erc8004Identities?.[0] || null;
                  const custody = cred?.nft_owner || a.passportOwner || '';
                  const bal = opAddr && balances[opAddr] ? balances[opAddr] : null;
                  const selected = selectedDid === a.id;
                  return (
                    <tr
                      key={a.id}
                      className="clickable"
                      style={selected ? { background: 'var(--bg-raise2)' } : undefined}
                      onClick={() => { void loadAgentWallet(a.id); }}
                    >
                      <td>
                        <div style={{ fontWeight: 600 }}>{a.name}</div>
                        <DidChip value={a.id} showClass={false} />
                      </td>
                      <td>
                        {opAddr ? (
                          <div className="ic-row" style={{ gap: 6 }}>
                            <CopyAddr value={opAddr} />
                            <a href={`${EXPLORER}/address/${opAddr}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>
                              <ExternalLink size={11} />
                            </a>
                          </div>
                        ) : (
                          <span className="ic-tiny ic-faint">not bound on-chain</span>
                        )}
                      </td>
                      <td>
                        {cred ? (
                          <div className="ic-stack" style={{ gap: 4 }}>
                            <Pill tone={normalizeBindingState(cred.binding_state || cred.binding_status).tone}>{formatPassportKey(cred)}</Pill>
                            {custody ? <CopyAddr value={custody} /> : <span className="ic-tiny ic-faint">custody unreported</span>}
                          </div>
                        ) : (
                          <span className="ic-tiny ic-faint">no ERC-8004 passport</span>
                        )}
                      </td>
                      <td className="mono ic-tiny">
                        {!opAddr ? '—' : bal?.eth != null ? `${bal.eth} ETH · ${bal.itk ?? '—'} ITK` : (bal?.error ? bal.error.slice(0, 22) : 'loading…')}
                      </td>
                      <td>
                        <button type="button" className="ic-btn ic-btn-sm" onClick={(e) => { e.stopPropagation(); inspectAgent(a as unknown as UnifiedAgent); }}>
                          Inspector
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Selected Agent Oracle Wallet, Allowances & Account Transfer */}
      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <div>
              <h3>Selected Agent Allowances &amp; Ledger</h3>
              <p className="ic-tiny ic-muted">Live from Integrity Oracle <span className="mono">/v1/agent/&lt;did&gt;/wallet</span></p>
            </div>
            <select className="ic-select" value={selectedDid} onChange={e => { void loadAgentWallet(e.target.value); }}>
              <option value="">Select agent…</option>
              {fleet.real.map(a => <option key={a.id} value={a.id}>{a.handle ? `@${a.handle}` : a.name}</option>)}
            </select>
          </div>
          {loadingAgentWallet ? (
            <div className="ic-small ic-muted">Loading wallet state from Oracle…</div>
          ) : agentWalletData ? (
            <div className="ic-stack">
              <div className="ic-kv-grid">
                <div className="ic-kv"><div className="ic-kv-k">Sovereign Agent</div><div className="ic-kv-v mono ic-tiny">{agentWalletData.sovereign_agent}</div></div>
                <div className="ic-kv"><div className="ic-kv-k">ITK Balance</div><div className="ic-kv-v mono">{agentWalletData.itk_balance} ITK</div></div>
              </div>
              {Array.isArray(agentWalletData.allowances) && agentWalletData.allowances.length > 0 ? (
                <div className="ic-table-wrap">
                  <table className="ic-table">
                    <thead><tr><th>Delegate</th><th>Limit</th><th>Spent</th><th>Status</th></tr></thead>
                    <tbody>
                      {agentWalletData.allowances.map((al, i) => (
                        <tr key={`${al.agent}:${i}`}>
                          <td className="mono ic-tiny">{al.agent}</td>
                          <td className="mono ic-tiny">{al.limit}</td>
                          <td className="mono ic-tiny">{al.spent}</td>
                          <td><Pill tone="ok">{al.status}</Pill></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="ic-tiny ic-faint">No active spending allowances reported.</div>
              )}
              {Array.isArray(agentWalletData.transaction_history) && agentWalletData.transaction_history.length > 0 ? (
                <div className="ic-table-wrap">
                  <table className="ic-table">
                    <thead><tr><th>Type</th><th>Amount</th><th>Status</th><th>Time</th></tr></thead>
                    <tbody>
                      {agentWalletData.transaction_history.slice(0, 8).map(tx => (
                        <tr key={tx.id}>
                          <td className="ic-tiny">{tx.type}</td>
                          <td className="mono ic-tiny">{tx.amount} {tx.asset}</td>
                          <td><Pill tone="muted">{tx.status}</Pill></td>
                          <td className="ic-tiny ic-muted">{formatTimeAgo(tx.time)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState
              title="No Oracle wallet record available"
              description={agentWalletErr || 'Start UserAPI (:8090) or connect to Render Oracle to inspect live ITK balances, allowances, and tx history.'}
            />
          )}
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head">
            <h3><Send size={14} style={{ verticalAlign: -2 }} /> Account Treasury Transfer</h3>
            <Pill tone={acctWallet ? 'ok' : 'muted'}>{acctWallet ? 'Signed in' : 'Auth required'}</Pill>
          </div>
          <form onSubmit={handleTransfer} className="ic-stack">
            <input className="ic-input mono" placeholder="Recipient address (0x…)" value={transferTo} onChange={e => setTransferTo(e.target.value)} required />
            <input className="ic-input mono" type="number" step="0.01" min="0" placeholder="Amount (ITK)" value={transferAmt} onChange={e => setTransferAmt(e.target.value)} required />
            <button type="submit" className="ic-btn ic-btn-primary" disabled={!acctWallet}>
              <Wallet size={13} /> Send Transfer via UserAPI
            </button>
          </form>
          {transferMsg ? <pre className="ic-pre" style={{ marginTop: 10 }}>{transferMsg}</pre> : null}
          {!acctWallet ? (
            <div className="ic-tiny ic-faint" style={{ marginTop: 8 }}>
              Sign in through UserAPI (<span className="mono">:8090</span> or hosted Render) to enable account transfers. No client-side mock transfers exist.
            </div>
          ) : null}
        </section>
      </div>

      {/* ERC-8004 Passport Management */}
      <section className="ic-panel" style={{ marginTop: 14 }}>
        <div className="ic-panel-head">
          <div>
            <h3><ShieldCheck size={14} style={{ verticalAlign: -2 }} /> ERC-8004 Passport Inspector, Mint &amp; Binding</h3>
            <p className="ic-tiny ic-muted">Base Sepolia IdentityRegistry: <span className="mono">{BASE_SEPOLIA_IDENTITY_REGISTRY}</span></p>
          </div>
        </div>
        <div className="ic-grid-3" style={{ marginBottom: 0 }}>
          <div className="ic-panel-inset ic-stack">
            <strong className="ic-small">1. Read Token On-Chain</strong>
            <form onSubmit={inspectToken} className="ic-row">
              <input className="ic-input mono ic-grow" placeholder="Token ID (e.g. 10774)" value={tokenQuery} onChange={e => setTokenQuery(e.target.value)} />
              <button type="submit" className="ic-btn ic-btn-sm" disabled={tokenLoading}>{tokenLoading ? 'Reading…' : 'Read'}</button>
            </form>
            {tokenErr ? <div className="ic-tiny" style={{ color: 'var(--err)' }}>{tokenErr}</div> : null}
            {tokenRecord ? (
              <div className="ic-stack" style={{ gap: 6 }}>
                <div className="ic-kv"><div className="ic-kv-k">Name</div><div className="ic-kv-v">{tokenRecord.name || `Token #${tokenRecord.tokenId}`}</div></div>
                <div className="ic-kv"><div className="ic-kv-k">Owner (xb:nftOwner)</div><div className="ic-kv-v"><CopyAddr value={tokenRecord.owner} /></div></div>
                {tokenRecord.walletAddress ? (
                  <div className="ic-kv"><div className="ic-kv-k">Agent Wallet</div><div className="ic-kv-v"><CopyAddr value={tokenRecord.walletAddress} /></div></div>
                ) : null}
                {tokenRecord.integrityDid ? (
                  <div className="ic-kv"><div className="ic-kv-k">Bound DID</div><div className="ic-kv-v mono ic-tiny">{tokenRecord.integrityDid}</div></div>
                ) : null}
              </div>
            ) : (
              <div className="ic-tiny ic-faint">Reads live `ownerOf` and `tokenURI` directly from Base Sepolia.</div>
            )}
          </div>

          <div className="ic-panel-inset ic-stack">
            <strong className="ic-small">2. Mint Passport (Wallet Sign)</strong>
            <form onSubmit={handleMint} className="ic-stack" style={{ gap: 7 }}>
              <input className="ic-input" placeholder="Passport Name" value={mintName} onChange={e => setMintName(e.target.value)} required />
              <input className="ic-input" placeholder="Description" value={mintDesc} onChange={e => setMintDesc(e.target.value)} />
              <input className="ic-input mono" placeholder="did:integrity:agent:..." value={mintDid} onChange={e => setMintDid(e.target.value)} />
              <input className="ic-input mono" placeholder="Agent wallet (0x… optional)" value={mintWallet} onChange={e => setMintWallet(e.target.value)} />
              <button type="submit" className="ic-btn ic-btn-primary ic-btn-sm" disabled={mintBusy || !dashboard.walletAddress}>
                {mintBusy ? 'Minting…' : (dashboard.walletAddress ? 'Mint on Base Sepolia' : 'Connect Wallet to Mint')}
              </button>
            </form>
            {mintStatus ? <div className="ic-tiny mono">{mintStatus}</div> : null}
          </div>

          <div className="ic-panel-inset ic-stack">
            <strong className="ic-small">3. Bind Token to DID (Oracle)</strong>
            <form onSubmit={handleLink} className="ic-stack" style={{ gap: 7 }}>
              <input className="ic-input mono" placeholder="did:integrity:agent:..." value={linkDid} onChange={e => setLinkDid(e.target.value)} required />
              <input className="ic-input mono" placeholder="ERC-8004 Token ID" value={linkTokenId} onChange={e => setLinkTokenId(e.target.value)} required />
              <button type="submit" className="ic-btn ic-btn-sm">
                <Link2 size={12} /> Link at Oracle
              </button>
            </form>
            {linkStatus ? <div className="ic-tiny mono">{linkStatus}</div> : null}
          </div>
        </div>
      </section>
    </div>
  );
}
