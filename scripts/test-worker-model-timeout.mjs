import assert from 'node:assert/strict'

import {
  MODEL_TIMEOUT_MS,
  __test__,
  createWorker,
} from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  createMemoryCache,
  createWorkerEnv,
  quietDependencies,
  readJson,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

const cache = createMemoryCache()
let aiCalls = 0
let observedTimeout = null
const worker = createWorker(quietDependencies({
  cache,
  async runModelWithTimeout(run, timeoutMs) {
    observedTimeout = timeoutMs
    await run()
    throw new __test__.ModelTimeoutError()
  },
}))
const env = createWorkerEnv({
  aiRun: async () => {
    aiCalls += 1
    return new Promise(() => {})
  },
})

// The injected timeout driver invokes the binding once and then deterministically
// models the configured model deadline without making the test sleep.
env.AI.run = async () => {
  aiCalls += 1
  return { response: {} }
}

const response = await worker.fetch(vocabularyRequest(), env)
assert.equal(response.status, 504)
assert.equal(response.headers.get('x-request-id'), 'worker-test-request')
const body = await readJson(response)
assert.equal(body.ok, false)
assert.equal(body.status, 'timeout')
assert.equal(body.error, 'model_timeout')
assert.equal(body.fallbackUsed, true)
assert.equal(body.data, null)
assert.equal(body.externalAiUsed, true)
assert.equal(body.cache.hit, false)
assert.equal(observedTimeout, MODEL_TIMEOUT_MS)
assert.equal(aiCalls, 1)
assert.equal(cache.calls.put.length, 0, 'timeout must never enter success cache')

console.log('PASS test-worker-model-timeout')
