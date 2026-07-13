import assert from 'node:assert/strict'

import { buildPracticeRecommendation } from '../src/services/ai/hanyu-panda/panda-practice-recommendation-service.js'
import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

let vocabularyCalls = 0
globalThis.fetch = async (url) => {
  if (String(url).includes('/vocabulary')) vocabularyCalls += 1
  throw new Error('Practice/review recommendation must not call Worker vocabulary endpoint')
}

const recommendation = buildPracticeRecommendation({
  lessons: [{ id: 'lesson-tea', titleVi: 'Bài trà' }],
  progressRows: [{ lessonId: 'lesson-tea', status: 'in_progress', progressPercent: 40 }],
  quizAttempts: [{ lessonId: 'lesson-tea', score: 55 }],
})

assert.equal(recommendation.source, 'approved_lesson_data')
assert.equal(recommendation.workerCalls, 0)
assert.equal(recommendation.items.length, 1)
assert.equal(recommendation.items[0].lessonId, 'lesson-tea')
assert.match(recommendation.items[0].title, /Bài trà/)

const fallbackRecommendation = buildPracticeRecommendation({ progressRows: [], quizAttempts: [], lessons: [] })
assert.equal(fallbackRecommendation.workerCalls, 0)
assert.equal(fallbackRecommendation.items.length, 3)
assert.ok(fallbackRecommendation.items.every((item) => ['vocabulary', 'pattern', 'review'].includes(item.goal)))

const answer = await askHanyuPanda({
  message: 'ôn tập hôm nay',
  userId: 'learner-1',
  context: {
    lessons: [{ id: 'lesson-tea', titleVi: 'Bài trà' }],
    progressRows: [{ lessonId: 'lesson-tea', status: 'in_progress', progressPercent: 40 }],
    quizAttempts: [{ lessonId: 'lesson-tea', score: 55 }],
  },
  adapter: { firestoreApi: {} },
})

assert.equal(vocabularyCalls, 0, 'review/practice suggestion must not call Worker vocabulary endpoint')
assert.equal(answer.mode, 'practice')
assert.equal(answer.intent, 'review')
assert.equal(answer.meta.externalAiUsed, false)
assert.ok(answer.data.plan.length >= 1)

console.log('PASS test:panda-practice-recommendation')