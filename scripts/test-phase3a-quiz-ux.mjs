import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { evaluateQuestionSet } from '../src/services/learning/answer-evaluator.js'

const result = evaluateQuestionSet([{ id: 'q', correctAnswer: 'A' }], { q: 'A' })
assert.equal(result.score, 100)
assert.equal(result.correctCount, 1)

const quiz = readFileSync('src/views/app/QuizView.vue', 'utf8')
const outcome = readFileSync('src/views/app/QuizResultView.vue', 'utf8')
const summary = readFileSync('src/components/quiz/QuizResultSummary.vue', 'utf8')

for (const expected of [
  'data-testid="quiz-question"',
  'data-question-id',
  'data-question-type',
  'data-question-index',
  'data-submit-state',
  'data-testid="quiz-submit"',
  'data-testid="quiz-confirmation"',
  'data-testid="quiz-confirm-submit"',
]) assert.match(quiz, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'QuizView exposes ' + expected)

assert.match(outcome, /bestScore/, 'Quiz result computes bestScore')
assert.match(outcome, /Câu cần ôn/, 'Quiz result uses learner-facing review section')
assert.match(summary, /data-testid="quiz-result"/, 'Quiz result exposes stable result test hook')
assert.match(summary, /data-attempt-id/, 'Quiz result exposes persisted attempt identity')
console.log('PASS test:phase3a-quiz-ux')
