import assert from 'node:assert/strict'

import {
  FIXED_AI_MODEL,
  createWorker,
} from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  VOCABULARY_VALIDATOR_VERSION,
} from '../shared/hanyu-panda/vocabulary-validation-core.js'
import {
  TEST_ORIGIN,
  TEST_PROJECT_ID,
  TEST_TOKEN,
  buildCanonical,
  createMemoryCache,
  createWorkerEnv,
  quietDependencies,
  readJson,
  validStrawberryResult,
  vocabularyBody,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

const worker = createWorker(quietDependencies())

let inferenceCalls = 0
const health = await worker.fetch(
  new Request('https://worker.test/health', {
    headers: { Origin: TEST_ORIGIN },
  }),
  {
    AI: { run: async () => { inferenceCalls += 1 } },
    FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
    ALLOWED_ORIGINS: TEST_ORIGIN,
  },
)
assert.equal(health.status, 200)
assert.equal(inferenceCalls, 0)
const healthBody = await readJson(health)
assert.equal(healthBody.ok, true)
assert.equal(healthBody.validatorVersion, VOCABULARY_VALIDATOR_VERSION)
assert.equal(healthBody.model.name, FIXED_AI_MODEL)

const preflight = await worker.fetch(
  new Request('https://worker.test/vocabulary', {
    method: 'OPTIONS',
    headers: {
      Origin: TEST_ORIGIN,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type,x-request-id',
    },
  }),
  createWorkerEnv(),
)
assert.equal(preflight.status, 204)
assert.equal(preflight.headers.get('access-control-allow-origin'), TEST_ORIGIN)

const validCalls = []
const validResponse = await worker.fetch(
  vocabularyRequest(),
  createWorkerEnv({ aiCalls: validCalls }),
)
assert.equal(validResponse.status, 200)
assert.equal(validCalls.length, 1)
assert.equal(validCalls[0].model, FIXED_AI_MODEL)
const validBody = await readJson(validResponse)
assert.equal(validBody.ok, true)
assert.equal(validBody.data.hanzi, '草莓')
assert.equal(validBody.validation.status, 'valid')
assert.equal(validBody.validation.validatorVersion, VOCABULARY_VALIDATOR_VERSION)

const wrongHeadwordCalls = []
const wrongHeadword = await worker.fetch(
  vocabularyRequest(),
  createWorkerEnv({
    aiCalls: wrongHeadwordCalls,
    aiResult: {
      response: {
        hanzi: '手',
        pinyin: 'shǒu',
        meaningVi: 'dâu tây',
        wordType: 'noun',
        examples: [{
          zh: '这是我的手。',
          pinyin: 'Zhè shì wǒ de shǒu.',
          vi: 'Đây là dâu tây.',
        }],
        confidence: 'high',
      },
    },
  }),
)
assert.equal(wrongHeadword.status, 422)
assert.equal(wrongHeadwordCalls.length, 1)
const wrongHeadwordBody = await readJson(wrongHeadword)
assert.equal(wrongHeadwordBody.data, null)
assert.equal(wrongHeadwordBody.validation.status, 'rejected')
assert.ok(wrongHeadwordBody.validation.reasonCodes.some((code) => (
  code === 'headword_mismatch' || code === 'reverse_lookup_mismatch'
)))

const malformed = await worker.fetch(
  vocabularyRequest(),
  createWorkerEnv({ aiResult: { response: '{not-json' } }),
)
assert.equal(malformed.status, 502)
const malformedBody = await readJson(malformed)
assert.equal(malformedBody.data, null)
assert.equal(malformedBody.eligibleForDraft, false)
assert.equal(malformedBody.status, 'offline')
assert.equal(malformedBody.error, 'provider_invalid_response')
assert.equal(malformedBody.validation.status, 'provider_error')

const reviewCache = createMemoryCache()
const reviewWorker = createWorker(quietDependencies({ cache: reviewCache }))
const reviewCanonical = buildCanonical('món thử nghiệm')
const reviewResponse = await reviewWorker.fetch(
  vocabularyRequest({ body: vocabularyBody({ query: reviewCanonical }) }),
  createWorkerEnv({
    aiResult: {
      response: {
        hanzi: '测试菜',
        pinyin: 'cèshì cài',
        meaningVi: 'món thử nghiệm',
        wordType: 'noun',
        examples: [{
          zh: '这是测试菜。',
          pinyin: 'Zhè shì cèshì cài.',
          vi: 'Đây là món thử nghiệm.',
        }],
        confidence: 'low',
      },
    },
  }),
)
assert.equal(reviewResponse.status, 202)
const reviewBody = await readJson(reviewResponse)
assert.equal(reviewBody.status, 'requires_review')
assert.equal(reviewBody.validation.status, 'requires_review')
assert.equal(reviewBody.eligibleForDraft, true)
assert.match(reviewBody.data.hanzi, /[\u3400-\u9fff]/u)
assert.doesNotMatch(
  JSON.stringify(reviewBody),
  /systemPrompt|rawOutput|promptText|promptMessages/iu,
)
assert.equal(reviewCache.calls.put.length, 0)

const studyRequest = new Request('https://worker.test/study-tip', {
  method: 'POST',
  headers: {
    Origin: TEST_ORIGIN,
    Authorization: `Bearer ${TEST_TOKEN}`,
    'Content-Type': 'application/json',
    'X-Request-ID': 'study-tip-contract-test',
  },
  body: JSON.stringify({
    action: 'generate_daily_study_tip',
    locale: 'vi',
    facts: {
      targetLessonId: 'lesson-my-family',
      targetLessonTitle: 'Gia đình của tôi',
      reasonCode: 'weak_questions',
      weakQuestionCount: 2,
      reviewDueCount: 1,
      recentIncorrectCount: 1,
      recentQuizScore: 50,
      bestScore: 75,
    },
    allowedAction: { type: 'open_practice', targetId: 'lesson-my-family' },
    requestId: 'study-tip-contract-test',
  }),
})
const studyResponse = await worker.fetch(
  studyRequest,
  createWorkerEnv({
    aiResult: {
      response: {
        tipVi: 'Bạn có 3 câu cần củng cố trong bài Gia đình của tôi.',
        reasonVi: 'Hãy luyện lại hôm nay trước khi làm Quiz.',
      },
    },
  }),
)
assert.equal(studyResponse.status, 200)
const studyBody = await readJson(studyResponse)
assert.equal(studyBody.data.actionType, 'open_practice')
assert.equal(studyBody.data.targetId, 'lesson-my-family')

console.log('PASS test:ai-worker-contract')
