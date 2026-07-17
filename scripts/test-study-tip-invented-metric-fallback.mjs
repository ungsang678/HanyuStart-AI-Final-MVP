import assert from 'node:assert/strict'

import { createWorker } from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  createWorkerEnv,
  quietDependencies,
  readJson,
} from './test-worker-helpers.mjs'

const requestId = 'study-tip-invented-metric-fallback'
const request = new Request('https://worker.test/study-tip', {
  method: 'POST',
  headers: {
    Origin: 'http://127.0.0.1:5175',
    Authorization: 'Bearer test.token.signature',
    'Content-Type': 'application/json',
    'X-Request-ID': requestId,
  },
  body: JSON.stringify({
    action: 'generate_daily_study_tip',
    locale: 'vi',
    facts: {
      targetLessonId: 'lesson-family',
      targetLessonTitle: 'Gia đình của tôi',
      reasonCode: 'weak_questions',
      weakQuestionCount: 2,
      reviewDueCount: 1,
      recentIncorrectCount: 1,
      recentQuizScore: 50,
      bestScore: 75,
    },
    allowedAction: {
      type: 'open_practice',
      targetId: 'lesson-family',
    },
    requestId,
  }),
})

const aiCalls = []
const worker = createWorker(quietDependencies())
const response = await worker.fetch(request, createWorkerEnv({
  aiCalls,
  aiResult: {
    response: {
      tipVi: 'Hãy học trong 5 phút trước khi làm Quiz.',
      reasonVi: 'Hoạt động này phù hợp với bài Gia đình của tôi.',
    },
  },
}))
const body = await readJson(response)

assert.equal(response.status, 200)
assert.equal(aiCalls.length, 1, 'must use exactly one model call')
assert.equal(body.ok, true)
assert.equal(body.status, 'fallback')
assert.equal(body.fallbackUsed, true)
assert.equal(body.source, 'deterministic_fallback')
assert.equal(body.externalAiUsed, true)
assert.equal(body.validation.status, 'fallback')
assert.ok(body.validation.errors.includes('study_tip_invented_metric'))
assert.equal(body.data.actionType, 'open_practice')
assert.equal(body.data.targetId, 'lesson-family')
assert.equal(body.data.title, 'Gợi ý của Hanyu Panda')
assert.match(body.data.tipVi, /Gia đình của tôi/u)
assert.doesNotMatch(`${body.data.tipVi} ${body.data.reasonVi}`, /\b5\b/u)

console.log('PASS test:study-tip-invented-metric-fallback')
