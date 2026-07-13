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
assert.match(fallback.data.tipVi, /2 câu cần củng cố/)

const malicious = {
  ok: true,
  action: 'generate_daily_study_tip',
  data: {
    title: 'Mẹo học hôm nay',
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
    title: 'Mẹo học hôm nay',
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
  fetchImpl: async (_url, options) => {
    outbound = JSON.parse(options.body)
    return new Response(JSON.stringify(validRemote), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  },
})
assert.equal(providerResponse.ok, true)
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

console.log('PASS test:phase3a-daily-study-tip')
