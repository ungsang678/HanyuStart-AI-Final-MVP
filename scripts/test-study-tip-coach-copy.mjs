import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  buildDailyStudyRecommendation,
  buildDeterministicStudyTip,
  validateDailyStudyTipResponse,
} from '../src/services/learning/daily-study-tip-service.js'

const recommendation = buildDailyStudyRecommendation({
  lessons: [
    { id: 'lesson-numbers', titleVi: 'Số đếm 1-10' },
  ],
  progressList: [
    { lessonId: 'lesson-numbers', progressPercent: 55, bestScore: 60 },
  ],
  masteryRows: [
    { lessonId: 'lesson-numbers', questionId: 'q1', masteryStatus: 'weak' },
  ],
  practiceAttempts: [],
  quizAttempts: [],
  now: new Date('2026-07-17T10:00:00+07:00'),
})

const fallback = buildDeterministicStudyTip(recommendation)
assert.equal(fallback.data.title, 'Gợi ý của Hanyu Panda')
assert.match(fallback.data.tipVi, /Panda/u)
assert.match(fallback.data.tipVi, /Số đếm 1-10/u)
assert.match(fallback.data.reasonVi, /ưu tiên|lộ trình|tiến độ|mạch học/u)

const workerFallback = {
  ok: true,
  status: 'fallback',
  fallbackUsed: true,
  action: 'generate_daily_study_tip',
  source: 'deterministic_fallback',
  externalAiUsed: true,
  data: {
    title: 'Gợi ý của Hanyu Panda',
    tipVi: 'Panda đề xuất luyện lại bài “Số đếm 1-10”.',
    reasonVi: 'Các câu còn chưa vững cho thấy đây là nội dung nên ưu tiên trước khi làm Quiz tiếp theo.',
    actionLabel: 'Bắt đầu luyện tập',
    actionType: recommendation.allowedAction.type,
    targetId: recommendation.allowedAction.targetId,
  },
  validation: {
    status: 'fallback',
    errors: ['study_tip_invented_metric'],
  },
}

const validation = validateDailyStudyTipResponse(workerFallback, recommendation)
assert.equal(validation.accepted, true, 'digits inside the exact lesson title are not invented metrics')
assert.equal(validation.isFallback, true)

const serviceSource = readFileSync('src/services/learning/daily-study-tip-service.js', 'utf8')
assert.match(serviceSource, /CACHE_SCHEMA_VERSION = 'v2'/u)
assert.match(serviceSource, /removeKnownFactText/u)

console.log('PASS test:study-tip-coach-copy')
