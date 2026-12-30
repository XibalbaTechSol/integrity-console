import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'

// Same-origin proxies for the local Shield backend and Cortex API. The bearer
// tokens are read here, on the Node side, and attached to proxied requests only:
// they are never compiled into the browser bundle (VITE_* values are). Both the
// dev server and `vite preview` (the managed integrity-dashboard.service) use
// these, and both bind to loopback.
//
// Token files are the ones those services already use locally; override with
// DASHBOARD_SHIELD_TOKEN_FILE / DASHBOARD_CORTEX_TOKEN_FILE. A missing file
// leaves the request unauthenticated, so the page shows its honest
// "API unavailable" state instead of failing to start.
const shieldTokenFile =
  process.env.DASHBOARD_SHIELD_TOKEN_FILE ?? resolve(homedir(), '.xibalba-shield/backend-admin.token')
const cortexTokenFile =
  process.env.DASHBOARD_CORTEX_TOKEN_FILE ?? resolve(homedir(), '.hermes/xibalba-cortex/.viewer-dev.token')

function readToken(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : ''
}

function withBearer(
  target: string,
  tokenFile: string,
  extra: ProxyOptions = {},
  defaultTenant?: string,
): ProxyOptions {
  const token = readToken(tokenFile)
  return {
    target,
    ...extra,
    configure: (proxy) => {
      proxy.on('proxyReq', (request) => {
        // Replace, never forward, whatever Authorization the browser sent.
        request.removeHeader('Authorization')
        if (token) request.setHeader('Authorization', `Bearer ${token}`)
        if (
          defaultTenant &&
          request.path &&
          !request.path.includes('tenant_id=') &&
          !request.path.startsWith('/api/shield/health') &&
          !request.path.startsWith('/.well-known/')
        ) {
          const sep = request.path.includes('?') ? '&' : '?'
          request.path = `${request.path}${sep}tenant_id=${encodeURIComponent(defaultTenant)}`
        }
      })
    },
  }
}

const cortexUrl = process.env.DASHBOARD_CORTEX_URL ?? 'http://127.0.0.1:10055'
const shieldDefaultTenant = process.env.DASHBOARD_SHIELD_TENANT_ID ?? 'tenant-a'
const bccUrl = process.env.DASHBOARD_BCC_URL ?? 'http://127.0.0.1:8000'
const userApiUrl = process.env.DASHBOARD_USERAPI_URL ?? 'http://127.0.0.1:8090'
// The proxy attaches a bearer token server-side: refuse to send it over
// plaintext to a non-loopback target.
{
  const target = new URL(cortexUrl)
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(target.hostname)
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && loopback)) {
    throw new Error('DASHBOARD_CORTEX_URL must be https:// (http only for loopback)')
  }
}

const proxy: Record<string, ProxyOptions> = {
  // Canonical Shield control plane (retired 8421/8765 must not be revived).
  '/api/shield': withBearer('http://127.0.0.1:8435', shieldTokenFile, { changeOrigin: true }, shieldDefaultTenant),
  // Live local BCC middleware (Bounded Context Constraints gate).
  '/api/bcc/health': {
    target: bccUrl,
    changeOrigin: true,
    rewrite: () => '/health',
  },
  '/api/bcc/spool/status': {
    target: bccUrl,
    changeOrigin: true,
    rewrite: () => '/v1/audit/spool/status',
  },
  '/api/bcc/spool/receipts': {
    target: bccUrl,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api\/bcc\/spool\/receipts/, '/v1/audit/spool/receipts'),
  },
  '/api/bcc/verify-token': {
    target: bccUrl,
    changeOrigin: true,
    rewrite: () => '/v1/bcc/verify_token',
  },
  // Super-Cortex API & Studio (replaced legacy 8420 xibalba-cortex-local-api).
  '/cortex-api': withBearer(cortexUrl, cortexTokenFile, {
    changeOrigin: false,
    rewrite: (path) => path.replace(/^\/cortex-api/, ''),
  }),
  // Optional local UserAPI passthrough when running backend on :8090.
  '/api/system': { target: userApiUrl, changeOrigin: true },
  '/v1': { target: userApiUrl, changeOrigin: true },
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Loopback only by default: the proxies attach admin bearer tokens, so
  // a LAN-exposed dev/preview server would hand them to the network.
  // Docker overrides with an explicit --host 0.0.0.0 inside the container,
  // where compose publishes the port on 127.0.0.1 only.
  server: { proxy, host: '127.0.0.1' },
  preview: { proxy, host: '127.0.0.1' },
})
