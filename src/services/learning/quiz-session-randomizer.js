import { QUESTION_TYPES } from '../../constants/learning.js'

const SHUFFLEABLE_QUESTION_TYPES = new Set([
  QUESTION_TYPES.MULTIPLE_CHOICE,
  QUESTION_TYPES.LISTENING_CHOICE,
])

function stableHash(value = '') {
  let hash = 2166136261

  for (const character of String(value)) {
    hash ^= character.codePointAt(0)
    hash = Math.imul(hash, 16777619)
  }

  return hash >>> 0
}

function createSeededRandom(seedValue) {
  let state = stableHash(seedValue) || 0x9e3779b9

  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function arraysEqual(left = [], right = []) {
  return left.length === right.length
    && left.every((value, index) => value === right[index])
}

function rotateToAvoidUnchangedOrder(values, seedValue) {
  if (values.length < 2) return values

  const shift = 1 + (stableHash(seedValue) % (values.length - 1))
  return [
    ...values.slice(shift),
    ...values.slice(0, shift),
  ]
}

/**
 * FIX QUIZ SESSION RANDOMIZATION:
 * Seeded Fisher-Yates keeps one quiz session stable while producing a new
 * ordering for a new submissionId. The input array is never mutated.
 */
export function shuffleQuizOptions(options = [], seedValue = '') {
  const source = Array.isArray(options) ? [...options] : []
  if (source.length < 2) return source

  const shuffled = [...source]
  const random = createSeededRandom(seedValue)

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const targetIndex = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[targetIndex]] = [
      shuffled[targetIndex],
      shuffled[index],
    ]
  }

  // Avoid presenting the source order unchanged. This is a UX guarantee, not
  // a correctness dependency; scoring still compares answer values.
  return arraysEqual(source, shuffled)
    ? rotateToAvoidUnchangedOrder(shuffled, seedValue)
    : shuffled
}

export function isQuizOptionShuffleable(question = {}) {
  return SHUFFLEABLE_QUESTION_TYPES.has(question?.type)
    && Array.isArray(question?.options)
    && question.options.length > 1
}

function cloneQuizQuestion(question = {}) {
  return {
    ...question,
    options: Array.isArray(question?.options)
      ? [...question.options]
      : question?.options,
  }
}

export function shuffleQuizQuestions(questions = [], seedValue = '') {
  const source = Array.isArray(questions) ? questions.map(cloneQuizQuestion) : []
  if (source.length < 2) return source

  const shuffled = [...source]
  const random = createSeededRandom(seedValue)

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const targetIndex = Math.floor(random() * (index + 1))
    ;[shuffled[index], shuffled[targetIndex]] = [
      shuffled[targetIndex],
      shuffled[index],
    ]
  }

  return arraysEqual(
    source.map((question) => question?.id || ''),
    shuffled.map((question) => question?.id || ''),
  )
    ? rotateToAvoidUnchangedOrder(shuffled, seedValue)
    : shuffled
}

export function createQuizSessionQuestions(
  questions = [],
  submissionId = '',
  { shuffleQuestions = true, shuffleOptions = true } = {},
) {
  if (!Array.isArray(questions)) return []

  const sessionQuestions = shuffleQuestions
    ? shuffleQuizQuestions(questions, `${submissionId}|questions`)
    : questions.map(cloneQuizQuestion)

  return sessionQuestions.map((question, index) => {
    const clonedQuestion = cloneQuizQuestion(question)

    if (!shuffleOptions) {
      return clonedQuestion
    }
    if (!isQuizOptionShuffleable(clonedQuestion)) {
      return clonedQuestion
    }

    const questionIdentity = question?.id || `question-${index + 1}`
    clonedQuestion.options = shuffleQuizOptions(
      clonedQuestion.options,
      `${submissionId}|${questionIdentity}|${question.type}`,
    )

    return clonedQuestion
  })
}

export const __test__ = Object.freeze({
  stableHash,
  createSeededRandom,
  arraysEqual,
  cloneQuizQuestion,
})
