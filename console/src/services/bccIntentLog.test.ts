import { describe, expect, it } from 'vitest';
import { auditEntryToBccIntent } from './bccMiddleware';

describe('auditEntryToBccIntent', () => {
    it('maps a recorded ALLOW row without inventing missing fields', () => {
        const row = auditEntryToBccIntent({
            id: 'a1',
            agent_id: 'did:integrity:agent:abc123',
            source: 'bcc_middleware',
            event_type: 'bcc_intercept',
            decision: 'ALLOW',
            reason_code: 'POLICY_ALLOW',
            detail: 'tool_execution: read chart',
            intent_type: 'TOOL_EXECUTION',
            metadata: null,
            created_at: '2026-12-22T10:00:00Z',
        });
        expect(row.authorized).toBe(true);
        expect(row.intentType).toBe('TOOL_EXECUTION');
        expect(row.action).toBe('tool_execution: read chart');
        expect(row.nonce).toBeNull();
        expect(row.enforced).toBeNull();
        expect(row.agentLabel).toContain('did:integrity:agent:');
    });

    it('uses handle/nonce/shadow flags from metadata when reported', () => {
        const row = auditEntryToBccIntent({
            id: 'a2',
            agent_id: 'did:integrity:agent:xyz',
            source: 'bcc_middleware',
            event_type: 'bcc_intercept',
            decision: 'DENY',
            reason_code: null,
            detail: null,
            intent_type: null,
            metadata: { agent_handle: 'nurse.rachel', nonce: 42, enforced: false, shadow_would_deny: true },
            created_at: '2026-12-22T10:01:00Z',
        });
        expect(row.authorized).toBe(false);
        expect(row.agentLabel).toBe('nurse.rachel');
        expect(row.nonce).toBe(42);
        expect(row.enforced).toBe(false);
        expect(row.shadowWouldDeny).toBe(true);
        expect(row.reason).toBe('DENY');
    });
});
