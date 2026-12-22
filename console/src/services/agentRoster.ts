import type { DeviceAgentStatus } from './deviceAgents';

/**
 * The one agent roster for the console.
 *
 * The account fleet projection (Shield enrollment + ontology membership,
 * Oracle-enriched) decides WHICH agents exist and what they are called.
 * Cortex namespaces and UserAPI ownership rows only enrich a fleet agent
 * that is already on the roster -- they never add, remove, rename, or
 * duplicate one. The header selector and the Account Fleet cards therefore
 * render the identical set, in the identical order, by construction.
 */
export interface RosterAgent {
  /** The agent's DID. Selection is keyed by DID, never by namespace. */
  id: string;
  eth_address: string;
  controller?: string | null;
  name?: string | null;
  alias?: string | null;
  verification_tier: number;
  verification_tier_known?: boolean;
  memory_count?: number | null;
  current_ais?: number;
  tee_verified?: boolean;
  /** Cortex's mounted-store namespace, when a Cortex row matches this DID. */
  store_id?: string;
  profile_id?: string;
  store_access?: string;
  writable?: boolean;
  namespace_key?: string;
  namespace_state?: 'cortex' | 'unavailable';
}

/** Prefer a writable Cortex namespace, then any Cortex namespace, then a bare ownership row. */
function enrichmentRank(agent: RosterAgent): number {
  if (agent.namespace_state === 'cortex') return agent.writable === false ? 1 : 2;
  return 0;
}

export function mergeFleetRoster(
  fleet: DeviceAgentStatus[],
  enrichment: RosterAgent[],
): RosterAgent[] {
  const bestByDid = new Map<string, RosterAgent>();
  for (const candidate of enrichment) {
    const previous = bestByDid.get(candidate.id);
    if (!previous || enrichmentRank(candidate) > enrichmentRank(previous)) {
      bestByDid.set(candidate.id, candidate);
    }
  }

  return fleet
    .filter(agent => !agent.synthetic)
    .map(agent => {
      const extra = bestByDid.get(agent.id);
      return {
        id: agent.id,
        eth_address: agent.id,
        controller: agent.ethAddress ?? extra?.controller ?? null,
        // Fleet labels win: the selector must name agents exactly as the
        // Account Fleet cards do.
        name: agent.name || extra?.name || null,
        alias: agent.handle || extra?.alias || null,
        verification_tier: extra?.verification_tier ?? agent.verificationTier ?? 0,
        verification_tier_known: extra?.verification_tier_known ?? (agent.verificationTier != null),
        memory_count: extra?.memory_count ?? null,
        current_ais: extra?.current_ais ?? agent.currentAis,
        tee_verified: extra?.tee_verified,
        store_id: extra?.store_id,
        profile_id: extra?.profile_id,
        store_access: extra?.store_access,
        writable: extra?.writable,
        namespace_key: extra?.namespace_key,
        namespace_state: extra?.namespace_state ?? 'unavailable',
      };
    });
}
