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
  did_class: 'SubjectId',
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

  it('keeps the v0.6 identity and evidence axis instead of dropping it', () => {
    const agent = toDeviceAgentStatus(row());
    expect(agent.didClass).toBe('SubjectId');
    expect(agent.assertedBy).toBe('local-control-plane');
    expect(agent.observedOn).toEqual(['shield']);
    expect(agent.instanceLabel).toBe('xibalba.agy on ws-1');
    expect(agent.agentRole).toBe('EndpointEnforcerRole');
  });

  it('surfaces an identity conflict rather than collapsing hosts', () => {
    expect(toDeviceAgentStatus(row({ identity_conflict: true })).identityConflict).toBe(true);
  });

  it('humanizes the harness and reports absence honestly', () => {
    expect(toDeviceAgentStatus(row()).harness).toBe('daemon');
    expect(toDeviceAgentStatus(row({ harness: null })).harness).toBe('not reported');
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
