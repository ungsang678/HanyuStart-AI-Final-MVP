import assert from 'node:assert/strict'

import {
  __test__,
  getPandaAiOperationalState,
  recordPandaAiInferenceOutcome,
  refreshPandaAiOperationalState,
  subscribePandaAiOperationalState,
} from '../src/services/ai/hanyu-panda/panda-health-service.js'

const healthyResponse = {
  ok: true,
  json: async () => ({
    ok: true,
    status: 'healthy',
    service: 'hanyu-panda-ai-proxy',
    bindingConfigured: true,
  }),
}

__test__.resetPandaAiOperationalState()
const seenStates = []
const unsubscribe = subscribePandaAiOperationalState((snapshot) => seenStates.push(snapshot.state))

const ready = await refreshPandaAiOperationalState({
  force: true,
  fetchImpl: async () => healthyResponse,
})
assert.equal(ready.state, 'ready', 'health success without inference is ready')
assert.notEqual(ready.state, 'operational', 'health alone never proves inference operational')

const operational = recordPandaAiInferenceOutcome({
  requestAttempted: true,
  ok: true,
  validation: { status: 'valid' },
})
assert.equal(operational.state, 'operational', 'validated inference marks the session operational')
assert.equal(getPandaAiOperationalState().state, 'operational')

const degradedTimeout = recordPandaAiInferenceOutcome({
  requestAttempted: true,
  ok: false,
  errorCode: 'timeout',
})
assert.equal(degradedTimeout.state, 'degraded', 'timeout degrades operational status')

const degradedRateLimit = recordPandaAiInferenceOutcome({
  requestAttempted: true,
  ok: false,
  errorCode: 'rate_limited',
})
assert.equal(degradedRateLimit.state, 'degraded', 'rate limiting degrades operational status')

const degradedRejected = recordPandaAiInferenceOutcome({
  requestAttempted: true,
  ok: false,
  errorCode: 'invalid_response',
  validation: { status: 'invalid_schema' },
})
assert.equal(degradedRejected.state, 'degraded', 'rejected model output degrades operational status')

const offline = recordPandaAiInferenceOutcome({
  requestAttempted: true,
  ok: false,
  errorCode: 'cors_origin_not_allowed',
})
assert.equal(offline.state, 'offline', 'CORS failures mark AI unavailable')

const retry = await refreshPandaAiOperationalState({
  force: true,
  fetchImpl: async () => healthyResponse,
})
assert.equal(retry.state, 'ready', 'a successful explicit health retry returns to ready')
assert.ok(seenStates.includes('ready') && seenStates.includes('operational') && seenStates.includes('degraded') && seenStates.includes('offline'))
unsubscribe()

__test__.resetPandaAiOperationalState()
const failedHealth = await refreshPandaAiOperationalState({
  force: true,
  fetchImpl: async () => { throw new TypeError('network down') },
})
assert.equal(failedHealth.state, 'offline', 'health transport failure is offline')

console.log('PASS test:ai-operational-status')
