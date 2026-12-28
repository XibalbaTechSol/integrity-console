import { describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({
  SHIELD_TENANT_ID: '',
  ORACLE_URL: 'http://localhost:8080',
  BCC_MIDDLEWARE_URL: 'http://localhost:8000',
}));
vi.mock('./shieldBackend', () => ({ shieldBackend: { agents: vi.fn() } }));

import { fetchDeviceAgents, toDeviceAgentStatus } from './deviceAgents';
import { shieldBackend } from './shieldBackend';
import type { ShieldFleetAgent } from '../types/shield';

const row = (overrides: Partial<ShieldFleetAgent> = {}): ShieldFleetAgent => ({
  agent_id: 'did:integrity:agent:g6r7tjfcwabqa4wgt6w5gdgxtu',
  did: 'did:integrity:agent:g6r7tjfcwabqa4wgt6w5gdgxtu',
  handle: 'xibalba.agy',
  name: 'Xibalba AGY',
  display_name: 'Xibalba AGY',
  instance_label: 'xibalba.agy on ws-1',
  identity_conflict: false,
  reasoning_scope: null,
  wallet_address: null,
  controller: null,
  oracle_registered: true,
  seen_unregistered: false,
  registration_status: 'registered',
  membership_state: 'Registered',
  deployment_scope: 'DedicatedLocal',
  devices: [],
  hosts: [{ host: 'xbi:host/ws-1', host_name: 'ws-1' }],
  memory_scope: null,
  enrolled_at: null,
  last_seen_at: null,
  did_class: 'DidClassSubject',
  asserted_by: 'local-control-plane',
  observed_on: ['shield'],
  liveness_state: null,
  harness: 'DaemonHarness',
  agent_role: 'EndpointEnforcerRole',
  available_agents: [],
  source: 'ontology_snapshot',
  sources: ['ontology_snapshot'],
  synthetic: false,
  ...overrides,
});

describe('toDeviceAgentStatus', () => {
  it('never derives liveness from registration', () => {
    const agent = toDeviceAgentStatus(row({ registration_status: 'registered', liveness_state: null }));
    expect(agent.status).toBe('unknown');
    expect(agent.livenessState).toBeNull();
  });

  it('carries observed liveness when the projection reports it', () => {
    expect(toDeviceAgentStatus(row({ liveness_state: 'Enforcing' })).status).toBe('enforcing');
    expect(toDeviceAgentStatus(row({ liveness_state: 'Quarantined' })).status).toBe('quarantined');
  });

  it('keeps the v0.8 identity and evidence axis instead of dropping it', () => {
    const agent = toDeviceAgentStatus(row());
    expect(agent.didClass).toBe('DidClassSubject');
    expect(agent.assertedBy).toBe('local-control-plane');
    expect(agent.observedOn).toEqual(['shield']);
    expect(agent.instanceLabel).toBe('xibalba.agy on ws-1');
    expect(agent.agentRole).toBe('EndpointEnforcerRole');
  });

  it('normalizes pre-v0.8 DID class labels to the canonical v0.8 names', () => {
    expect(toDeviceAgentStatus(row({ did_class: 'SubjectId' })).didClass).toBe('DidClassSubject');
    expect(toDeviceAgentStatus(row({ did_class: 'LegacyKeyId' })).didClass).toBe('DidClassKey');
    expect(toDeviceAgentStatus(row({ did_class: 'DidClassKey' })).didClass).toBe('DidClassKey');
    expect(toDeviceAgentStatus(row({ did_class: null })).didClass).toBeNull();
  });

  it('surfaces an identity conflict rather than collapsing hosts', () => {
    expect(toDeviceAgentStatus(row({ identity_conflict: true })).identityConflict).toBe(true);
  });

  it('humanizes the harness and reports absence honestly', () => {
    expect(toDeviceAgentStatus(row()).harness).toBe('daemon');
    expect(toDeviceAgentStatus(row({ harness: null })).harness).toBe('not reported');
  });

  it('preserves v0.8 ERC-8004 passport credentials including revoked/pending without inventing token ids', () => {
    const empty = toDeviceAgentStatus(row({ erc8004_identities: [], erc8004: null }));
    expect(empty.erc8004Identities).toEqual([]);
    expect(empty.erc8004).toBeNull();

    const withCreds = toDeviceAgentStatus(row({
      ontology_version: '0.8.0',
      erc8004_identities: [
        {
          registry: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
          chain_id: 84532,
          token_id: '11428',
          binding_state: 'BindingRevoked',
        },
        {
          registry: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
          chain_id: 84532,
          token_id: '11429',
          binding_state: 'BindingVerified',
          verified_at: '2026-12-19T21:24:26Z',
        },
      ],
    }));
    expect(withCreds.erc8004Identities).toHaveLength(2);
    expect(withCreds.erc8004?.token_id).toBe('11429');
    expect(withCreds.ontologyVersion).toBe('0.8.0');
  });
});

describe('Oracle enrichment mapping', () => {
  it('carries Oracle tier and telemetry last-seen instead of not reported', () => {
    const agent = toDeviceAgentStatus(row({
      verification_tier: 1,
      oracle_last_telemetry_at: '2026-12-22T10:23:24Z',
      liveness_state: 'active (telemetry <15m)',
    }));
    expect(agent.verificationTier).toBe(1);
    expect(agent.lastSeen).toBe('2026-12-22T10:23:24Z');
    expect(agent.status).toBe('active');
  });
  it('stale telemetry is idle, never active', () => {
    expect(toDeviceAgentStatus(row({ liveness_state: 'stale (no recent telemetry)' })).status).toBe('idle');
  });
});

describe('fetchDeviceAgents', () => {
  it('resolves the fleet without a client-selected tenant', async () => {
    vi.mocked(shieldBackend.agents).mockResolvedValue({ tenant_id: 'server-resolved', agents: [] });
    await expect(fetchDeviceAgents()).resolves.toEqual([]);
    // No tenant param: the backend owns tenant scope.
    expect(shieldBackend.agents).toHaveBeenCalledWith(undefined);
  });
});
