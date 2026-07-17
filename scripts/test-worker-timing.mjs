import assert from 'node:assert/strict'

import {
  FIXED_AI_MODEL,
  VOCABULARY_PROMPT_VERSION,
  createWorker,
} from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  TEST_TOKEN,
  createWorkerEnv,
  quietDependencies,
  readJson,
  vocabularyBody,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

const logs = []
const worker = createWorker(quietDependencies({
  logger: (record) => logs.push(record),
  hashUid: async () => 'hashed-uid-only',
}))
const response = await worker.fetch(vocabularyRequest(), createWorkerEnv())
assert.equal(response.status, 200)
const body = await readJson(response)

for (const field of [
  'totalMs',
  'authMs',
  'rateLimitMs',
  'parseMs',
  'cacheMs',
  'modelMs',
  'validationMs',
]) {
  assert.equal(Number.isFinite(body.timing[field]), true, `${field} must be numeric`)
  assert.ok(body.timing[field] >= 0, `${field} must be non-negative`)
}

const serverTiming = response.headers.get('server-timing') || ''
for (const metric of ['auth', 'rate', 'parse', 'cache', 'model', 'validation', 'total']) {
  assert.match(serverTiming, new RegExp(`(?:^|, )${metric};dur=\\d+`))
}
assert.equal(response.headers.get('x-request-id'), 'worker-test-request')
assert.equal(body.requestId, 'worker-test-request')
assert.equal(body.model.name, FIXED_AI_MODEL)
assert.equal(body.model.promptVersion, VOCABULARY_PROMPT_VERSION)
assert.deepEqual(body.model.usage, {
  promptTokens: 20,
  completionTokens: 30,
  totalTokens: 50,
})
assert.deepEqual(body.cache, { hit: false, layer: 'none' })

assert.equal(logs.length, 1)
assert.equal(logs[0].event, 'panda_worker_request')
assert.equal(logs[0].uidHash, 'hashed-uid-only')
assert.equal(logs[0].route, '/vocabulary')
assert.equal(logs[0].httpStatus, 200)
assert.equal(logs[0].queryHash, vocabularyBody().query.queryHash)
const serializedLog = JSON.stringify(logs[0])
assert.doesNotMatch(serializedLog, new RegExp(TEST_TOKEN.replaceAll('.', '\\.')))
assert.doesNotMatch(serializedLog, /learner-1|dâu tây|system prompt|我喜欢吃草莓/u)

const mismatchLogs = []
const mismatchWorker = createWorker(quietDependencies({
  logger: (record) => mismatchLogs.push(record),
}))
const mismatch = await mismatchWorker.fetch(vocabularyRequest({
  body: vocabularyBody({ requestId: 'body-request-id' }),
  requestId: 'header-request-id',
}), createWorkerEnv())
assert.equal(mismatch.status, 400)
assert.equal(mismatch.headers.get('x-request-id'), 'header-request-id')
assert.equal(mismatchLogs[0].errorCode, 'request_id_mismatch')

const authLogs = []
const authWorker = createWorker(quietDependencies({
  tokenVerifier: {
    async verify() {
      return { ok: false, internalCode: 'auth_invalid_signature' }
    },
  },
  logger: (record) => authLogs.push(record),
}))
const unauthorized = await authWorker.fetch(vocabularyRequest(), createWorkerEnv())
assert.equal(unauthorized.status, 401)
assert.equal((await readJson(unauthorized)).error, 'unauthorized')
assert.equal(authLogs[0].errorCode, 'auth_invalid_signature')
assert.doesNotMatch(JSON.stringify(await readJson(
  await authWorker.fetch(vocabularyRequest(), createWorkerEnv()),
)), /auth_invalid_signature/)

console.log('PASS test-worker-timing')
