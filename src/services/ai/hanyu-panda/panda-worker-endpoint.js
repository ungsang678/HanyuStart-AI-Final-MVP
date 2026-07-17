const DEFAULT_PANDA_WORKER_ORIGIN =
  'https://hanyu-panda-ai-proxy.hanyustart.workers.dev'

const ALLOWED_ENDPOINTS = new Set([
  'health',
  'vocabulary',
  'study-tip',
])

function readConfiguredWorkerUrl() {
  const value =
    import.meta.env?.VITE_HANYU_PANDA_AI_PROXY_URL

  return typeof value === 'string'
    ? value.trim()
    : ''
}

function isLocalHostname(hostname = '') {
  return (
    hostname === 'localhost'
    || hostname === '127.0.0.1'
    || hostname === '::1'
  )
}

function isAllowedProtocol(url, isProduction) {
  if (url.protocol === 'https:') {
    return true
  }

  return Boolean(
    !isProduction
    && url.protocol === 'http:'
    && isLocalHostname(url.hostname),
  )
}

export function resolvePandaWorkerOrigin(
  configuredUrl = readConfiguredWorkerUrl(),
  {
    isProduction = Boolean(import.meta.env?.PROD),
  } = {},
) {
  const configured =
    typeof configuredUrl === 'string'
      ? configuredUrl.trim()
      : ''

  if (!configured && isProduction) {
    return {
      ok: false,
      error: 'missing_ai_proxy_url',
    }
  }

  const value =
    configured || DEFAULT_PANDA_WORKER_ORIGIN

  try {
    const url = new URL(value)
    const pathname =
      url.pathname.replace(/\/+$/, '')

    if (
      isProduction
      && isLocalHostname(url.hostname)
    ) {
      return {
        ok: false,
        error:
          'ai_proxy_url_localhost_in_production',
      }
    }

    if (!isAllowedProtocol(url, isProduction)) {
      return {
        ok: false,
        error: 'ai_proxy_url_requires_https',
      }
    }

    if (pathname) {
      return {
        ok: false,
        error: 'ai_proxy_url_must_be_origin',
      }
    }

    if (url.search || url.hash) {
      return {
        ok: false,
        error:
          'ai_proxy_url_must_not_include_query_or_hash',
      }
    }

    return {
      ok: true,
      origin: url.origin,
    }
  } catch {
    return {
      ok: false,
      error: 'invalid_ai_proxy_url',
    }
  }
}

export function resolvePandaWorkerEndpoint(
  endpoint,
  configuredUrl,
  options,
) {
  if (!ALLOWED_ENDPOINTS.has(endpoint)) {
    return {
      ok: false,
      error:
        'unsupported_ai_proxy_endpoint',
    }
  }

  const origin = resolvePandaWorkerOrigin(
    configuredUrl,
    options,
  )

  if (!origin.ok) {
    return origin
  }

  return {
    ok: true,
    url: `${origin.origin}/${endpoint}`,
    origin: origin.origin,
  }
}

export const __test__ = {
  DEFAULT_PANDA_WORKER_ORIGIN,
  resolvePandaWorkerOrigin,
  resolvePandaWorkerEndpoint,
}