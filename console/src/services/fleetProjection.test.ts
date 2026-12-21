import { describe, expect, it } from 'vitest';
import { dedupeFleet } from './fleetProjection';
import type { DeviceAgentStatus } from './deviceAgents';

const agent = (overrides: Partial<DeviceAgentStatus> & { id: string }): DeviceAgentStatus => ({
  name: 'agent',
  handle: '',
  harness: 'custom',
  runtime: 'not reported',
  status: 'idle',
  lastSeen: null,
  ed25519Fingerprint: overrides.id,
  registrationStatus: 'unregistered',
  membershipState: null,
  oracleRegistered: false,
  deploymentScope: 'TenantSoftware',
  sources: [],
  synthetic: false,
  ...overrides,
});

describe('dedupeFleet', () => {
  it('keeps one row per DID, even when the control plane lists it twice', () => {
    const rows = dedupeFleet([
      agent({ id: 'did:integrity:agent:aaa', handle: 'agy' }),
      agent({ id: 'did:integrity:agent:aaa', handle: 'xibalba.agy' }),
    ]);
    expect(rows).toHaveLength(1);
  });

  it('unions evidence instead of overwriting it', () => {
    const rows = dedupeFleet([
      agent({ id: 'did:integrity:agent:aaa', sources: ['shield-store'] }),
      agent({ id: 'did:integrity:agent:aaa', sources: ['oracle-directory', 'shield-store'] }),
    ]);
    expect(rows[0].sources.sort()).toEqual(['oracle-directory', 'shield-store']);
  });

  it('keeps the informative values when a later row is sparse', () => {
    const rows = dedupeFleet([
      agent({ id: 'did:integrity:agent:aaa', registrationStatus: 'registered', oracleRegistered: true, verificationTier: 1 }),
      agent({ id: 'did:integrity:agent:aaa', registrationStatus: '', oracleRegistered: false }),
    ]);
    expect(rows[0].registrationStatus).toBe('registered');
    expect(rows[0].oracleRegistered).toBe(true);
    expect(rows[0].verificationTier).toBe(1);
  });

  it('never hides a synthetic persona behind a real row with the same DID', () => {
    const rows = dedupeFleet([
      agent({ id: 'did:integrity:agent:aaa', synthetic: true }),
      agent({ id: 'did:integrity:agent:aaa', synthetic: false }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].synthetic).toBe(false);
  });
});
