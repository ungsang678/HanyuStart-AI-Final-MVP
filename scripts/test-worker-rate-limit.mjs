import assert from 'node:assert/strict'

import { createWorker } from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  TEST_ORIGIN,
  TEST_TOKEN,
  createMemoryCache,
  createRateBindings,
  createWorkerEnv,
  quietDependencies,
  readJson,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

const requestRateCalls = []
let aiCalls = 0
const blockedRequestEnv = createWorkerEnv({
  aiCalls: [],
  rateBindings: createRateBindings({ calls: requestRateCalls }),
})
blockedRequestEnv.VOCAB_REQUEST_10S = {
  async limit({ key }) {
    requestRateCalls.push({ name: 'VOCAB_REQUEST_10S', key })
    return { success: false }
  },
}
blockedRequestEnv.AI.run = async () => {
  aiCalls += 1
  throw new Error('request rate rejection must stop before AI')
}
const worker = createWorker(quietDependencies({
  tokenVerifier: {
    async verify() {
      return { ok: true, uid: 'verified-uid' }
    },
  },
}))
const requestLimited = await worker.fetch(vocabularyRequest(), blockedRequestEnv)
assert.equal(requestLimited.status, 429)
assert.equal(requestLimited.headers.get('retry-after'), '10')
assert.equal((await readJson(requestLimited)).retryAfterSeconds, 10)
assert.ok(requestRateCalls.every((call) => call.key === 'verified-uid:/vocabulary'))
assert.equal(aiCalls, 0)

const modelRateCalls = []
const blockedModelEnv = createWorkerEnv({
  rateBindings: createRateBindings({ calls: modelRateCalls }),
})
blockedModelEnv.VOCAB_MODEL_60S = {
  async limit({ key }) {
    modelRateCalls.push({ name: 'VOCAB_MODEL_60S', key })
    return { success: false }
  },
}
blockedModelEnv.AI.run = async () => {
  aiCalls += 1
  throw new Error('model rate rejection must stop before AI')
}
const modelLimited = await worker.fetch(vocabularyRequest(), blockedModelEnv)
assert.equal(modelLimited.status, 429)
assert.equal(modelLimited.headers.get('retry-after'), '60')
assert.equal(aiCalls, 0)

const missingBindingEnv = createWorkerEnv()
delete missingBindingEnv.VOCAB_REQUEST_60S
const missingBinding = await worker.fetch(vocabularyRequest(), missingBindingEnv)
assert.equal(missingBinding.status, 503)
assert.equal((await readJson(missingBinding)).error, 'service_unavailable')

const cache = createMemoryCache()
const cacheRateCalls = []
const cacheAiCalls = []
const cacheEnv = createWorkerEnv({
  aiCalls: cacheAiCalls,
  rateBindings: createRateBindings({ calls: cacheRateCalls }),
})
const cachedWorker = createWorker(quietDependencies({ cache }))
const first = await cachedWorker.fetch(vocabularyRequest({
  body: undefined,
}), cacheEnv)
assert.equal(first.status, 200)
const second = await cachedWorker.fetch(vocabularyRequest(), cacheEnv)
assert.equal(second.status, 200)
assert.equal((await readJson(second)).cache.hit, true)
assert.equal(cacheAiCalls.length, 1)
assert.equal(
  cacheRateCalls.filter((call) => call.name === 'VOCAB_MODEL_60S').length,
  1,
  'cache hit must not consume model-call quota',
)
assert.equal(
  cacheRateCalls.filter((call) => call.name.startsWith('VOCAB_REQUEST_')).length,
  4,
  'each logical request still consumes request quota',
)

const studyRateCalls = []
const studyEnv = createWorkerEnv({
  rateBindings: createRateBindings({ calls: studyRateCalls }),
  aiResult: {
    response: {
      tipVi: 'Bạn có 3 câu cần củng cố hôm nay.',
      reasonVi: 'Hãy luyện lại bài học.',
    },
  },
})
const studyBody = {
  action: 'generate_daily_study_tip',
  locale: 'vi',
  facts: {
    targetLessonId: 'lesson-1',
    targetLessonTitle: 'Gia đình',
    reasonCode: 'weak_questions',
    weakQuestionCount: 2,
    reviewDueCount: 1,
    recentIncorrectCount: 1,
    recentQuizScore: 50,
    bestScore: 75,
  },
  allowedAction: { type: 'open_practice', targetId: 'lesson-1' },
  requestId: 'study-rate-test',
}
const studyResponse = await cachedWorker.fetch(new Request('https://worker.test/study-tip', {
  method: 'POST',
  headers: {
    Origin: TEST_ORIGIN,
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
    'X-Request-ID': studyBody.requestId,
  },
  body: JSON.stringify(studyBody),
}), studyEnv)
assert.equal(studyResponse.status, 200)
assert.deepEqual(
  studyRateCalls.map((call) => call.name),
  ['STUDY_REQUEST_10S', 'STUDY_REQUEST_60S', 'STUDY_MODEL_60S'],
)
assert.ok(studyRateCalls.every((call) => call.key === 'learner-1:/study-tip'))

console.log('PASS test-worker-rate-limit')
