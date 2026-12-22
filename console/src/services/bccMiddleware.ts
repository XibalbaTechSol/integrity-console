import { BCC_MIDDLEWARE_URL, BRIDGE_CREDENTIALS } from '../config';
import { oracle, type AuditLogEntryDto } from './oracle';

// Real client for bcc_middleware surfaces.
//
// Admin: only one real, narrow runtime-config surface exists today: the
// clinical-agent allowlist OPA data document (bcc.rego's
// `data.clinical_allowlist.agents` extension point) — see
// bcc_middleware/app/main.py's get/set_clinical_allowlist. Everything else
// about policy behavior (thresholds, new rule types) requires editing the
// read-only-mounted .rego files and redeploying the opa container; there is
// no admin surface for that, and this client doesn't pretend otherwise.
//
// Intent log: bcc_middleware has no list endpoint of its own. Its real
// ALLOW/DENY decisions are reported to the Oracle audit trail
// (POST /v1/audit/ingest -> public.audit_log), read back here through
// oracle.getAuditLog() (GET /v1/audit-log). Rows are shown exactly as
// recorded; fields the audit row does not carry (nonce, handle, enforced /
// shadow flags) stay null and render as "not reported" — never invented.
// This replaces generateSampleBccIntents(), which fabricated @agy rows
// (git status, /etc/hosts, 0.5 ITK transfer) with no label.

export interface BccIntentAuditLog {
    id: string;
    timestamp: string;
    agentId: string | null;
    /** Handle from audit metadata when present; otherwise a shortened DID. */
    agentLabel: string;
    intentType: string;
    action: string;
    authorized: boolean;
    /** Null when the audit row does not report enforcement mode. */
    enforced: boolean | null;
    shadowWouldDeny: boolean | null;
    reason: string;
    nonce: number | null;
    source: string;
}

function metaString(meta: Record<string, unknown> | null | undefined, key: string): string | null {
    const v = meta?.[key];
    return typeof v === 'string' && v ? v : null;
}

function metaBool(meta: Record<string, unknown> | null | undefined, key: string): boolean | null {
    const v = meta?.[key];
    return typeof v === 'boolean' ? v : null;
}

function metaNumber(meta: Record<string, unknown> | null | undefined, key: string): number | null {
    const v = meta?.[key];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function auditEntryToBccIntent(entry: AuditLogEntryDto): BccIntentAuditLog {
    const meta = entry.metadata ?? null;
    const handle = metaString(meta, 'agent_handle') ?? metaString(meta, 'handle');
    const agentId = entry.agent_id;
    return {
        id: entry.id,
        timestamp: entry.created_at,
        agentId,
        agentLabel: handle ?? (agentId ? `${agentId.slice(0, 24)}…` : 'unknown agent'),
        intentType: entry.intent_type ?? entry.event_type,
        action: entry.detail ?? entry.event_type,
        authorized: entry.decision === 'ALLOW',
        enforced: metaBool(meta, 'enforced'),
        shadowWouldDeny: metaBool(meta, 'shadow_would_deny'),
        reason: entry.reason_code ?? entry.decision,
        nonce: metaNumber(meta, 'nonce'),
        source: entry.source,
    };
}

class BccMiddlewareError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const res = await fetch(`${BCC_MIDDLEWARE_URL}${path}`, {
        ...options,
        // Hosted, this path is the userapi bridge's admin route and requires
        // the session cookie + admin allowlist; locally it is bcc_middleware.
        credentials: BRIDGE_CREDENTIALS,
        headers: { 'Content-Type': 'application/json', ...(options.headers as Record<string, string>) },
    });
    if (!res.ok) {
        throw new BccMiddlewareError(res.status, `bcc_middleware request failed: ${res.status} ${path}`);
    }
    return res.json();
}

export const bccMiddleware = {
    getClinicalAllowlist: () => request<{ agents: string[] }>('/v1/admin/clinical-allowlist'),
    setClinicalAllowlist: (agents: string[]) =>
        request<{ agents: string[] }>('/v1/admin/clinical-allowlist', {
            method: 'PUT',
            body: JSON.stringify({ agents }),
        }),
    /** Real recorded BCC decisions from the Oracle audit trail, newest first. */
    getIntentLog: async (limit = 50): Promise<BccIntentAuditLog[]> => {
        const rows = await oracle.getAuditLog(undefined, limit);
        return rows.map(auditEntryToBccIntent);
    },
};

export { BccMiddlewareError };
