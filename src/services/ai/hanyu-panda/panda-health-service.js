import { resolvePandaWorkerEndpoint } from './panda-worker-endpoint.js'

const HEALTH_CACHE_MS = 5 * 60_000
const HEALTH_TIMEOUT_MS = 4_000
const OPERATIONAL_CACHE_MS = 10 * 60_000

let cachedHealth = null
let operationalSnapshot = {
  state: 'checking',
  updatedAt: Date.now(),
  checkedAt: null,
  errorCode: null,
}
const operationalListeners = new Set()

function getHealthUrl() {
  return resolvePandaWorkerEndpoint('health')
}

function toHealthState(payload) {
  if (payload?.ok && payload?.status === 'healthy' && payload?.bindingConfigured) {
    return { state: 'ready', checkedAt: Date.now(), errorCode: null }
  }

  return {
    state: payload?.ok ? 'degraded' : 'offline',
    checkedAt: Date.now(),
    errorCode: payload?.bindingConfigured === false ? 'workers_ai_binding_unavailable' : 'health_invalid_response',
  }
}

function emitOperationalSnapshot() {
  for (const listener of operationalListeners) {
    try {
      listener({ ...operationalSnapshot })
    } catch {
      // A stale UI subscriber must never break the runtime state update.
    }
  }
}

function setOperationalSnapshot(next = {}) {
  operationalSnapshot = {
    ...operationalSnapshot,
    ...next,
    updatedAt: Date.now(),
  }
  emitOperationalSnapshot()
  return { ...operationalSnapshot }
}

function isFreshOperationalInference() {
  return operationalSnapshot.state === 'operational'
    && Date.now() - operationalSnapshot.updatedAt < OPERATIONAL_CACHE_MS
}

function isOfflineInferenceError(errorCode = '') {
  return [
    'ai_proxy_url_requires_https',
    'ai_proxy_url_must_be_origin',
    'ai_proxy_url_must_not_include_query_or_hash',
    'ai_proxy_url_localhost_in_production',
    'missing_ai_proxy_url',
    'invalid_ai_proxy_url',
    'cors_origin_not_allowed',
    'network_error',
    'ai_proxy_error',
  ].includes(String(errorCode || ''))
}

export function getPandaAiOperationalState() {
  return { ...operationalSnapshot }
}

export function subscribePandaAiOperationalState(listener) {
  if (typeof listener !== 'function') return () => {}
  operationalListeners.add(listener)
  listener({ ...operationalSnapshot })
  return () => operationalListeners.delete(listener)
}

export function recordPandaAiInferenceOutcome({
  requestAttempted = false,
  ok = false,
  errorCode = null,
  validation = null,
} = {}) {
  if (!requestAttempted) return getPandaAiOperationalState()

  if (ok && (!validation || validation.status === 'valid' || validation.status === 'not_applicable')) {
    return setOperationalSnapshot({ state: 'operational', errorCode: null })
  }

  if (isOfflineInferenceError(errorCode)) {
    return setOperationalSnapshot({ state: 'offline', errorCode: errorCode || 'network_error' })
  }

  return setOperationalSnapshot({
    state: 'degraded',
    errorCode: errorCode || validation?.status || 'inference_quality_failed',
  })
}

export async function getPandaAiHealth({ force = false, fetchImpl = globalThis.fetch } = {}) {
  if (!force && cachedHealth && Date.now() - cachedHealth.checkedAt < HEALTH_CACHE_MS) return cachedHealth
  if (typeof fetchImpl !== 'function') {
    cachedHealth = { state: 'offline', checkedAt: Date.now(), errorCode: 'fetch_unavailable' }
    return cachedHealth
  }

  const healthEndpoint = getHealthUrl()
  if (!healthEndpoint.ok) {
    cachedHealth = { state: 'offline', checkedAt: Date.now(), errorCode: healthEndpoint.error }
    return cachedHealth
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS)

  try {
    const response = await fetchImpl(healthEndpoint.url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    cachedHealth = response.ok
      ? toHealthState(payload)
      : { state: 'offline', checkedAt: Date.now(), errorCode: `health_http_${response.status}` }
    return cachedHealth
  } catch (error) {
    cachedHealth = {
      state: 'offline',
      checkedAt: Date.now(),
      errorCode: error?.name === 'AbortError' ? 'health_timeout' : 'health_network_error',
    }
    return cachedHealth
  } finally {
    clearTimeout(timeoutId)
  }
}

export async function refreshPandaAiOperationalState(options = {}) {
  const health = await getPandaAiHealth(options)
  if (health.state === 'ready' && isFreshOperationalInference() && !options.force) {
    return getPandaAiOperationalState()
  }

  return setOperationalSnapshot({
    state: health.state,
    checkedAt: health.checkedAt,
    errorCode: health.errorCode || null,
  })
}

function resetPandaAiOperationalState() {
  cachedHealth = null
  operationalSnapshot = {
    state: 'checking',
    updatedAt: Date.now(),
    checkedAt: null,
    errorCode: null,
  }
  operationalListeners.clear()
}

export const __test__ = {
  getHealthUrl,
  toHealthState,
  resetPandaAiOperationalState,
}
