import assert from 'node:assert/strict'

import worker, { __test__ } from '../workers/hanyu-panda-ai-proxy/src/index.js'

const liveOrigin = 'https://hanyustart-ai.web.app'
const previewOrigin = 'https://hanyustart-ai--phase2-ai-final.web.app'
const localOrigin = 'http://127.0.0.1:5175'
const phase3LocalOrigin = 'http://127.0.0.1:5184'
const maliciousOrigin = 'https://other-project--phase2-ai-final.web.app'

assert.equal(__test__.isAllowedOrigin(liveOrigin, {}), true, 'live origin allowed')
assert.equal(__test__.isAllowedOrigin(previewOrigin, {}), true, 'strict project preview origin allowed')
assert.equal(__test__.isAllowedOrigin(localOrigin, {}), true, 'dedicated browser-test origin allowed')
assert.equal(__test__.isAllowedOrigin(phase3LocalOrigin, {}), true, 'Phase 3A browser origin allowed')
assert.equal(__test__.isAllowedOrigin(maliciousOrigin, {}), false, 'foreign preview origin denied')
assert.equal(__test__.isHanyuPreviewOrigin('https://hanyustart-ai--bad_channel!.web.app'), false, 'invalid preview channel denied')

let inferenceCalls = 0
const health = await worker.fetch(
  new Request('https://worker.test/health', { headers: { Origin: localOrigin } }),
  { AI: { run: async () => { inferenceCalls += 1 } } },
)
assert.equal(health.status, 200, 'health status')
assert.equal(inferenceCalls, 0, 'health never invokes inference')
const healthBody = await health.json()
assert.equal(healthBody.ok, true)
assert.equal(healthBody.bindingConfigured, true)
assert.equal(health.headers.get('access-control-allow-origin'), localOrigin)

const preflight = await worker.fetch(
  new Request('https://worker.test/vocabulary', { method: 'OPTIONS', headers: { Origin: previewOrigin } }),
  {},
)
assert.equal(preflight.status, 204, 'preview preflight allowed')
assert.equal(preflight.headers.get('access-control-allow-origin'), previewOrigin)

const denied = await worker.fetch(
  new Request('https://worker.test/health', { headers: { Origin: maliciousOrigin } }),
  {},
)
assert.equal(denied.status, 403, 'malicious origin denied')

const validModelResult = {
  response: JSON.stringify({
    result: {
      chinese: '太阳',
      romanization: 'tài yáng',
      meaning: 'mặt trời',
      partOfSpeech: 'noun',
      examples: [{ zh: '今天有太阳。', pinyin: 'Jīntiān yǒu tàiyáng.', vi: 'Hôm nay có mặt trời.' }],
      confidence: 'high',
    },
  }),
}
const vocabularyResponse = await worker.fetch(
  new Request('https://worker.test/vocabulary', {
    method: 'POST',
    headers: { Origin: localOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'vocabulary_lookup', query: 'mặt trời' }),
  }),
  { AI: { run: async () => validModelResult } },
)
assert.equal(vocabularyResponse.status, 200, 'recognized model aliases must be normalized then validated')
const vocabulary = await vocabularyResponse.json()
assert.equal(vocabulary.ok, true)
assert.equal(vocabulary.data.hanzi, '太阳')
assert.equal(vocabulary.data.meaningVi, 'mặt trời')
assert.equal(vocabulary.validation.status, 'valid')
assert.equal(vocabulary.externalAiUsed, true)
assert.equal(typeof vocabulary.latencyMs, 'number')
assert.ok(vocabulary.requestId)


const studyTipRequest = {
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
}

const studyPreflight = await worker.fetch(
  new Request('https://worker.test/study-tip', {
    method: 'OPTIONS',
    headers: { Origin: previewOrigin },
  }),
  {},
)
assert.equal(studyPreflight.status, 204, 'study-tip preview preflight allowed')

let studyInferenceCalls = 0
const studyResponse = await worker.fetch(
  new Request('https://worker.test/study-tip', {
    method: 'POST',
    headers: { Origin: localOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(studyTipRequest),
  }),
  {
    AI: {
      run: async () => {
        studyInferenceCalls += 1
        return {
          response: JSON.stringify({
            tipVi: 'Bạn có 3 câu cần củng cố trong bài Gia đình của tôi.',
            reasonVi: 'Hãy luyện lại hôm nay trước khi làm Quiz.',
            actionType: 'open_progress',
            targetId: 'attacker-target',
          }),
        }
      },
    },
  },
)
assert.equal(studyResponse.status, 200, 'valid study tip response')
assert.equal(studyInferenceCalls, 1, 'study tip invokes inference once')
const studyTip = await studyResponse.json()
assert.equal(studyTip.ok, true)
assert.equal(studyTip.validation.status, 'valid')
assert.equal(studyTip.data.actionType, 'open_practice', 'Worker cannot change deterministic action')
assert.equal(studyTip.data.targetId, 'lesson-my-family', 'Worker cannot change deterministic target')
assert.equal(studyTip.data.title, 'Mẹo học hôm nay')

const rejectedStudyResponse = await worker.fetch(
  new Request('https://worker.test/study-tip', {
    method: 'POST',
    headers: { Origin: localOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify(studyTipRequest),
  }),
  {
    AI: {
      run: async () => ({
        response: JSON.stringify({
          tipVi: 'Bạn có 99 câu cần học hôm nay.',
          reasonVi: 'Hãy luyện bài học.',
        }),
      }),
    },
  },
)
assert.equal(rejectedStudyResponse.status, 422, 'invented metric is rejected')
const rejectedStudyTip = await rejectedStudyResponse.json()
assert.equal(rejectedStudyTip.ok, false)
assert.ok(rejectedStudyTip.validation.errors.includes('study_tip_invented_metric'))

let piiInferenceCalls = 0
const piiResponse = await worker.fetch(
  new Request('https://worker.test/study-tip', {
    method: 'POST',
    headers: { Origin: localOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...studyTipRequest, email: 'not-allowed@example.test' }),
  }),
  { AI: { run: async () => { piiInferenceCalls += 1 } } },
)
assert.equal(piiResponse.status, 400, 'unexpected personal fields are rejected')
assert.equal(piiInferenceCalls, 0, 'invalid study-tip request never invokes inference')

console.log('PASS test:ai-worker-contract')
