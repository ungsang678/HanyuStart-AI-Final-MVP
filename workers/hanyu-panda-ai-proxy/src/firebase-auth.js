import {
  decodeProtectedHeader,
  importJWK,
  jwtVerify,
} from 'jose'

export const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'

const CLOCK_TOLERANCE_SECONDS = 5
const DEFAULT_JWKS_TTL_SECONDS = 300
const MAX_TOKEN_LENGTH = 8_192

function parseCacheMaxAge(value = '') {
  const match = String(value).match(/(?:^|,)\s*max-age=(\d+)\s*(?:,|$)/i)
  const seconds = Number(match?.[1])
  return Number.isFinite(seconds) && seconds >= 0
    ? seconds
    : DEFAULT_JWKS_TTL_SECONDS
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeProjectId(value = '') {
  const projectId = String(value || '').trim()
  return /^[a-z0-9][a-z0-9-]{2,62}$/i.test(projectId) ? projectId : ''
}

function classifyJoseError(error) {
  switch (error?.code) {
    case 'ERR_JWT_EXPIRED':
      return 'auth_expired'
    case 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED':
      return 'auth_invalid_signature'
    case 'ERR_JWT_CLAIM_VALIDATION_FAILED':
      if (error?.claim === 'aud') return 'auth_wrong_audience'
      if (error?.claim === 'iss') return 'auth_wrong_issuer'
      return 'auth_invalid_claims'
    default:
      return 'auth_invalid_token'
  }
}

export function parseBearerToken(headerValue) {
  if (typeof headerValue !== 'string') {
    return { ok: false, internalCode: 'auth_missing' }
  }

  const match = headerValue.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)
  if (!match || match[1].length > MAX_TOKEN_LENGTH) {
    return { ok: false, internalCode: 'auth_malformed' }
  }

  return { ok: true, token: match[1] }
}

export function createFirebaseTokenVerifier({
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  importKey = importJWK,
  verifyJwt = jwtVerify,
  jwksUrl = FIREBASE_JWKS_URL,
} = {}) {
  let cachedJwks = null
  let jwksExpiresAt = 0
  const importedKeys = new Map()

  async function loadJwks() {
    const nowMs = now()
    if (cachedJwks && nowMs < jwksExpiresAt) return cachedJwks
    if (typeof fetchImpl !== 'function') throw new Error('auth_key_fetch_unavailable')

    const response = await fetchImpl(jwksUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    if (!response?.ok) throw new Error('auth_key_fetch_failed')

    const payload = await response.json()
    if (!isPlainObject(payload) || !Array.isArray(payload.keys)) {
      throw new Error('auth_key_response_invalid')
    }

    const keys = new Map()
    for (const jwk of payload.keys) {
      if (!isPlainObject(jwk) || typeof jwk.kid !== 'string' || !jwk.kid) continue
      if (jwk.kty !== 'RSA' || (jwk.alg && jwk.alg !== 'RS256')) continue
      keys.set(jwk.kid, jwk)
    }
    if (!keys.size) throw new Error('auth_key_response_empty')

    const maxAgeSeconds = parseCacheMaxAge(response.headers?.get?.('Cache-Control'))
    cachedJwks = keys
    jwksExpiresAt = nowMs + (maxAgeSeconds * 1_000)
    importedKeys.clear()
    return cachedJwks
  }

  async function getVerificationKey(kid) {
    if (importedKeys.has(kid) && now() < jwksExpiresAt) return importedKeys.get(kid)
    const keys = await loadJwks()
    const jwk = keys.get(kid)
    if (!jwk) return null
    const key = await importKey(jwk, 'RS256')
    importedKeys.set(kid, key)
    return key
  }

  return Object.freeze({
    async verify(token, {
      projectId: suppliedProjectId,
      requireEmailVerified = false,
    } = {}) {
      const projectId = normalizeProjectId(suppliedProjectId)
      if (!projectId) {
        return { ok: false, unavailable: true, internalCode: 'auth_configuration_error' }
      }

      let header
      try {
        header = decodeProtectedHeader(token)
      } catch {
        return { ok: false, internalCode: 'auth_malformed' }
      }

      if (header.alg !== 'RS256') {
        return { ok: false, internalCode: 'auth_invalid_algorithm' }
      }
      if (typeof header.kid !== 'string' || !header.kid || header.kid.length > 256) {
        return { ok: false, internalCode: 'auth_missing_kid' }
      }

      let key
      try {
        key = await getVerificationKey(header.kid)
      } catch {
        return { ok: false, unavailable: true, internalCode: 'auth_key_unavailable' }
      }
      if (!key) return { ok: false, internalCode: 'auth_unknown_kid' }

      let payload
      try {
        const verified = await verifyJwt(token, key, {
          algorithms: ['RS256'],
          audience: projectId,
          issuer: `https://securetoken.google.com/${projectId}`,
          clockTolerance: CLOCK_TOLERANCE_SECONDS,
          currentDate: new Date(now()),
        })
        payload = verified.payload
      } catch (error) {
        return { ok: false, internalCode: classifyJoseError(error) }
      }

      const nowSeconds = Math.floor(now() / 1_000)
      const subject = typeof payload.sub === 'string' ? payload.sub.trim() : ''
      const issuedAt = Number(payload.iat)
      const expiresAt = Number(payload.exp)
      const authTime = Number(payload.auth_time)

      if (!subject || subject.length > 128) {
        return { ok: false, internalCode: 'auth_invalid_subject' }
      }
      if (!Number.isInteger(issuedAt) || issuedAt > nowSeconds + CLOCK_TOLERANCE_SECONDS) {
        return { ok: false, internalCode: 'auth_invalid_iat' }
      }
      if (!Number.isInteger(expiresAt) || expiresAt <= nowSeconds - CLOCK_TOLERANCE_SECONDS) {
        return { ok: false, internalCode: 'auth_expired' }
      }
      if (!Number.isInteger(authTime) || authTime <= 0
        || authTime > issuedAt + CLOCK_TOLERANCE_SECONDS
        || authTime > nowSeconds + CLOCK_TOLERANCE_SECONDS) {
        return { ok: false, internalCode: 'auth_invalid_auth_time' }
      }
      if (requireEmailVerified && payload.email_verified !== true) {
        return { ok: false, forbidden: true, internalCode: 'email_not_verified' }
      }

      return {
        ok: true,
        uid: subject,
        emailVerified: payload.email_verified === true,
      }
    },
  })
}

export const __test__ = Object.freeze({
  parseCacheMaxAge,
})
