import type { DeviceAgentStatus } from './deviceAgents';

/**
 * Collapse rows that name the same DID.
 *
 * The control plane keeps several entries per agent (a profile key and a
 * claimed handle), so a roster keyed by name lists one agent twice. Sources
 * are unioned rather than overwritten: a DID seen by Shield and by the oracle
 * must keep both pieces of evidence.
 */
export function dedupeFleet(list: DeviceAgentStatus[]): DeviceAgentStatus[] {
  const byDid = new Map<string, DeviceAgentStatus>();
  for (const agent of list) {
    const previous = byDid.get(agent.id);
    if (!previous) {
      byDid.set(agent.id, agent);
      continue;
    }
    byDid.set(agent.id, {
      ...previous,
      ...agent,
      sources: Array.from(new Set([...(previous.sources || []), ...(agent.sources || [])])),
      registrationStatus: agent.registrationStatus || previous.registrationStatus,
      membershipState: agent.membershipState ?? previous.membershipState,
      oracleRegistered: agent.oracleRegistered || previous.oracleRegistered,
      verificationTier: agent.verificationTier ?? previous.verificationTier,
      lastSeen: agent.lastSeen || previous.lastSeen,
    });
  }
  return [...byDid.values()].sort((a, b) =>
    (a.handle || a.id).localeCompare(b.handle || b.id)
  );
}
