import assert from 'node:assert/strict'

import { createPandaCanonicalQueryHash } from '../shared/hanyu-panda/canonical-query-core.js'
import { createWorker } from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  TEST_ORIGIN,
  TEST_TOKEN,
  buildCanonical,
  createWorkerEnv,
  quietDependencies,
  readJson,
  vocabularyBody,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

let aiCalls = 0
const env = createWorkerEnv({ aiCalls: [] })
env.AI.run = async (...args) => {
  aiCalls += 1
  return createWorkerEnv().AI.run(...args)
}
const worker = createWorker(quietDependencies())

const wrongMethod = await worker.fetch(vocabularyRequest({ method: 'GET' }), env)
assert.equal(wrongMethod.status, 405)
assert.equal(wrongMethod.headers.get('allow'), 'POST, OPTIONS')

const missingToken = await worker.fetch(vocabularyRequest({ token: null }), env)
assert.equal(missingToken.status, 401)
assert.equal(missingToken.headers.get('www-authenticate'), 'Bearer')
assert.deepEqual(
  (({ ok, status, error }) => ({ ok, status, error }))(await readJson(missingToken)),
  { ok: false, status: 'unauthorized', error: 'unauthorized' },
)

const emptyTokenRequest = vocabularyRequest()
emptyTokenRequest.headers.set('Authorization', 'Bearer ')
assert.equal((await worker.fetch(emptyTokenRequest, env)).status, 401)

const invalidTokenWorker = createWorker(quietDependencies({
  tokenVerifier: {
    async verify() {
      return { ok: false, internalCode: 'auth_invalid_signature' }
    },
  },
}))
const invalidToken = await invalidTokenWorker.fetch(vocabularyRequest(), env)
assert.equal(invalidToken.status, 401)
assert.equal((await readJson(invalidToken)).error, 'unauthorized')

const unverifiedWorker = createWorker(quietDependencies({
  tokenVerifier: {
    async verify() {
      return { ok: false, forbidden: true, internalCode: 'email_not_verified' }
    },
  },
}))
const unverified = await unverifiedWorker.fetch(
  vocabularyRequest(),
  createWorkerEnv({ requireEmailVerified: true }),
)
assert.equal(unverified.status, 403)
assert.equal((await readJson(unverified)).error, 'email_not_verified')

const wrongContentType = await worker.fetch(vocabularyRequest({
  contentType: 'text/plain',
}), env)
assert.equal(wrongContentType.status, 415)

const oversizedByHeader = vocabularyRequest({
  headers: { 'Content-Length': '5000' },
})
const oversizedHeaderResponse = await worker.fetch(oversizedByHeader, env)
assert.equal(oversizedHeaderResponse.status, 413)

const oversizedBody = JSON.stringify({
  ...vocabularyBody(),
  padding: 'x'.repeat(5_000),
})
const oversizedStreamRequest = new Request('https://worker.test/vocabulary', {
  method: 'POST',
  headers: {
    Origin: TEST_ORIGIN,
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
    'X-Request-ID': 'oversized-stream',
  },
  body: new ReadableStream({
    start(controller) {
      const encoded = new TextEncoder().encode(oversizedBody)
      controller.enqueue(encoded.slice(0, 2_000))
      controller.enqueue(encoded.slice(2_000))
      controller.close()
    },
  }),
  duplex: 'half',
})
assert.equal(oversizedStreamRequest.headers.get('content-length'), null)
assert.equal((await worker.fetch(oversizedStreamRequest, env)).status, 413)

const malformed = new Request('https://worker.test/vocabulary', {
  method: 'POST',
  headers: {
    Origin: TEST_ORIGIN,
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
    'X-Request-ID': 'malformed-json',
  },
  body: '{not-json',
})
assert.equal((await worker.fetch(malformed, env)).status, 400)

const extraField = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ userId: 'attacker' }),
}), env)
assert.equal(extraField.status, 400)
assert.equal((await readJson(extraField)).error, 'invalid_request_schema')

const overlongCanonical = buildCanonical('a'.repeat(121))
const overlong = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ query: overlongCanonical }),
}), env)
assert.equal(overlong.status, 400)
assert.equal((await readJson(overlong)).error, 'canonical_contract_mismatch')

const overlongRawCanonical = buildCanonical('a'.repeat(121))
overlongRawCanonical.phraseCandidate = 'a'
overlongRawCanonical.phraseCandidateNoTone = 'a'
overlongRawCanonical.tokens = ['a']
overlongRawCanonical.tokensNoTone = ['a']
overlongRawCanonical.queryHash = createPandaCanonicalQueryHash(overlongRawCanonical)
const overlongRaw = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ query: overlongRawCanonical }),
}), env)
assert.equal(overlongRaw.status, 400)
assert.equal((await readJson(overlongRaw)).error, 'canonical_contract_mismatch')

const controlCharacterCanonical = buildCanonical('dâu\ntây')
const controlCharacter = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ query: controlCharacterCanonical }),
}), env)
assert.equal(controlCharacter.status, 400)
assert.equal((await readJson(controlCharacter)).error, 'canonical_contract_mismatch')

const forgedDirection = buildCanonical('dâu tây')
forgedDirection.direction = 'zh_to_vi'
const directionMismatch = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ query: forgedDirection }),
}), env)
assert.equal(directionMismatch.status, 400)
assert.equal((await readJson(directionMismatch)).error, 'canonical_contract_mismatch')

const forgedHash = buildCanonical('dâu tây')
forgedHash.queryHash = 'q2_forged'
const hashMismatch = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ query: forgedHash }),
}), env)
assert.equal(hashMismatch.status, 400)

const healthWithBody = {
  url: 'https://worker.test/health',
  method: 'GET',
  headers: new Headers(),
  body: new ReadableStream(),
}
assert.equal((await worker.fetch(healthWithBody, env)).status, 400)

const charsetJson = await worker.fetch(vocabularyRequest({
  contentType: 'application/json; charset=utf-8',
}), env)
assert.equal(charsetJson.status, 200)
assert.equal(aiCalls, 1, 'only the final valid request may call AI')

console.log('PASS test-worker-request-security')
