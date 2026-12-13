// Secure-transfer guard for every service origin: a non-loopback http://
// URL is upgraded to https:// so credentials/cookies are never sent in
// plaintext (and an https page never makes a mixed-content call) because of
// a misconfigured VITE_* value. Loopback http stays for local daemons.
export function secureServiceUrl(raw: string): string {
  if (!raw || raw.startsWith('/')) return raw;
  try {
    const url = new URL(raw);
    const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    if (url.protocol === 'http:' && !loopback) url.protocol = 'https:';
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return raw;
  }
}

// True when fetching `raw` from the browser keeps data encrypted or on
// loopback. Used before calling arbitrary agent-supplied endpoints.
export function isSecureTransferUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.username || url.password) return false;
    return url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(url.hostname));
  } catch {
    return false;
  }
}

// VITE_* values are compiled into the public bundle: a bearer token set
// there is published, not secret. Honor them only in dev builds; production
// must use the same-origin proxy / HttpOnly cookie paths.
const devOnlyToken = (value: string | undefined): string =>
  import.meta.env.PROD ? '' : (value || '');

export const USERAPI_URL = secureServiceUrl(import.meta.env.VITE_USERAPI_URL || 'http://localhost:8090');
const IS_HOSTED_USERAPI = !USERAPI_URL.includes('localhost') && !USERAPI_URL.includes('127.0.0.1');
export const ORACLE_URL = secureServiceUrl(import.meta.env.VITE_ORACLE_URL || (IS_HOSTED_USERAPI ? USERAPI_URL : 'http://localhost:8080'));
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '209789763691-lu1kmbqgbr21b35j0gcve5g6caskv5k2.apps.googleusercontent.com';
export const BCC_MIDDLEWARE_URL = secureServiceUrl(import.meta.env.VITE_BCC_MIDDLEWARE_URL || (IS_HOSTED_USERAPI ? USERAPI_URL : 'http://localhost:8000'));
export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID) || 84532;
// A global Oracle directory is useful for an explicitly enabled operator/dev view,
// but it is not an authorization boundary. Production agent selection must come from
// the authenticated userapi ownership projection.
export const ALLOW_UNSCOPED_AGENT_DIRECTORY = import.meta.env.VITE_ALLOW_UNSCOPED_AGENT_DIRECTORY === 'true';
// xibalba-cortex's local_api.py (stdlib http.server, read-only) -- a separate local
// project, not part of this repo's own backend stack. Run it with:
//   .venv/bin/python -m xibalba_cortex.local_api --home ~/.hermes/xibalba-cortex \
//     --allowed-origin http://localhost:5173
// Same-origin dev proxy keeps Cortex's HttpOnly cookie on the localhost host shared
// by the three browser UIs. Production may override this with an explicit API origin.
// The same-origin /cortex-api proxy (vite.config.ts) is served by both the dev server and
// `vite preview`, and attaches the bearer token server-side.
export const GRAPH_MEMORY_URL = secureServiceUrl(import.meta.env.VITE_GRAPH_MEMORY_URL || (IS_HOSTED_USERAPI ? `${USERAPI_URL}/cortex-api` : '/cortex-api'));
// Cortex local_api requires an explicit bearer token. Keep this opt-in so a
// production dashboard never silently sends a development credential.
export const GRAPH_MEMORY_TOKEN = devOnlyToken(import.meta.env.VITE_GRAPH_MEMORY_TOKEN);
// xibalba-shield's backend API (shield/backend/api.py). Default is same-origin: the
// vite.config.ts `/api/shield` proxy forwards to the canonical control plane on
// 127.0.0.1:8435 and attaches the admin token server-side, so no Shield credential is
// compiled into this bundle. An explicit VITE_SHIELD_BACKEND_URL/TOKEN still overrides.
export const SHIELD_BACKEND_URL = secureServiceUrl(import.meta.env.VITE_SHIELD_BACKEND_URL || (IS_HOSTED_USERAPI ? USERAPI_URL : ''));
export const SHIELD_BACKEND_TOKEN = devOnlyToken(import.meta.env.VITE_SHIELD_BACKEND_TOKEN);
// Shield's and Cortex's own operator UIs (not their backend API origins above) -- used for
// "open console" deep links from the dashboard's summary cards. Each is a fully separate
// app with its own cookie-authenticated login; the dashboard never proxies their UI.
export const SHIELD_UI_URL = secureServiceUrl(import.meta.env.VITE_SHIELD_UI_URL || (IS_HOSTED_USERAPI ? 'https://xibalba-shield.onrender.com' : 'https://localhost:9444'));
export const CORTEX_UI_URL = secureServiceUrl(import.meta.env.VITE_CORTEX_UI_URL || (IS_HOSTED_USERAPI ? 'https://cortex-managed-pilot.onrender.com' : 'http://127.0.0.1:4174'));
// Shield tenants are control-plane namespaces, not agent DIDs. Keep the mapping
// deployment-configurable; falling back to the selected agent remains useful for
// isolated demo tenants but must never be mistaken for production identity mapping.
// No hardcoded tenant fallback: the backend serves only its configured
// SHIELD_TENANT_ID and fails closed otherwise, so the console must be built
// with the matching VITE_SHIELD_TENANT_ID for hosted deployments.
export const SHIELD_TENANT_ID = import.meta.env.VITE_SHIELD_TENANT_ID || '';
// Hosted bridge routes on the userapi require the HttpOnly session cookie;
// the local Oracle/Shield daemons use permissive CORS, which is incompatible
// with credentialed requests, so only send credentials in hosted mode.
export const BRIDGE_CREDENTIALS: RequestCredentials = IS_HOSTED_USERAPI ? 'include' : 'omit';

// Cross-UI agent handoff contract. Browser storage is origin-scoped, so the
// Dashboard, Cortex, and Shield dev UIs cannot share their selected agent via
// localStorage/sessionStorage. Keep the authoritative Cortex scope explicit in
// the URL instead: the pair {store_id, agent_id} is the namespace, never the DID
// alone. This is a handoff hint, not an authorization boundary.
export function sharedAgentParams(agent?: { id?: string; namespace_key?: string; store_id?: string }): string {
  if (!agent) return '';
  const params = new URLSearchParams();
  const agentId = agent.id || '';
  const storeId = agent.store_id || (agent.namespace_key?.includes(':') ? agent.namespace_key.split(':')[0] : '');
  if (agentId) params.set('agent_id', agentId);
  if (storeId) params.set('store_id', storeId);
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function withSharedAgentScope(url: string, agent?: { id?: string; namespace_key?: string; store_id?: string }): string {
  if (!agent) return url;
  const target = new URL(url, window.location.href);
  const params = new URLSearchParams(target.search);
  const agentId = agent.id || '';
  const storeId = agent.store_id || (agent.namespace_key?.includes(':') ? agent.namespace_key.split(':')[0] : '');
  if (agentId) params.set('agent_id', agentId);
  if (storeId) params.set('store_id', storeId);
  target.search = params.toString();
  return target.toString();
}
