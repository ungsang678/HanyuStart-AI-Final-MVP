export const PRACTICE_MASTERY_STATUSES = Object.freeze({
  UNSEEN: 'unseen',
  LEARNING: 'learning',
  WEAK: 'weak',
  REVIEW_DUE: 'review_due',
  MASTERED: 'mastered',
})

export const PRACTICE_SESSION_TARGETS = Object.freeze({
  vocabulary: 5,
  pattern: 4,
  dialogue: 4,
  review: 6,
})

const MIN_SESSION_SIZE = 3
const MAX_SESSION_SIZE = 8
const PRIORITY = Object.freeze({ weak: 0, unseen: 1, review_due: 2, learning: 3, mastered: 4 })
const QUESTION_SECONDS = Object.freeze({
  multiple_choice: 25,
  listening_choice: 35,
  fill_blank: 35,
  sentence_order: 35,
  matching: 40,
})

function asDate(value) {
  if (!value) return null
  const date = value instanceof Date
    ? value
    : typeof value?.toDate === 'function'
      ? value.toDate()
      : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function hash(value = '') {
  let result = 2166136261
  for (const char of String(value)) {
    result ^= char.charCodeAt(0)
    result = Math.imul(result, 16777619)
  }
  return result >>> 0
}

export function createPracticeSessionId({
  lessonId = 'lesson',
  goal = 'review',
  now = Date.now(),
  nonce = Math.random(),
} = {}) {
  return 'practice_' + hash([lessonId, goal, now, nonce].join('|')).toString(36)
}

export function derivePracticeMastery(existing = {}, { isCorrect, now = new Date() } = {}) {
  const totalAttempts = Number(existing.totalAttempts || 0) + 1
  const correctAttempts = Number(existing.correctAttempts || 0) + (isCorrect ? 1 : 0)
  const incorrectAttempts = Number(existing.incorrectAttempts || 0) + (isCorrect ? 0 : 1)
  const consecutiveCorrect = isCorrect ? Number(existing.consecutiveCorrect || 0) + 1 : 0
  const nextReviewAt = isCorrect && consecutiveCorrect >= 3
    ? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    : null
  const masteryStatus = !isCorrect
    ? PRACTICE_MASTERY_STATUSES.WEAK
    : consecutiveCorrect >= 3
      ? PRACTICE_MASTERY_STATUSES.MASTERED
      : existing.lastIncorrectAt
        ? PRACTICE_MASTERY_STATUSES.REVIEW_DUE
        : PRACTICE_MASTERY_STATUSES.LEARNING
  return {
    totalAttempts,
    correctAttempts,
    incorrectAttempts,
    consecutiveCorrect,
    masteryStatus,
    nextReviewAt,
  }
}

export function getPracticeSessionTarget(goal = 'review', requestedSize) {
  const requested = Number(requestedSize || PRACTICE_SESSION_TARGETS[goal] || PRACTICE_SESSION_TARGETS.review)
  return Math.max(MIN_SESSION_SIZE, Math.min(MAX_SESSION_SIZE, Math.round(requested)))
}

export function estimatePracticeDurationSeconds(questions = []) {
  return questions.reduce(
    (total, question) => total + (QUESTION_SECONDS[question?.type] || QUESTION_SECONDS.multiple_choice),
    0,
  )
}

export function formatPracticeDuration(seconds = 0) {
  const safeSeconds = Math.max(0, Number(seconds || 0))
  if (safeSeconds < 60) return 'dưới 1 phút'
  if (safeSeconds < 120) return 'khoảng 1–2 phút'
  const roundedMinutes = Math.max(2, Math.round(safeSeconds / 60))
  return 'khoảng ' + roundedMinutes + ' phút'
}

function goalMatches(question, goal) {
  return goal === 'review' || question.skillType === goal
}

function selectionReason(question, mastery, now) {
  if (!mastery?.totalAttempts) return PRACTICE_MASTERY_STATUSES.UNSEEN
  if (mastery.masteryStatus === PRACTICE_MASTERY_STATUSES.MASTERED) {
    const due = asDate(mastery.nextReviewAt)
    return due && due <= now
      ? PRACTICE_MASTERY_STATUSES.REVIEW_DUE
      : PRACTICE_MASTERY_STATUSES.MASTERED
  }
  return mastery.masteryStatus || PRACTICE_MASTERY_STATUSES.LEARNING
}

export function selectPracticeSession({
  questions = [],
  goal = 'review',
  masteryByQuestionId = {},
  previousQuestionIds = [],
  sessionId = '',
  now = new Date(),
  maxQuestions,
} = {}) {
  const targetSize = getPracticeSessionTarget(goal, maxQuestions)
  const prior = new Set(previousQuestionIds)
  const candidates = questions
    .filter((question) => question?.id && goalMatches(question, goal))
    .map((question) => {
      const reason = selectionReason(question, masteryByQuestionId[question.id], now)
      return {
        question,
        reason,
        seenInPreviousSession: prior.has(question.id),
      }
    })

  candidates.sort((left, right) => {
    const priority = PRIORITY[left.reason] - PRIORITY[right.reason]
    if (priority) return priority
    if (left.seenInPreviousSession !== right.seenInPreviousSession) {
      return left.seenInPreviousSession ? 1 : -1
    }
    return hash([sessionId, left.question.id].join('|'))
      - hash([sessionId, right.question.id].join('|'))
  })

  const selected = candidates.slice(0, Math.min(targetSize, candidates.length))
  const resolvedSessionId = sessionId || createPracticeSessionId({
    lessonId: questions[0]?.lessonId,
    goal,
    now: now.getTime(),
  })

  return {
    sessionId: resolvedSessionId,
    goal,
    targetSize,
    poolSize: candidates.length,
    poolIsLimited: candidates.length < targetSize,
    questionIds: selected.map((item) => item.question.id),
    questions: selected.map((item) => item.question),
    reasonsByQuestionId: Object.fromEntries(
      selected.map((item) => [item.question.id, item.reason]),
    ),
    estimatedSeconds: estimatePracticeDurationSeconds(selected.map((item) => item.question)),
  }
}
