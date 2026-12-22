import { describe, expect, it } from 'vitest';
import { mergeFleetRoster, type RosterAgent } from './agentRoster';
import type { DeviceAgentStatus } from './deviceAgents';

const fleetAgent = (overrides: Partial<DeviceAgentStatus> & { id: string }): DeviceAgentStatus => ({
  name: 'agent',
  handle: '',
  harness: 'custom',
  runtime: 'not reported',
  status: 'idle',
  lastSeen: null,
  ed25519Fingerprint: overrides.id,
  registrationStatus: 'registered',
  membershipState: null,
  oracleRegistered: true,
  deploymentScope: 'DedicatedLocal',
  sources: [],
  synthetic: false,
  erc8004Identities: [],
  ...overrides,
});

const enrichment = (overrides: Partial<RosterAgent> & { id: string }): RosterAgent => ({
  eth_address: overrides.id,
  verification_tier: 0,
  namespace_state: 'unavailable',
  ...overrides,
});

describe('mergeFleetRoster', () => {
  it('shows exactly the account fleet: enrichment never adds or duplicates agents', () => {
    const roster = mergeFleetRoster(
      [
        fleetAgent({ id: 'did:integrity:agent:aaa', handle: 'agy', name: 'agy' }),
        fleetAgent({ id: 'did:integrity:agent:bbb', handle: 'nurse.rachel', name: 'nurse.rachel' }),
      ],
      [
        // Two Cortex workspaces for one fleet DID collapse to one roster row.
        enrichment({ id: 'did:integrity:agent:aaa', namespace_state: 'cortex', namespace_key: 'store1:did:integrity:agent:aaa', store_id: 'store1', writable: false }),
        enrichment({ id: 'did:integrity:agent:aaa', namespace_state: 'cortex', namespace_key: 'store2:did:integrity:agent:aaa', store_id: 'store2', writable: true }),
        // A Cortex-only DID that is not in the account fleet stays out.
        enrichment({ id: 'did:integrity:agent:ccc', alias: 'cortex-only', namespace_state: 'cortex', namespace_key: 'store1:did:integrity:agent:ccc' }),
      ],
    );
    expect(roster.map(a => a.alias)).toEqual(['agy', 'nurse.rachel']);
    expect(roster[0].namespace_key).toBe('store2:did:integrity:agent:aaa');
    expect(roster[1].namespace_state).toBe('unavailable');
  });

  it('keeps fleet order and labels, and excludes synthetic personas', () => {
    const roster = mergeFleetRoster(
      [
        fleetAgent({ id: 'did:integrity:agent:bbb', handle: 'quant', name: 'quant' }),
        fleetAgent({ id: 'did:integrity:agent:demo', handle: 'demo', synthetic: true }),
        fleetAgent({ id: 'did:integrity:agent:aaa', handle: 'agy', name: 'agy' }),
      ],
      [enrichment({ id: 'did:integrity:agent:aaa', alias: 'stale-cortex-label' })],
    );
    expect(roster.map(a => a.alias)).toEqual(['quant', 'agy']);
  });
});
