import { describe, it, expect, vi, afterEach } from 'vitest';
import { isSecureTransferUrl, secureServiceUrl } from '../config';
import { ShieldTelemetryClient } from './shieldTelemetry';

describe('secureServiceUrl', () => {
  it('upgrades non-loopback http to https', () => {
    expect(secureServiceUrl('http://api.example.com:8090')).toBe('https://api.example.com:8090');
  });
  it('keeps loopback http for local daemons', () => {
    expect(secureServiceUrl('http://127.0.0.1:8435')).toBe('http://127.0.0.1:8435');
    expect(secureServiceUrl('http://localhost:8090')).toBe('http://localhost:8090');
  });
  it('keeps relative same-origin paths and https', () => {
    expect(secureServiceUrl('/cortex-api')).toBe('/cortex-api');
    expect(secureServiceUrl('https://api.example.com')).toBe('https://api.example.com');
  });
});

describe('isSecureTransferUrl (agent-supplied endpoints)', () => {
  it('accepts https and loopback http only', () => {
    expect(isSecureTransferUrl('https://agent.example.com/a2a')).toBe(true);
    expect(isSecureTransferUrl('http://127.0.0.1:9000/a2a')).toBe(true);
    expect(isSecureTransferUrl('http://agent.example.com/a2a')).toBe(false);
    expect(isSecureTransferUrl('https://user:pass@agent.example.com/')).toBe(false);
    expect(isSecureTransferUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('ShieldTelemetryClient credential handling', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends no Authorization header by default (no bundled token)', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({}),
    } as Response);
    await new ShieldTelemetryClient().getResources();
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it('upgrades a non-loopback http base URL before sending a token', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({}),
    } as Response);
    await new ShieldTelemetryClient('http://shield.example.com:8788', 'tok').getResources();
    expect(fetchMock.mock.calls[0][0]).toBe('https://shield.example.com:8788/local/resources');
  });
});
