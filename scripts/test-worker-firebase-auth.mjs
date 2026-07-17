import assert from 'node:assert/strict'

import {
  createFirebaseTokenVerifier,
  parseBearerToken,
} from '../workers/hanyu-panda-ai-proxy/src/firebase-auth.js'
import {
  TEST_PROJECT_ID,
  loadWorkerJose,
} from './test-worker-helpers.mjs'

const {
  SignJWT,
  exportJWK,
  generateKeyPair,
} = await loadWorkerJose()

let nowMs = 2_000_000_000_000
const nowSeconds = () => Math.floor(nowMs / 1_000)
const keyId = 'firebase-test-key'
const { privateKey, publicKey } = await generateKeyPair('RS256')
const publicJwk = {
  ...await exportJWK(publicKey),
  kid: keyId,
  alg: 'RS256',
  use: 'sig',
}
let jwksFetches = 0

const fetchImpl = async () => {
  jwksFetches += 1
  return new Response(JSON.stringify({ keys: [publicJwk] }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=60',
    },
  })
}

async function tokenFor(overrides = {}, signingKey = privateKey) {
  const issuedAt = overrides.iat ?? nowSeconds()
  const authTime = overrides.auth_time ?? issuedAt
  const expiresAt = overrides.exp ?? issuedAt + 3_600
  const payload = {
    auth_time: authTime,
    email_verified: overrides.email_verified ?? true,
  }
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'RS256', kid: overrides.kid ?? keyId })
    .setSubject(overrides.sub ?? 'learner-1')
    .setAudience(overrides.aud ?? TEST_PROJECT_ID)
    .setIssuer(overrides.iss ?? `https://securetoken.google.com/${TEST_PROJECT_ID}`)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(signingKey)
}

const verifier = createFirebaseTokenVerifier({ fetchImpl, now: () => nowMs })
const validToken = await tokenFor()
const valid = await verifier.verify(validToken, { projectId: TEST_PROJECT_ID })
assert.equal(valid.ok, true)
assert.equal(valid.uid, 'learner-1')
assert.equal(jwksFetches, 1)

assert.equal((await verifier.verify(validToken, { projectId: TEST_PROJECT_ID })).ok, true)
assert.equal(jwksFetches, 1, 'JWKS must be reused within Cache-Control max-age')

nowMs += 61_000
assert.equal((await verifier.verify(validToken, { projectId: TEST_PROJECT_ID })).ok, true)
assert.equal(jwksFetches, 2, 'JWKS must refresh after Cache-Control max-age')

const { privateKey: attackerKey } = await generateKeyPair('RS256')
const invalidSignature = await verifier.verify(
  await tokenFor({}, attackerKey),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(invalidSignature.ok, false)
assert.equal(invalidSignature.internalCode, 'auth_invalid_signature')

const expired = await verifier.verify(
  await tokenFor({ iat: nowSeconds() - 100, exp: nowSeconds() - 20 }),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(expired.ok, false)
assert.equal(expired.internalCode, 'auth_expired')

const wrongAudience = await verifier.verify(
  await tokenFor({ aud: 'other-project' }),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(wrongAudience.ok, false)
assert.equal(wrongAudience.internalCode, 'auth_wrong_audience')

const wrongIssuer = await verifier.verify(
  await tokenFor({ iss: 'https://securetoken.google.com/other-project' }),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(wrongIssuer.ok, false)
assert.equal(wrongIssuer.internalCode, 'auth_wrong_issuer')

const invalidSubject = await verifier.verify(
  await tokenFor({ sub: 'x'.repeat(129) }),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(invalidSubject.ok, false)
assert.equal(invalidSubject.internalCode, 'auth_invalid_subject')

const futureIssuedAt = await verifier.verify(
  await tokenFor({ iat: nowSeconds() + 120, auth_time: nowSeconds() }),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(futureIssuedAt.ok, false)
assert.equal(futureIssuedAt.internalCode, 'auth_invalid_iat')

const invalidAuthTime = await verifier.verify(
  await tokenFor({ auth_time: nowSeconds() + 120 }),
  { projectId: TEST_PROJECT_ID },
)
assert.equal(invalidAuthTime.ok, false)
assert.equal(invalidAuthTime.internalCode, 'auth_invalid_auth_time')

const unverified = await verifier.verify(
  await tokenFor({ email_verified: false }),
  { projectId: TEST_PROJECT_ID, requireEmailVerified: true },
)
assert.equal(unverified.ok, false)
assert.equal(unverified.forbidden, true)
assert.equal(unverified.internalCode, 'email_not_verified')

assert.deepEqual(parseBearerToken(null), { ok: false, internalCode: 'auth_missing' })
assert.equal(parseBearerToken('Bearer ').internalCode, 'auth_malformed')
assert.equal(parseBearerToken(`Basic ${validToken}`).internalCode, 'auth_malformed')
assert.equal(parseBearerToken(`Bearer ${validToken}`).ok, true)

console.log('PASS test-worker-firebase-auth')
