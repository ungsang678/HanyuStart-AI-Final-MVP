import assert from 'node:assert/strict'
import { derivePracticeMastery, selectPracticeSession } from '../src/services/learning/practice-rotation-service.js'
const questions = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, lessonId: 'l1', skillType: 'vocabulary', type: 'multiple_choice' }))
const weak = derivePracticeMastery({}, { isCorrect: false, now: new Date('2026-07-12T00:00:00Z') })
const session = selectPracticeSession({ questions, goal: 'vocabulary', masteryByQuestionId: { b: weak, c: { totalAttempts: 3, masteryStatus: 'mastered' } }, sessionId: 'first', maxQuestions: 3 })
assert.equal(session.questions[0].id, 'b')
assert.equal(session.reasonsByQuestionId.b, 'weak')
assert.equal(session.poolIsLimited, false)
const next = selectPracticeSession({ questions, goal: 'vocabulary', previousQuestionIds: session.questionIds, sessionId: 'second', maxQuestions: 3 })
assert.equal(next.questionIds.some((id) => !session.questionIds.includes(id)), true)
const limited = selectPracticeSession({ questions: questions.slice(0, 2), goal: 'vocabulary', maxQuestions: 5 })
assert.equal(limited.poolIsLimited, true)
console.log('PASS test:practice-selection')
