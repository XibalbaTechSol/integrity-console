/**
 * Live Shield Telemetry Client
 * Connects to the local Xibalba Shield Cockpit Daemon (default http://127.0.0.1:8788)
 * providing real-time CPU, RAM, Network I/O, process count, port states, and enforcement status.
 */

export interface ShieldResourceBucket {
  cpu_cores: number;
  cpu_ghz: number;
  cpu_pct: number;
  cpu_temp_c: number;
  ctxt_kps: number;
  disk_read_kbps: number;
  disk_write_kbps: number;
  gpu_temp_c: number;
  intr_kps: number;
  label: string;
  load_15m: number;
  load_1m: number;
  load_5m: number;
  net_rx_kbps: number;
  net_rx_total_mb: number;
  net_tx_kbps: number;
  net_tx_total_mb: number;
  ram_pct: number;
  ram_total_gb: number;
  ram_used_gb: number;
  shield_rss_mb: number;
  swap_pct: number;
  swap_total_gb: number;
  swap_used_gb: number;
  tcp_established: number;
  tcp_listen: number;
  tcp_time_wait: number;
  threads_total: number;
}

export interface ShieldResourcesSnapshot {
  buckets: ShieldResourceBucket[];
  current: ShieldResourceBucket;
}

export interface ShieldDaemonProbe {
  status: 'online' | 'offline';
  daemon: string;
  device_id: string;
  device_did: string;
  quarantined: boolean;
  enforcement_mode: string;
  version: string;
}

export interface ShieldDaemonStatus {
  device_id: string;
  device_did: string;
  enforcement_mode: string;
  policy_version: string;
  device_quarantined: boolean;
  crypto_suite: string;
  agent_network_flow_count: number;
  blocked_flow_count: number;
  frozen_count: number;
  malicious_task_count: number;
  pending_hitl_count: number;
}

export interface ShieldPosture {
  hardware: {
    disk_encryption: string;
    secure_boot: string;
    tpm: string;
  };
  privacy_boundary: {
    air_gapped: boolean;
    stays_local: string[];
    synced_to_cloud: string[];
  };
  self_integrity: {
    did_key_permissions: string;
    mcp_firewall: string;
    policy_signature: string;
    receipt_chain: string;
  };
}

export interface ShieldPortInfo {
  bind_address: string;
  blocked: boolean;
  exposure: 'LOOPBACK' | 'LAN_EXPOSED' | string;
  pid: number;
  port: number;
  process_name: string;
  protocol: string;
  state: string;
  suspicious: boolean;
}

export interface ShieldPortsSnapshot {
  exposed_count: number;
  listening_count: number;
  ports: ShieldPortInfo[];
}

export interface ShieldActivityBucket {
  allowed: number;
  blocked: number;
  label: string;
  network_flows: number;
  redactions: number;
}

export interface ShieldActivitySeries {
  buckets: ShieldActivityBucket[];
}

export interface ShieldAuditExport {
  bundle: {
    agent_network_flows: unknown[];
    agents: unknown[];
    air_gapped: boolean;
    blocked_destinations: unknown[];
    device_did: string;
    device_id: string;
    device_quarantined: boolean;
    enforcement_mode: string;
    exported_at: string;
    frozen_processes: unknown[];
    malicious_tasks: unknown[];
    posture: ShieldPosture;
    quarantined_agents: string[];
    schema: string;
    vault: {
      protected_paths: Array<{ label: string; locked: boolean; path: string }>;
      recent_redactions: unknown[];
      total_redactions: number;
    };
  };
  signature: string;
}

const DEFAULT_SHIELD_PORT = 8788;
const DEFAULT_SHIELD_URL = `http://127.0.0.1:${DEFAULT_SHIELD_PORT}`;
// No bundled credential: a token compiled into the dashboard is public.
// Callers that hold a daemon token pass it explicitly / via setToken().
const DEFAULT_SHIELD_TOKEN = '';

export class ShieldTelemetryClient {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl = DEFAULT_SHIELD_URL, token = DEFAULT_SHIELD_TOKEN) {
    // Never send the daemon token over plaintext to a non-loopback host.
    try {
      const url = new URL(baseUrl);
      const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
      if (url.protocol === 'http:' && !loopback) url.protocol = 'https:';
      this.baseUrl = url.toString().replace(/\/$/, '');
    } catch {
      this.baseUrl = DEFAULT_SHIELD_URL;
    }
    this.token = token;
  }

  setToken(token: string) {
    this.token = token;
  }

  async probe(): Promise<ShieldDaemonProbe | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/probe`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldDaemonProbe;
    } catch {
      return null;
    }
  }

  async getResources(): Promise<ShieldResourcesSnapshot | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/resources`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldResourcesSnapshot;
    } catch {
      return null;
    }
  }

  async getStatus(): Promise<ShieldDaemonStatus | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/status`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldDaemonStatus;
    } catch {
      return null;
    }
  }

  async getPosture(): Promise<ShieldPosture | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/posture`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldPosture;
    } catch {
      return null;
    }
  }

  async getPorts(): Promise<ShieldPortsSnapshot | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/ports`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldPortsSnapshot;
    } catch {
      return null;
    }
  }

  async getActivitySeries(): Promise<ShieldActivitySeries | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/activity-series`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldActivitySeries;
    } catch {
      return null;
    }
  }

  async getAuditExport(): Promise<ShieldAuditExport | null> {
    try {
      const res = await fetch(`${this.baseUrl}/local/audit/export`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      });
      if (!res.ok) return null;
      return (await res.json()) as ShieldAuditExport;
    } catch {
      return null;
    }
  }

  /**
   * Starts a real-time polling stream yielding resource snapshots every `intervalMs`.
   * Returns an unsubscribe function.
   */
  subscribeResources(
    onData: (snapshot: ShieldResourcesSnapshot) => void,
    onError?: (err: any) => void,
    intervalMs = 3000
  ): () => void {
    let active = true;

    const poll = async () => {
      if (!active) return;
      try {
        const snap = await this.getResources();
        if (snap && active) {
          onData(snap);
        }
      } catch (err) {
        if (onError && active) onError(err);
      }
      if (active) {
        timerId = setTimeout(poll, intervalMs);
      }
    };

    let timerId = setTimeout(poll, 100);

    return () => {
      active = false;
      clearTimeout(timerId);
    };
  }
}

export const shieldTelemetry = new ShieldTelemetryClient();
