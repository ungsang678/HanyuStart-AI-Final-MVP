import assert from 'node:assert/strict'
import { getPracticeProgressPercent } from '../src/services/learning/learning-progress-policy-service.js'
import { selectPracticeSession } from '../src/services/learning/practice-rotation-service.js'
assert.equal(getPracticeProgressPercent(1, 5), 12)
assert.equal(getPracticeProgressPercent(10, 5), 60)
const session = selectPracticeSession({ questions: [{ id: 'question-1', lessonId: 'lesson-1', skillType: 'review' }], goal: 'review' })
assert.equal(session.questionIds[0], 'question-1')
console.log('PASS test:lesson-progress-integrity')
