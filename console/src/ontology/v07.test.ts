import { describe, expect, it } from 'vitest';
import {
  ONTOLOGY_VERSION,
  classifyDid,
  controlZoneSpec,
  formatPassportKey,
  hasIdentityConflict,
  normalizeAnchorState,
  normalizeBindingState,
  normalizeLiveness,
  splitRealAndSynthetic,
  upstreamStateMeta,
} from './v07';

describe('xibalba-ontology v0.7 helpers', () => {
  it('pins canonical version 0.7.0', () => {
    expect(ONTOLOGY_VERSION).toBe('0.7.0');
  });

  it('classifies SubjectId vs LegacyKeyId without promoting legacy keys', () => {
    expect(classifyDid('did:integrity:agent:jjszoehypxtdwcye536ybwyzhy').id).toBe('SubjectId');
    const legacy = classifyDid('did:integrity:' + 'ab'.repeat(32));
    expect(legacy.id).toBe('LegacyKeyId');
    expect(legacy.rotatable).toBe(false);
    expect(classifyDid('did:other:123').id).toBe('Unknown');
  });

  it('never derives active liveness when absent', () => {
    expect(normalizeLiveness(null).id).toBe('LivenessUnknown');
    expect(normalizeLiveness(undefined).id).toBe('LivenessUnknown');
    expect(normalizeLiveness('').label).toBe('unknown (not observed)');
    expect(normalizeLiveness('enforcing').id).toBe('LivenessEnforcing');
    expect(normalizeLiveness('LivenessQuarantined').id).toBe('LivenessQuarantined');
  });

  it('preserves all ERC-8004 binding states and formats composite passport key', () => {
    expect(normalizeBindingState('verified').id).toBe('BindingVerified');
    expect(normalizeBindingState('stale').id).toBe('BindingPending');
    expect(normalizeBindingState('transfer_conflict').id).toBe('BindingRevoked');
    expect(formatPassportKey({ token_id: 7, chain_id: 84532, binding_state: 'BindingVerified' })).toBe('#7 · c84532 · Verified');
  });

  it('maps control zones and anchor states cleanly', () => {
    expect(controlZoneSpec('green').ceiling).toBe('Execute');
    expect(controlZoneSpec('yellow').ceiling).toBe('Draft');
    expect(controlZoneSpec('red').ceiling).toBe('Read');
    expect(normalizeAnchorState('anchored').id).toBe('AnchorStateAnchored');
    expect(normalizeAnchorState('failed').id).toBe('AnchorStateFailed');
    expect(normalizeAnchorState(null).id).toBe('AnchorStatePending');
  });

  it('segregates synthetic personas and flags host identity conflicts', () => {
    const { real, synthetic } = splitRealAndSynthetic([
      { id: '1', synthetic: false },
      { id: '2', synthetic: true },
    ]);
    expect(real).toHaveLength(1);
    expect(synthetic).toHaveLength(1);
    expect(hasIdentityConflict({ hosts: [{}, {}] })).toBe(true);
    expect(hasIdentityConflict({ identity_conflict: true })).toBe(true);
    expect(hasIdentityConflict({ hosts: [{}] })).toBe(false);
  });

  it('classifies Render upstream states', () => {
    expect(upstreamStateMeta('rate_limited').label).toContain('429');
    expect(upstreamStateMeta('suspended').label).toContain('503');
  });
});
