import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { requestDailyStudyTip } from '../src/services/ai/hanyu-panda/providers/ai-study-tip-provider.js'
import {
  __test__,
  buildDailyStudyRecommendation,
  buildDeterministicStudyTip,
  resolveDailyStudyTip,
  validateDailyStudyTipResponse,
} from '../src/services/learning/daily-study-tip-service.js'

const now = new Date('2026-07-12T10:00:00+07:00')
const learningData = {
  lessons: [
    { id: 'lesson-my-family', titleVi: 'Gia đình của tôi' },
    { id: 'lesson-school', titleVi: 'Trường học' },
  ],
  progressList: [
    { lessonId: 'lesson-my-family', progressPercent: 60, bestScore: 75, lastStudiedAt: '2026-07-11T03:00:00.000Z' },
  ],
  masteryRows: [
    { lessonId: 'lesson-my-family', questionId: 'q1', masteryStatus: 'weak' },
    { lessonId: 'lesson-my-family', questionId: 'q2', masteryStatus: 'review_due' },
  ],
  practiceAttempts: [
    { lessonId: 'lesson-my-family', questionId: 'q1', isCorrect: false, attemptedAt: '2026-07-11T03:10:00.000Z' },
  ],
  quizAttempts: [
    { lessonId: 'lesson-my-family', score: 50, completedAt: '2026-07-11T03:20:00.000Z' },
  ],
}

const snapshot = JSON.stringify(learningData)
const recommendation = buildDailyStudyRecommendation({ ...learningData, now })
assert.equal(recommendation.targetLessonId, 'lesson-my-family')
assert.equal(recommendation.allowedAction.type, 'open_practice')
assert.equal(recommendation.allowedAction.targetId, 'lesson-my-family')
assert.equal(recommendation.facts.weakQuestionCount, 1)
assert.equal(recommendation.facts.reviewDueCount, 1)
assert.equal(recommendation.facts.recentIncorrectCount, 1)
assert.equal(JSON.stringify(learningData), snapshot, 'fact computation never mutates learning state')

const fallback = buildDeterministicStudyTip(recommendation)
assert.equal(fallback.meta.externalAiUsed, false)
assert.equal(fallback.data.targetId, recommendation.allowedAction.targetId)
assert.match(fallback.data.tipVi, /Panda đề xuất luyện lại bài/u)

const malicious = {
  ok: true,
  action: 'generate_daily_study_tip',
  data: {
    title: 'Gợi ý của Hanyu Panda',
    tipVi: 'Bạn có 2 câu cần củng cố trong bài Gia đình của tôi.',
    reasonVi: 'Hãy luyện lại hôm nay.',
    actionLabel: 'Xem tiến độ',
    actionType: 'open_progress',
    targetId: 'attacker-target',
  },
  validation: { status: 'valid', errors: [] },
  meta: { requestId: 'malicious', provider: 'cloudflare_workers_ai', model: 'test', latencyMs: 2 },
}
assert.equal(validateDailyStudyTipResponse(malicious, recommendation).accepted, false, 'AI cannot change target or action')

const invented = structuredClone(malicious)
invented.data.actionType = recommendation.allowedAction.type
invented.data.targetId = recommendation.allowedAction.targetId
invented.data.tipVi = 'Bạn có 99 câu cần học hôm nay.'
assert.ok(validateDailyStudyTipResponse(invented, recommendation).errors.includes('invented_metric'))

__test__.clearCache()
let calls = 0
const validRemote = {
  ...invented,
  data: {
    title: 'Gợi ý của Hanyu Panda',
    tipVi: 'Bạn có 2 câu cần củng cố trong bài Gia đình của tôi.',
    reasonVi: 'Hãy luyện lại hôm nay trước khi làm Quiz.',
    actionLabel: 'Bắt đầu luyện tập',
    actionType: recommendation.allowedAction.type,
    targetId: recommendation.allowedAction.targetId,
  },
  meta: { requestId: 'valid', provider: 'cloudflare_workers_ai', model: 'test-model', latencyMs: 8 },
}
const first = await resolveDailyStudyTip({
  uid: 'learner-test',
  learningData,
  now,
  environment: 'preview',
  requestTip: async () => { calls += 1; return validRemote },
})
const repeated = await resolveDailyStudyTip({
  uid: 'learner-test',
  learningData,
  now,
  environment: 'preview',
  requestTip: async () => { calls += 1; return validRemote },
})
assert.equal(first.source, undefined)
assert.equal(first.telemetry.action, 'daily_study_tip')
assert.equal(first.telemetry.externalAiUsed, true)
assert.equal(repeated.cacheHit, true)
assert.equal(calls, 1, 'same user/date/facts calls Worker once')

const workerFallbackRemote = {
  ok: true,
  status: 'fallback',
  fallbackUsed: true,
  action: 'generate_daily_study_tip',
  source: 'deterministic_fallback',
  provider: 'cloudflare_workers_ai',
  externalAiUsed: true,
  model: '@cf/qwen/qwen3-30b-a3b-fp8',
  data: {
    title: 'Gợi ý của Hanyu Panda',
    tipVi: 'Hãy luyện lại bài “Gia đình của tôi”.',
    reasonVi: 'Bài này còn nội dung cần củng cố trước khi học tiếp.',
    actionLabel: 'Bắt đầu luyện tập',
    actionType: recommendation.allowedAction.type,
    targetId: recommendation.allowedAction.targetId,
  },
  validation: {
    status: 'fallback',
    errors: ['study_tip_invented_metric'],
  },
  meta: {
    requestId: 'worker-fallback',
    provider: 'cloudflare_workers_ai',
    model: '@cf/qwen/qwen3-30b-a3b-fp8',
    latencyMs: 12,
  },
}
const workerFallbackValidation = validateDailyStudyTipResponse(
  workerFallbackRemote,
  recommendation,
)
assert.equal(workerFallbackValidation.accepted, true)
assert.equal(workerFallbackValidation.isFallback, true)

__test__.clearCache()
let workerFallbackCalls = 0
const workerFallbackFirst = await resolveDailyStudyTip({
  uid: 'worker-fallback-user',
  learningData,
  now,
  environment: 'development',
  requestTip: async () => {
    workerFallbackCalls += 1
    return workerFallbackRemote
  },
})
const workerFallbackRepeated = await resolveDailyStudyTip({
  uid: 'worker-fallback-user',
  learningData,
  now,
  environment: 'development',
  requestTip: async () => {
    workerFallbackCalls += 1
    return workerFallbackRemote
  },
})
assert.equal(workerFallbackFirst.source, 'deterministic_fallback')
assert.equal(workerFallbackFirst.validation.status, 'fallback')
assert.equal(workerFallbackFirst.telemetry.status, 'fallback')
assert.equal(workerFallbackFirst.telemetry.externalAiUsed, true)
assert.equal(workerFallbackFirst.telemetry.provider, 'cloudflare_workers_ai')
assert.equal(workerFallbackRepeated.cacheHit, true)
assert.equal(workerFallbackCalls, 1, 'accepted Worker fallback is cached and does not call AI twice')

const changed = structuredClone(learningData)
changed.masteryRows.push({ lessonId: 'lesson-my-family', questionId: 'q3', masteryStatus: 'weak' })
await resolveDailyStudyTip({
  uid: 'learner-test',
  learningData: changed,
  now,
  environment: 'preview',
  requestTip: async (nextRecommendation) => {
    calls += 1
    return {
      ...validRemote,
      data: {
        ...validRemote.data,
        tipVi: 'Bạn có 3 câu cần củng cố trong bài Gia đình của tôi.',
        actionType: nextRecommendation.allowedAction.type,
        targetId: nextRecommendation.allowedAction.targetId,
      },
    }
  },
})
assert.equal(calls, 2, 'changed facts invalidate cache')

const offline = await resolveDailyStudyTip({
  uid: 'offline-user',
  learningData,
  now,
  requestTip: async () => { throw new Error('offline') },
})
assert.equal(offline.meta.externalAiUsed, false)
assert.equal(offline.data.targetId, recommendation.allowedAction.targetId)
assert.equal(offline.validation.status, 'not_applicable')

let outbound = null
const providerResponse = await requestDailyStudyTip(recommendation, {
  configuredUrl: 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev',
  getCurrentUser: () => ({
    getIdToken: async () => 'test-firebase-id-token',
  }),
  fetchImpl: async (_url, options) => {
    outbound = JSON.parse(options.body)
    return new Response(JSON.stringify(validRemote), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  },
})
assert.equal(providerResponse.ok, true)
assert.ok(outbound)
assert.deepEqual(Object.keys(outbound).sort(), ['action', 'allowedAction', 'facts', 'locale', 'requestId'])
assert.equal(Object.prototype.hasOwnProperty.call(outbound, 'uid'), false)
assert.equal(Object.prototype.hasOwnProperty.call(outbound, 'email'), false)
assert.equal(JSON.stringify(outbound).includes('practiceAttempts'), false)

for (const path of [
  'src/services/learning/daily-study-tip-service.js',
  'src/services/ai/hanyu-panda/providers/ai-study-tip-provider.js',
]) {
  const source = readFileSync(path, 'utf8')
  assert.doesNotMatch(source, /aiVocabularyDrafts|recordPracticeAnswer|submitQuizAttempt|progress-service/)
}


const truncatedProviderResponse = await requestDailyStudyTip(recommendation, {
  configuredUrl: 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev',
  getCurrentUser: () => ({
    getIdToken: async () => 'test-firebase-id-token',
  }),
  fetchImpl: async () => new Response(JSON.stringify({
    ok: false,
    status: 'rejected',
    error: 'invalid_study_tip_response',
    validation: {
      status: 'rejected',
      errors: ['model_output_truncated'],
    },
    requestId: 'study-tip-truncated',
    timing: { totalMs: 3500, modelMs: 3400 },
  }), {
    status: 422,
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': 'study-tip-truncated',
    },
  }),
})
assert.equal(truncatedProviderResponse.ok, false)
assert.equal(truncatedProviderResponse.error, 'invalid_study_tip_response')
assert.deepEqual(truncatedProviderResponse.validation.errors, ['model_output_truncated'])
assert.equal(truncatedProviderResponse.meta.requestId, 'study-tip-truncated')

__test__.clearCache()
const truncatedFallback = await resolveDailyStudyTip({
  uid: 'truncated-user',
  learningData,
  now,
  environment: 'development',
  requestTip: async () => truncatedProviderResponse,
})
assert.equal(truncatedFallback.meta.externalAiUsed, false)
assert.equal(truncatedFallback.telemetry.status, 'fallback')
assert.equal(truncatedFallback.validation.status, 'rejected')
assert.ok(truncatedFallback.validation.errors.includes('invalid_response'))
assert.ok(truncatedFallback.validation.errors.includes('provider_rejected'))
assert.equal(truncatedFallback.data.targetId, recommendation.allowedAction.targetId)


console.log('PASS test:phase3a-daily-study-tip')
