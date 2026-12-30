import { describe, it, expect, vi, afterEach } from 'vitest';
import { userapi } from './userapi';
import { USERAPI_URL } from '../config';

describe('Auth0 sign-in routing', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('routes Google/GitHub through the userapi Auth0 authorize endpoint', () => {
    vi.stubGlobal('window', { location: { origin: 'https://integrity-console-test-d8q0.onrender.com' } });
    for (const provider of ['google', 'github'] as const) {
      const url = new URL(userapi.auth0AuthorizeUrl(provider));
      expect(url.origin + url.pathname).toBe(
        `${USERAPI_URL.replace(/\/+$/, '')}/auth/auth0/${provider}/authorize`,
      );
      expect(url.searchParams.get('redirect_to')).toBe(
        'https://integrity-console-test-d8q0.onrender.com/auth',
      );
      // No Auth0 tenant/client parameters are constructed in the browser;
      // userapi pins the connection server-side.
      expect(url.searchParams.get('client_id')).toBeNull();
      expect(url.searchParams.get('connection')).toBeNull();
    }
  });
});
