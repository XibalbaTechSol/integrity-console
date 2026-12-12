import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ShieldTelemetryClient } from './shieldTelemetry';

describe('ShieldTelemetryClient', () => {
  let client: ShieldTelemetryClient;

  beforeEach(() => {
    client = new ShieldTelemetryClient('http://127.0.0.1:8788', 'test-token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('probes local Shield daemon correctly', async () => {
    const mockProbe = {
      status: 'online',
      daemon: 'shield-daemon',
      device_id: 'dev-123',
      device_did: 'did:key:123',
      quarantined: false,
      enforcement_mode: 'ENFORCE',
      version: '0.1.0'
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockProbe
    } as Response);

    const result = await client.probe();
    expect(result).toEqual(mockProbe);
    expect(globalThis.fetch).toHaveBeenCalledWith('http://127.0.0.1:8788/local/probe', {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
  });

  it('fetches resources with bearer authorization', async () => {
    const mockResources = {
      buckets: [],
      current: {
        cpu_cores: 16,
        cpu_ghz: 4.2,
        cpu_pct: 12.5,
        cpu_temp_c: 45,
        ctxt_kps: 100,
        disk_read_kbps: 10,
        disk_write_kbps: 5,
        gpu_temp_c: 40,
        intr_kps: 50,
        label: 'now',
        load_15m: 1.0,
        load_1m: 0.8,
        load_5m: 0.9,
        net_rx_kbps: 200,
        net_rx_total_mb: 50,
        net_tx_kbps: 100,
        net_tx_total_mb: 25,
        ram_pct: 42.1,
        ram_total_gb: 32,
        ram_used_gb: 13.5,
        shield_rss_mb: 85,
        swap_pct: 0,
        swap_total_gb: 8,
        swap_used_gb: 0,
        tcp_established: 14,
        tcp_listen: 8,
        tcp_time_wait: 2,
        threads_total: 450
      }
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => mockResources
    } as Response);

    const result = await client.getResources();
    expect(result).toEqual(mockResources);
    expect(globalThis.fetch).toHaveBeenCalledWith('http://127.0.0.1:8788/local/resources', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer test-token'
      }
    });
  });

  it('handles probe network failure gracefully', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Connection refused'));
    const result = await client.probe();
    expect(result).toBeNull();
  });

  it('fetches posture, ports, and activity series with authorization', async () => {
    const mockPosture = {
      device_id: 'dev-1',
      tpm_present: true,
      firewall_active: true,
      secure_boot: true,
      disk_encrypted: true,
      keyfile_permissions_ok: true,
      receipt_chain_valid: true,
      checked_at: '2026-12-12T00:00:00Z',
    };
    const mockPorts = {
      ports: [{ port: 8788, protocol: 'tcp', state: 'LISTEN', pid: 1234, process_name: 'shield' }],
      total: 1,
      captured_at: '2026-12-12T00:00:00Z',
    };
    const mockSeries = {
      buckets: [{ timestamp: '2026-12-12T00:00:00Z', blocked_egress: 0, shadow_ai_alerts: 0, mcp_actions: 5, containment_events: 1 }],
      window_minutes: 60,
    };

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => mockPosture } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => mockPorts } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => mockSeries } as Response);

    const posture = await client.getPosture();
    const ports = await client.getPorts();
    const series = await client.getActivitySeries();

    expect(posture).toEqual(mockPosture);
    expect(ports).toEqual(mockPorts);
    expect(series).toEqual(mockSeries);
  });
});
