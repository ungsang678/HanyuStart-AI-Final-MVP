import assert from 'node:assert/strict'

import { createWorker } from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  TEST_ORIGIN,
  createWorkerEnv,
  quietDependencies,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

let aiCalls = 0
const worker = createWorker(quietDependencies())
const env = createWorkerEnv({
  origins: `${TEST_ORIGIN},https://hanyustart-ai.web.app`,
  aiRun: async () => {
    aiCalls += 1
    throw new Error('OPTIONS/CORS rejection must not call AI')
  },
})

const validOptions = await worker.fetch(new Request('https://worker.test/vocabulary', {
  method: 'OPTIONS',
  headers: {
    Origin: TEST_ORIGIN,
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'Authorization, Content-Type, X-Request-ID',
  },
}), env)
assert.equal(validOptions.status, 204)
assert.equal(validOptions.headers.get('access-control-allow-origin'), TEST_ORIGIN)
assert.equal(validOptions.headers.get('vary'), 'Origin')
assert.equal(
  validOptions.headers.get('access-control-allow-headers'),
  'Authorization, Content-Type, X-Request-ID',
)
assert.equal(
  validOptions.headers.get('access-control-expose-headers'),
  'Retry-After, Server-Timing, X-Request-ID',
)

const unlistedPreview = await worker.fetch(new Request('https://worker.test/vocabulary', {
  method: 'OPTIONS',
  headers: { Origin: 'https://hanyustart-ai--unlisted-preview.web.app' },
}), env)
assert.equal(unlistedPreview.status, 403)
assert.equal(unlistedPreview.headers.get('access-control-allow-origin'), null)

const missingOrigin = await worker.fetch(vocabularyRequest({ origin: null }), env)
assert.equal(missingOrigin.status, 403)

const wrongOrigin = await worker.fetch(vocabularyRequest({
  origin: 'https://example.com',
}), env)
assert.equal(wrongOrigin.status, 403)
assert.equal(wrongOrigin.headers.get('access-control-allow-origin'), null)

const productionEnv = createWorkerEnv({
  origins: 'https://hanyustart-ai.web.app,https://hanyustart-ai.firebaseapp.com',
})
const productionOptions = await worker.fetch(new Request('https://worker.test/study-tip', {
  method: 'OPTIONS',
  headers: { Origin: 'https://hanyustart-ai.web.app' },
}), productionEnv)
assert.equal(productionOptions.status, 204)

const localAgainstProduction = await worker.fetch(new Request('https://worker.test/study-tip', {
  method: 'OPTIONS',
  headers: { Origin: TEST_ORIGIN },
}), productionEnv)
assert.equal(localAgainstProduction.status, 403)

const publicHealth = await worker.fetch(new Request('https://worker.test/health'), env)
assert.equal(publicHealth.status, 200)
const invalidHealthOrigin = await worker.fetch(new Request('https://worker.test/health', {
  headers: { Origin: 'https://example.com' },
}), env)
assert.equal(invalidHealthOrigin.status, 403)
assert.equal(aiCalls, 0)

console.log('PASS test-worker-cors-contract')
