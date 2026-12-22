import { BRIDGE_CREDENTIALS, SHIELD_BACKEND_URL, SHIELD_BACKEND_TOKEN } from '../config';

// Client for xibalba-shield's backend API (shield/backend/api.py — stdlib http.server,
// localhost:8765 by default). Admin routes require Bearer token. Device routes require
// per-device tokens issued during enrollment.

import type {
    ShieldDashboardSummary,
    ShieldDetectionQuality,
    ShieldDevice,
    ShieldFleetAgent,
    ShieldAgentBinding,
    ShieldEnforcementOutcome,
    ShieldEnrollment,
    ShieldExporterStatus,
    ShieldIntegration,
    ShieldSeedResult,
    ShieldPolicyBundle,
    ShieldPolicyPackManifest,
    ShieldPolicyHistoryEntry,
    ShieldOpaStatus,
} from '../types/shield';

export type {
    ShieldDashboardSummary,
    ShieldDecision,
    ShieldDecisionAction,
    ShieldDecisionRecord,
    ShieldDetectionQuality,
    ShieldDevice,
    ShieldFleetAgent,
    ShieldAgentBinding,
    ShieldEnforcementOutcome,
    ShieldEnrollment,
    ShieldExporterStatus,
    ShieldIntegration,
    ShieldPolicyBundle,
    ShieldSeedResult,
    ShieldPolicyPackManifest,
    ShieldPolicyHistoryEntry,
    ShieldOpaStatus,
} from '../types/shield';

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

// With the default same-origin proxy the token is empty and the proxy authenticates;
// only an explicitly configured token is sent from the browser.
function authHeaders(token: string): Record<string, string> {
    return token ? { Authorization: `Bearer ${token}` } : {};
}

async function adminGet<T>(path: string, params?: Record<string, string>, token = SHIELD_BACKEND_TOKEN): Promise<T> {
    // Base = page origin, so an empty (same-origin) SHIELD_BACKEND_URL is valid.
    const url = new URL(`${SHIELD_BACKEND_URL}${path}`, window.location.origin);
    if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    const response = await fetch(url.toString(), {
        headers: authHeaders(token),
        credentials: BRIDGE_CREDENTIALS,
    });
    if (!response.ok) {
        const body = await response.json().catch(() => ({ error: response.statusText }));
        throw Object.assign(new Error(body.error ?? `shield-backend request failed: ${response.status}`), { status: response.status });
    }
    return response.json() as Promise<T>;
}

async function adminPost<T>(path: string, payload: Record<string, unknown>, token = SHIELD_BACKEND_TOKEN): Promise<T> {
    const response = await fetch(`${SHIELD_BACKEND_URL}${path}`, {
        method: 'POST',
        credentials: BRIDGE_CREDENTIALS,
        headers: {
            'Content-Type': 'application/json',
            ...authHeaders(token),
        },
        body: JSON.stringify(payload),
    });
    if (!response.ok) {
        const body = await response.json().catch(() => ({ error: response.statusText }));
        throw Object.assign(new Error(body.error ?? `shield-backend request failed: ${response.status}`), { status: response.status });
    }
    return response.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// API client — mirrors Shield backend's full route surface
// ---------------------------------------------------------------------------

export const shieldBackend = {
    // Health check is protected by the backend admin token in local/dev deployments. Reports
    // the HTTP status alongside the body so callers can tell "up but this admin token isn't
    // valid" (401/403) apart from a genuinely unreachable backend.
    health: () =>
        fetch(`${SHIELD_BACKEND_URL}/api/shield/health`, {
            headers: authHeaders(SHIELD_BACKEND_TOKEN),
            credentials: BRIDGE_CREDENTIALS,
        })
            .then(async r => ({ ...(await r.json().catch(() => ({ ok: false, service: 'shield' }))) as { ok: boolean; service: string }, httpStatus: r.status })),

    // Admin read routes. The tenant is optional on the fleet routes: the
    // backend resolves it from deployment config, and a caller-selected tenant
    // is rejected unless it matches. The console only sends one when an
    // isolated dev tenant is explicitly configured.
    dashboardSummary: (tenantId?: string, token = SHIELD_BACKEND_TOKEN) =>
        adminGet<ShieldDashboardSummary>('/api/shield/dashboard-summary', tenantId ? { tenant_id: tenantId } : undefined, token),
    listDevices: (tenantId?: string) =>
        adminGet<{ devices: ShieldDevice[] }>('/api/shield/devices', tenantId ? { tenant_id: tenantId } : undefined),
    // Account-scoped fleet projection (enrollment + fleet memberships for this
    // tenant, Oracle-enriched by DID). This is the roster source -- never the
    // Oracle's global /v1/agents directory.
    agents: (tenantId?: string, token = SHIELD_BACKEND_TOKEN) =>
        adminGet<{ tenant_id: string; agents: ShieldFleetAgent[] }>('/api/shield/agents', tenantId ? { tenant_id: tenantId } : undefined, token),
    agentBindings: (tenantId: string, deviceId: string) =>
        adminGet<{ bindings: ShieldAgentBinding[] }>(`/api/shield/devices/${encodeURIComponent(deviceId)}/agent-bindings`, { tenant_id: tenantId }),
    getDevice: (tenantId: string, deviceId: string) =>
        adminGet<ShieldDevice>(`/api/shield/devices/${encodeURIComponent(deviceId)}`, { tenant_id: tenantId }),
    exporterStatus: (tenantId?: string) =>
        adminGet<{ exporter_status: ShieldExporterStatus[] }>('/api/shield/exporter-status', tenantId ? { tenant_id: tenantId } : undefined),
    integrations: (tenantId: string) =>
        adminGet<{ integrations: ShieldIntegration[] }>('/api/shield/integrations', { tenant_id: tenantId }),
    // Real per-device execution results (what actually happened when a decision's chosen
    // action was carried out) and Shield's own detection-rate/precision/FPR/containment-
    // latency scorecard -- both computed server-side from recorded decisions, not fabricated
    // demo metrics. Not previously wired into the dashboard.
    enforcementOutcomes: (tenantId?: string, deviceId?: string) =>
        adminGet<{ enforcement_outcomes: ShieldEnforcementOutcome[] }>(
            '/api/shield/enforcement-outcomes',
            deviceId ? { ...(tenantId ? { tenant_id: tenantId } : {}), device_id: deviceId } : (tenantId ? { tenant_id: tenantId } : undefined),
        ),
    detectionQuality: (tenantId?: string) =>
        adminGet<{ detection_quality: ShieldDetectionQuality[] }>('/api/shield/detection-quality', tenantId ? { tenant_id: tenantId } : undefined),

    // Admin write routes
    enrollDevice: (payload: { tenant_id: string; device_id: string; device_role?: string }, token?: string) =>
        adminPost<ShieldEnrollment>('/api/shield/enroll', payload, token),
    setDeviceAgentBindingStatus: (payload: { tenant_id: string; device_id: string; agent_id: string; action: 'detach' | 'revoke' }, token?: string) =>
        adminPost<{ binding: Record<string, unknown> }>(
            `/api/shield/devices/${encodeURIComponent(payload.device_id)}/agent-bindings/${encodeURIComponent(payload.agent_id)}/${payload.action}`,
            { tenant_id: payload.tenant_id, device_id: payload.device_id, agent_id: payload.agent_id },
            token,
        ),
    seedDemo: (payload: { tenant_id: string } | string, token = SHIELD_BACKEND_TOKEN) =>
        adminPost<ShieldSeedResult>('/api/shield/demo/seed', typeof payload === 'string' ? { tenant_id: payload } : payload, token),
    // Generic cross-system test-run log (~/.claude/plans/velvet-giggling-quill.md) -- see
    // shield/backend/store.py's test_events table. Used by the Guided System Test wizard's
    // fan-out helper (testResults.ts), not by Shield's own test step.
    recordTestEvent: (
        payload: { agent_id?: string; test_name: string; status: string; detail?: string; metadata?: Record<string, unknown>; tenant_id?: string },
        token = SHIELD_BACKEND_TOKEN,
    ) => adminPost<{ ok: boolean; id: number }>('/api/shield/test-events', payload, token),
    listTestEvents: (tenantId = 'dashboard', token = SHIELD_BACKEND_TOKEN) =>
        adminGet<{ test_events: Array<{ id: number; tenant_id: string; agent_id: string | null; test_name: string; status: string; detail: string | null; metadata: Record<string, unknown>; recorded_at: string }> }>(
            '/api/shield/test-events', { tenant_id: tenantId }, token,
        ),
    putIntegration: (payload: { tenant_id: string; kind: string; integration_id?: string; config?: Record<string, unknown> }, token?: string) =>
        adminPost<{ ok: boolean; integration_id: string }>('/api/shield/integrations', payload, token),

    // Policy pack and OPA methods
    getPolicyPack: () =>
        adminGet<ShieldPolicyPackManifest>('/api/shield/nurse-rachel/policy-pack'),

    getOpaPolicies: (tenantId?: string) =>
        adminGet<ShieldOpaStatus>('/api/shield/opa/policies', tenantId ? { tenant_id: tenantId } : undefined),

    getPolicyDoc: (tenantId: string, deviceId: string) =>
        adminGet<Record<string, unknown>>(`/api/shield/policies/${encodeURIComponent(tenantId)}/${encodeURIComponent(deviceId)}`),

    putPolicyDoc: (tenantId: string, deviceId: string, policyDoc: Record<string, unknown>) =>
        adminPost<ShieldPolicyBundle>(
            `/api/shield/policies/${encodeURIComponent(tenantId)}/${encodeURIComponent(deviceId)}`,
            policyDoc,
        ),

    getPolicyHistory: (tenantId: string, deviceId: string) =>
        adminGet<{ history: ShieldPolicyHistoryEntry[] }>(
            '/api/shield/policy-history',
            { tenant_id: tenantId, device_id: deviceId },
        ),

    rollbackPolicy: (tenantId: string, deviceId: string, historyId: number) =>
        adminPost<ShieldPolicyBundle>(
            '/api/shield/policy-history/rollback',
            { tenant_id: tenantId, device_id: deviceId, history_id: historyId },
        ),
};
