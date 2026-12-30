import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { fetchFleetProjection, type DeviceAgentStatus } from '../services/deviceAgents';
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
  tenantId: string | null;
  selectedTenant: string;
  setSelectedTenant: (tenant: string) => void;
  availableTenants: string[];
  ontologyVersion: string | null;
  sources: Record<string, unknown> | null;
  loading: boolean;
  /** Honest failure text; a failed projection is never rendered as an empty fleet. */
  error: string | null;
  refresh: () => void;
}

const KNOWN_LOCAL_TENANTS = ['tenant-a', 'jacob-v-universe-org', 'default'];

const FleetContext = createContext<FleetContextValue | undefined>(undefined);

export function FleetProvider({ children }: { children: React.ReactNode }) {
  const [agents, setAgents] = useState<DeviceAgentStatus[]>([]);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [selectedTenant, setSelectedTenantState] = useState<string>('');
  const [ontologyVersion, setOntologyVersion] = useState<string | null>(null);
  const [sources, setSources] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchFleetProjection(selectedTenant || undefined)
      .then(proj => {
        if (!active) return;
        setAgents(dedupeFleet(proj.agents));
        setTenantId(proj.tenantId);
        setOntologyVersion(proj.ontologyVersion);
        setSources(proj.sources || null);
        setError(null);
      })
      .catch(err => {
        if (!active) return;
        setAgents([]);
        setTenantId(null);
        setOntologyVersion(null);
        setSources(null);
        setError(String(err?.message || err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [nonce, selectedTenant]);

  const setSelectedTenant = useCallback((tenant: string) => {
    setSelectedTenantState(tenant.trim());
  }, []);

  const refresh = useCallback(() => setNonce(n => n + 1), []);

  const value = useMemo<FleetContextValue>(() => ({
    agents,
    real: agents.filter(a => !a.synthetic),
    synthetic: agents.filter(a => a.synthetic),
    tenantId,
    selectedTenant,
    setSelectedTenant,
    availableTenants: KNOWN_LOCAL_TENANTS,
    ontologyVersion,
    sources,
    loading,
    error,
    refresh,
  }), [agents, tenantId, selectedTenant, setSelectedTenant, ontologyVersion, sources, loading, error, refresh]);

  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
}

export function useFleet(): FleetContextValue {
  const context = useContext(FleetContext);
  if (!context) throw new Error('useFleet must be used within a FleetProvider');
  return context;
}
