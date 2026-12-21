import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { fetchDeviceAgents, type DeviceAgentStatus } from '../services/deviceAgents';
import { dedupeFleet } from '../services/fleetProjection';

/**
 * One fleet view for the whole console.
 *
 * Every page used to carry its own roster -- two hardcoded triads, a shield
 * pair, and a Cortex namespace list -- so the same agent had different DIDs
 * on different pages. This provider fetches the one account-scoped projection
 * (Shield enrollment + ontology FleetMembership, Oracle-enriched by DID) and
 * every consumer renders exactly that.
 */
export interface FleetContextValue {
  /** Deduplicated by DID, including synthetic personas (flagged per row). */
  agents: DeviceAgentStatus[];
  /** The operator's real fleet: everything that is not a demo persona. */
  real: DeviceAgentStatus[];
  /** Demo personas, kept visible as such instead of silently mixed in. */
  synthetic: DeviceAgentStatus[];
  loading: boolean;
  /** Honest failure text; a failed projection is never rendered as an empty fleet. */
  error: string | null;
  refresh: () => void;
}

const FleetContext = createContext<FleetContextValue | undefined>(undefined);

export function FleetProvider({ children }: { children: React.ReactNode }) {
  const [agents, setAgents] = useState<DeviceAgentStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchDeviceAgents()
      .then(list => {
        if (!active) return;
        setAgents(dedupeFleet(list));
        setError(null);
      })
      .catch(err => {
        if (!active) return;
        setAgents([]);
        setError(String(err?.message || err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [nonce]);

  const refresh = useCallback(() => setNonce(n => n + 1), []);

  const value = useMemo<FleetContextValue>(() => ({
    agents,
    real: agents.filter(a => !a.synthetic),
    synthetic: agents.filter(a => a.synthetic),
    loading,
    error,
    refresh,
  }), [agents, loading, error, refresh]);

  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
}

export function useFleet(): FleetContextValue {
  const context = useContext(FleetContext);
  if (!context) throw new Error('useFleet must be used within a FleetProvider');
  return context;
}
