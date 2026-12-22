import React, { useState } from 'react';
import { LayoutGrid, List } from 'lucide-react';

export type ViewMode = 'cards' | 'list';

/** Persisted per-section card/list preference. */
export function useViewMode(section: string, fallback: ViewMode = 'cards'): [ViewMode, (m: ViewMode) => void] {
  const key = `console-view-${section}`;
  const [mode, setMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'cards' || saved === 'list' ? saved : fallback;
    } catch { return fallback; }
  });
  const set = (m: ViewMode) => {
    setMode(m);
    try { localStorage.setItem(key, m); } catch { /* private mode */ }
  };
  return [mode, set];
}

export const ViewToggle: React.FC<{ mode: ViewMode; onChange: (m: ViewMode) => void; label?: string }> = ({ mode, onChange, label = 'View' }) => (
  <div className="flex border border-[#2D3D52] text-xs font-mono" role="group" aria-label={`${label} mode`}>
    {([['cards', LayoutGrid, 'Cards'], ['list', List, 'List']] as const).map(([m, Icon, text]) => (
      <button
        key={m}
        onClick={() => onChange(m)}
        aria-pressed={mode === m}
        title={`${text} view`}
        className={`px-2.5 py-1.5 flex items-center gap-1 transition-colors ${m === 'list' ? 'border-l border-[#2D3D52]' : ''} ${
          mode === m ? 'bg-[#1E2D40] text-white' : 'bg-[#0E1318] text-[#64748B] hover:text-[#94A3B8]'
        }`}
      >
        <Icon className="w-3.5 h-3.5" /> {text.toUpperCase()}
      </button>
    ))}
  </div>
);
