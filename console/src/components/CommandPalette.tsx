import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Search, Shield } from 'lucide-react';
import { shortId } from '../ontology/v07';
import type { UnifiedAgent } from './v07/OntologyPrimitives';

export interface PaletteRoute {
  path: string;
  label: string;
  section: string;
}

export function CommandPalette({
  open,
  onClose,
  routes,
  agents,
  onNavigate,
  onSelectAgent,
}: {
  open: boolean;
  onClose: () => void;
  routes: PaletteRoute[];
  agents: UnifiedAgent[];
  onNavigate: (path: string) => void;
  onSelectAgent: (a: UnifiedAgent) => void;
}) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (open) { setQuery(''); setCursor(0); }
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rItems = routes
      .filter(r => !q || r.label.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
      .map(r => ({ kind: 'route' as const, id: `r:${r.path}`, label: r.label, meta: r.section, route: r.path }));
    const aItems = agents
      .filter(a => {
        if (!q) return true;
        const hay = `${a.displayName || ''} ${a.name || ''} ${a.handle || ''} ${a.did || ''} ${a.id || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 12)
      .map(a => ({
        kind: 'agent' as const,
        id: `a:${a.did || a.id}`,
        label: a.displayName || a.name || a.handle || shortId(a.did || a.id),
        meta: a.handle ? `@${a.handle}` : shortId(a.did || a.id, 12, 6),
        agent: a,
      }));
    return [...rItems, ...aItems];
  }, [query, routes, agents]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(items.length - 1, c + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(0, c - 1)); }
      else if (e.key === 'Enter' && items[cursor]) {
        e.preventDefault();
        const picked = items[cursor];
        if (picked.kind === 'route') onNavigate(picked.route);
        else onSelectAgent(picked.agent);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, cursor, onClose, onNavigate, onSelectAgent]);

  if (!open) return null;

  return (
    <div className="ic-cmd-overlay" onClick={onClose} role="presentation">
      <div className="ic-cmd-box" role="dialog" aria-modal="true" aria-label="Command palette" onClick={e => e.stopPropagation()}>
        <div className="ic-row" style={{ padding: '0 12px', borderBottom: '1px solid var(--border)' }}>
          <Search size={15} className="ic-faint" />
          <input
            autoFocus
            type="text"
            className="ic-input"
            style={{ flex: 1, border: 'none', background: 'transparent', padding: '12px 6px' }}
            placeholder="Jump to surface or subject (name, @handle, DID)…"
            value={query}
            onChange={e => { setQuery(e.target.value); setCursor(0); }}
          />
        </div>
        <div style={{ maxHeight: 340, overflowY: 'auto', padding: 6 }}>
          {items.length === 0 ? (
            <div className="ic-small ic-muted" style={{ padding: 16, textAlign: 'center' }}>No matches.</div>
          ) : items.map((it, idx) => (
            <button
              key={it.id}
              type="button"
              className={`ic-cmd-item ${idx === cursor ? 'selected' : ''}`}
              onMouseEnter={() => setCursor(idx)}
              onClick={() => {
                if (it.kind === 'route') onNavigate(it.route);
                else onSelectAgent(it.agent);
                onClose();
              }}
            >
              <span className="ic-row" style={{ gap: 8 }}>
                {it.kind === 'agent' ? <Shield size={14} style={{ color: 'var(--accent)' }} /> : <ArrowRight size={14} className="ic-faint" />}
                <span>{it.label}</span>
              </span>
              <span className="mono ic-tiny ic-faint">{it.meta}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
