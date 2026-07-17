import assert from 'node:assert/strict'

import {
  resolvePandaWorkerEndpoint,
  resolvePandaWorkerOrigin,
} from '../src/services/ai/hanyu-panda/panda-worker-endpoint.js'

const ORIGIN = 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev'

assert.deepEqual(
  resolvePandaWorkerEndpoint('health', ORIGIN),
  { ok: true, url: `${ORIGIN}/health`, origin: ORIGIN },
  'health must resolve from a base origin',
)
assert.deepEqual(
  resolvePandaWorkerEndpoint('vocabulary', ORIGIN),
  { ok: true, url: `${ORIGIN}/vocabulary`, origin: ORIGIN },
  'vocabulary must resolve from a base origin',
)

for (const path of ['/vocabulary', '/health', '/translate']) {
  const result = resolvePandaWorkerOrigin(`${ORIGIN}${path}`)
  assert.equal(result.ok, false, `${path} must be rejected as an endpoint instead of an origin`)
  assert.equal(result.error, 'ai_proxy_url_must_be_origin')
}

assert.deepEqual(
  resolvePandaWorkerOrigin('http://localhost:8787', { isProduction: false }),
  { ok: true, origin: 'http://localhost:8787' },
  'HTTP is allowed for localhost in development',
)
assert.deepEqual(
  resolvePandaWorkerOrigin('http://127.0.0.1:8787', { isProduction: false }),
  { ok: true, origin: 'http://127.0.0.1:8787' },
  'HTTP is allowed for the IPv4 loopback address in development',
)
assert.equal(
  resolvePandaWorkerOrigin('http://192.168.1.10:8787', { isProduction: false }).error,
  'ai_proxy_url_requires_https',
  'HTTP is rejected for non-loopback hosts in development',
)
assert.equal(
  resolvePandaWorkerOrigin('http://hanyu-panda-ai-proxy.hanyustart.workers.dev', {
    isProduction: true,
  }).error,
  'ai_proxy_url_requires_https',
  'HTTP is rejected for remote production hosts',
)
assert.equal(
  resolvePandaWorkerOrigin('http://127.0.0.1:8787', { isProduction: true }).error,
  'ai_proxy_url_localhost_in_production',
  'loopback HTTP is rejected in production',
)
assert.equal(
  resolvePandaWorkerOrigin('https://localhost:5173', { isProduction: true }).error,
  'ai_proxy_url_localhost_in_production',
  'localhost is rejected in production',
)
assert.equal(
  resolvePandaWorkerOrigin('', { isProduction: true }).error,
  'missing_ai_proxy_url',
  'an empty production URL is rejected',
)
assert.equal(
  resolvePandaWorkerOrigin(`${ORIGIN}?unexpected=true`).error,
  'ai_proxy_url_must_not_include_query_or_hash',
  'query parameters are not valid Worker origins',
)
assert.equal(
  resolvePandaWorkerEndpoint('translate', ORIGIN).error,
  'unsupported_ai_proxy_endpoint',
  'only deployed Worker endpoints may be resolved',
)

console.log('PASS test:ai-endpoint-resolution')
