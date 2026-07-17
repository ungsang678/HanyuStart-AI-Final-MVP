import assert from 'node:assert/strict'

import { QUESTION_TYPES } from '../src/constants/learning.js'
import {
  createQuizSessionQuestions,
  isQuizOptionShuffleable,
  shuffleQuizOptions,
} from '../src/services/learning/quiz-session-randomizer.js'

const sourceQuestions = [
  {
    id: 'multiple-1',
    type: QUESTION_TYPES.MULTIPLE_CHOICE,
    options: ['A', 'B', 'C', 'D'],
    correctAnswer: 'B',
  },
  {
    id: 'listening-1',
    type: QUESTION_TYPES.LISTENING_CHOICE,
    options: ['一', '二', '三', '四'],
    correctAnswer: '三',
  },
  {
    id: 'fill-1',
    type: QUESTION_TYPES.FILL_BLANK,
    options: ['không đổi'],
    correctAnswer: 'không đổi',
  },
  {
    id: 'order-1',
    type: QUESTION_TYPES.SENTENCE_ORDER,
    options: ['我', '爱', '学习'],
    correctAnswer: ['我', '爱', '学习'],
  },
]

const originalSnapshot = structuredClone(sourceQuestions)
const first = createQuizSessionQuestions(sourceQuestions, 'quiz-session-a')
const repeated = createQuizSessionQuestions(sourceQuestions, 'quiz-session-a')

assert.deepEqual(first, repeated, 'same submissionId must produce a stable order')
assert.deepEqual(sourceQuestions, originalSnapshot, 'randomizer must not mutate Firestore data')
assert.notDeepEqual(
  first.map((question) => question.id),
  sourceQuestions.map((question) => question.id),
  'quiz questions should be randomized per submission',
)
assert.deepEqual(
  first.map((question) => question.id).sort(),
  sourceQuestions.map((question) => question.id).sort(),
  'randomized quiz questions must remain a permutation of the source questions',
)

const firstById = new Map(first.map((question) => [question.id, question]))
for (const sourceQuestion of sourceQuestions.slice(0, 2)) {
  const randomizedQuestion = firstById.get(sourceQuestion.id)
  assert.equal(isQuizOptionShuffleable(sourceQuestion), true)
  assert.notDeepEqual(randomizedQuestion.options, sourceQuestion.options)
  assert.deepEqual(
    [...randomizedQuestion.options].sort(),
    [...sourceQuestion.options].sort(),
    'shuffled options must remain a permutation of the source values',
  )
  assert.equal(randomizedQuestion.correctAnswer, sourceQuestion.correctAnswer)
}

assert.equal(isQuizOptionShuffleable(sourceQuestions[2]), false)
assert.equal(isQuizOptionShuffleable(sourceQuestions[3]), false)
assert.deepEqual(firstById.get('fill-1').options, sourceQuestions[2].options)
assert.deepEqual(firstById.get('order-1').options, sourceQuestions[3].options)
assert.deepEqual(firstById.get('order-1').correctAnswer, sourceQuestions[3].correctAnswer)

const distinctOrders = new Set(
  Array.from({ length: 12 }, (_, index) => JSON.stringify(
    createQuizSessionQuestions(sourceQuestions, `quiz-session-${index}`).map((question) => question.id),
  )),
)
assert.ok(distinctOrders.size >= 3, 'new submissions should produce varied question orders')

const distinctOptionOrders = new Set(
  Array.from({ length: 12 }, (_, index) => {
    const questions = createQuizSessionQuestions(sourceQuestions, `quiz-session-${index}`)
    return JSON.stringify(questions.find((question) => question.id === 'multiple-1').options)
  }),
)
assert.ok(distinctOptionOrders.size >= 3, 'new submissions should produce varied option orders')

assert.deepEqual(shuffleQuizOptions([], 'empty'), [])
assert.deepEqual(shuffleQuizOptions(['only'], 'single'), ['only'])

console.log('PASS test:quiz-option-randomization')
