import assert from 'node:assert/strict'

import {
  estimatePracticeDurationSeconds,
  formatPracticeDuration,
  selectPracticeSession,
} from '../src/services/learning/practice-rotation-service.js'
import {
  practiceMasteryLabel,
  practiceSelectionLabel,
} from '../src/services/learning/practice-presentation-service.js'

const q = (id, skillType = 'vocabulary', type = 'multiple_choice') => ({ id, lessonId: 'lesson-policy', skillType, type })

const sufficient = selectPracticeSession({
  questions: [q('weak-1'), q('weak-2'), q('unseen-1'), q('learning-1'), q('mastered-1'), q('extra-1')],
  masteryByQuestionId: {
    'weak-1': { totalAttempts: 2, masteryStatus: 'weak' },
    'weak-2': { totalAttempts: 1, masteryStatus: 'weak' },
    'learning-1': { totalAttempts: 1, masteryStatus: 'learning' },
    'mastered-1': { totalAttempts: 4, masteryStatus: 'mastered', nextReviewAt: new Date(Date.now() + 86400000) },
  },
  goal: 'vocabulary',
  sessionId: 'policy-session',
})
assert.equal(sufficient.targetSize, 5, 'vocabulary target is restored to five')
assert.equal(sufficient.questions.length, 5, 'sufficient pool fills the target')
assert.deepEqual(sufficient.questionIds.slice(0, 3).sort(), ['unseen-1', 'weak-1', 'weak-2'].sort(), 'weak and unseen questions are prioritized')
assert.equal(new Set(sufficient.questionIds).size, sufficient.questionIds.length, 'selected questions are unique')

const mixed = selectPracticeSession({
  questions: [q('v1'), q('v2'), q('p1', 'pattern'), q('p2', 'pattern'), q('d1', 'dialogue'), q('d2', 'dialogue'), q('v3'), q('v4'), q('v5')],
  goal: 'review',
  sessionId: 'mixed-session',
})
assert.equal(mixed.targetSize, 6, 'mixed review target is six')
assert.equal(mixed.questions.length, 6, 'mixed review is bounded to target')
assert.ok(mixed.questions.length <= 8, 'mixed review respects max eight')

const small = selectPracticeSession({
  questions: [q('small-1'), q('small-2')],
  goal: 'vocabulary',
  sessionId: 'small-session',
})
assert.equal(small.poolIsLimited, true, 'small pool is marked limited')
assert.equal(small.questions.length, 2, 'small pool does not fabricate questions')
assert.equal(new Set(small.questionIds).size, 2, 'small pool does not duplicate questions')

const variantSession = selectPracticeSession({
  questions: [q('base__variant_approved_1'), q('base__variant_approved_2'), q('base__variant_approved_3')],
  goal: 'vocabulary',
  sessionId: 'variant-session',
})
assert.deepEqual(variantSession.questionIds, selectPracticeSession({
  questions: [q('base__variant_approved_1'), q('base__variant_approved_2'), q('base__variant_approved_3')],
  goal: 'vocabulary',
  sessionId: 'variant-session',
}).questionIds, 'approved variants keep stable identity under the same session')

const weightedSeconds = estimatePracticeDurationSeconds([
  q('mc', 'vocabulary', 'multiple_choice'),
  q('fill', 'vocabulary', 'fill_blank'),
  q('order', 'vocabulary', 'sentence_order'),
  q('match', 'vocabulary', 'matching'),
])
assert.ok(weightedSeconds > 100 && weightedSeconds < 180, 'duration uses question-type weighting')
assert.match(formatPracticeDuration(weightedSeconds), /khoảng|dưới/, 'duration is learner friendly')

assert.equal(practiceMasteryLabel('review_due'), 'Cần ôn lại')
assert.equal(practiceMasteryLabel('weak'), 'Đang yếu')
assert.equal(practiceMasteryLabel('mastered'), 'Đã vững')
assert.equal(practiceMasteryLabel('learning'), 'Đang học')
assert.equal(practiceMasteryLabel('unseen'), 'Chưa luyện')
assert.equal(practiceSelectionLabel('review_due'), 'Cần ôn lại')

console.log('PASS test:phase3a-practice-session-policy')
