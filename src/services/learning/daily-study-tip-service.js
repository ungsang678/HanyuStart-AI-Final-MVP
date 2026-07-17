const CACHE_LIMIT = 16
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const CACHE_SCHEMA_VERSION = 'v2'
const PERSISTED_CACHE_PREFIX = `hanyustart:daily-study-tip:${CACHE_SCHEMA_VERSION}:`
const studyTipCache = new Map()

export const DAILY_STUDY_REASON_CODES = Object.freeze({
  REVIEW_DUE: 'review_due',
  WEAK_QUESTIONS: 'weak_questions',
  LOW_QUIZ_SCORE: 'low_quiz_score',
  CONTINUE_LESSON: 'continue_lesson',
  START_LESSON: 'start_lesson',
  VIEW_PROGRESS: 'view_progress',
})

export const DAILY_STUDY_ACTION_TYPES = Object.freeze({
  OPEN_LESSON: 'open_lesson',
  OPEN_PRACTICE: 'open_practice',
  OPEN_QUIZ: 'open_quiz',
  OPEN_PROGRESS: 'open_progress',
})

function asMillis(value) {
  if (!value) return 0
  if (typeof value?.toDate === 'function') return value.toDate().getTime()
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

function stableHash(value = '') {
  let result = 2166136261
  for (const character of String(value)) {
    result ^= character.charCodeAt(0)
    result = Math.imul(result, 16777619)
  }
  return (result >>> 0).toString(36)
}

function localDateKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return values.year + '-' + values.month + '-' + values.day
}

function latestBy(items, field) {
  return [...items].sort((left, right) => asMillis(right?.[field]) - asMillis(left?.[field]))[0] || null
}

function lessonTitle(lessons, lessonId) {
  return lessons.find((lesson) => lesson.id === lessonId)?.titleVi || lessonId || 'bài học hiện tại'
}

function masteryCounts(rows, lessonId) {
  const selected = rows.filter((row) => !lessonId || row.lessonId === lessonId)
  return {
    weakQuestionCount: selected.filter((row) => row.masteryStatus === 'weak').length,
    reviewDueCount: selected.filter((row) => row.masteryStatus === 'review_due').length,
  }
}

function recentIncorrectCount(attempts, lessonId, now) {
  const cutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000
  return attempts.filter((attempt) => (
    attempt.lessonId === lessonId
    && attempt.isCorrect === false
    && asMillis(attempt.attemptedAt || attempt.createdAt) >= cutoff
  )).length
}

function pickReviewLesson(lessons, masteryRows) {
  const counts = new Map()
  for (const row of masteryRows) {
    if (!row?.lessonId || !['weak', 'review_due'].includes(row.masteryStatus)) continue
    counts.set(row.lessonId, Number(counts.get(row.lessonId) || 0) + 1)
  }
  return [...counts.entries()]
    .filter(([lessonId]) => lessons.some((lesson) => lesson.id === lessonId))
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]?.[0] || ''
}

export function buildDailyStudyRecommendation({
  lessons = [],
  progressList = [],
  masteryRows = [],
  practiceAttempts = [],
  quizAttempts = [],
  now = new Date(),
} = {}) {
  const publishedLessons = lessons.filter((lesson) => lesson?.id)
  const progressByLesson = new Map(progressList.map((progress) => [progress.lessonId, progress]))
  const reviewLessonId = pickReviewLesson(publishedLessons, masteryRows)
  const latestQuiz = latestBy(quizAttempts, 'completedAt')
  const incompleteProgress = [...progressList]
    .filter((progress) => Number(progress.progressPercent || 0) > 0 && Number(progress.progressPercent || 0) < 100)
    .sort((left, right) => asMillis(right.lastStudiedAt) - asMillis(left.lastStudiedAt))[0]
  const firstIncompleteLesson = publishedLessons.find((lesson) => (
    Number(progressByLesson.get(lesson.id)?.progressPercent || 0) < 100
  ))

  let targetLessonId = ''
  let reasonCode = DAILY_STUDY_REASON_CODES.VIEW_PROGRESS
  let actionType = DAILY_STUDY_ACTION_TYPES.OPEN_PROGRESS

  if (reviewLessonId) {
    targetLessonId = reviewLessonId
    const counts = masteryCounts(masteryRows, reviewLessonId)
    reasonCode = counts.reviewDueCount > counts.weakQuestionCount
      ? DAILY_STUDY_REASON_CODES.REVIEW_DUE
      : DAILY_STUDY_REASON_CODES.WEAK_QUESTIONS
    actionType = DAILY_STUDY_ACTION_TYPES.OPEN_PRACTICE
  } else if (latestQuiz && Number(latestQuiz.score || 0) < 70 && latestQuiz.lessonId) {
    targetLessonId = latestQuiz.lessonId
    reasonCode = DAILY_STUDY_REASON_CODES.LOW_QUIZ_SCORE
    actionType = DAILY_STUDY_ACTION_TYPES.OPEN_LESSON
  } else if (incompleteProgress?.lessonId) {
    targetLessonId = incompleteProgress.lessonId
    reasonCode = DAILY_STUDY_REASON_CODES.CONTINUE_LESSON
    actionType = DAILY_STUDY_ACTION_TYPES.OPEN_LESSON
  } else if (firstIncompleteLesson?.id) {
    targetLessonId = firstIncompleteLesson.id
    reasonCode = DAILY_STUDY_REASON_CODES.START_LESSON
    actionType = DAILY_STUDY_ACTION_TYPES.OPEN_LESSON
  }

  const targetProgress = progressByLesson.get(targetLessonId) || {}
  const targetQuizAttempts = quizAttempts.filter((attempt) => attempt.lessonId === targetLessonId)
  const targetLatestQuiz = latestBy(targetQuizAttempts, 'completedAt')
  const counts = masteryCounts(masteryRows, targetLessonId)
  const targetId = actionType === DAILY_STUDY_ACTION_TYPES.OPEN_PROGRESS ? 'progress' : targetLessonId
  const facts = {
    targetLessonId: targetLessonId || null,
    targetLessonTitle: lessonTitle(publishedLessons, targetLessonId),
    reasonCode,
    weakQuestionCount: counts.weakQuestionCount,
    reviewDueCount: counts.reviewDueCount,
    recentIncorrectCount: recentIncorrectCount(practiceAttempts, targetLessonId, now),
    recentQuizScore: targetLatestQuiz ? Number(targetLatestQuiz.score || 0) : 0,
    bestScore: Number(targetProgress.bestScore || 0),
    lastStudiedAt: targetProgress.lastStudiedAt || null,
  }
  const allowedAction = { type: actionType, targetId }
  const factsHash = stableHash(JSON.stringify({ facts, allowedAction }))

  return {
    targetType: reasonCode,
    targetLessonId: facts.targetLessonId,
    reasonCode,
    facts,
    allowedAction,
    factsHash,
  }
}

function actionLabel(actionType) {
  return {
    open_lesson: 'Mở bài học',
    open_practice: 'Bắt đầu luyện tập',
    open_quiz: 'Làm Quiz',
    open_progress: 'Xem tiến độ',
  }[actionType] || 'Xem bài học'
}

export function buildDeterministicStudyTip(recommendation) {
  const { facts, allowedAction } = recommendation
  const lessonName = facts.targetLessonTitle || 'bài học phù hợp'
  let tipVi = 'Panda gợi ý bạn xem lại tiến độ học tập hôm nay.'
  let reasonVi = 'Tổng quan tiến độ sẽ giúp bạn chọn đúng nội dung cần tiếp tục hoặc ôn lại.'

  if (recommendation.reasonCode === DAILY_STUDY_REASON_CODES.REVIEW_DUE
    || recommendation.reasonCode === DAILY_STUDY_REASON_CODES.WEAK_QUESTIONS) {
    tipVi = `Panda đề xuất luyện lại bài “${lessonName}”.`
    reasonVi = 'Các câu còn chưa vững cho thấy đây là nội dung nên ưu tiên trước khi làm Quiz tiếp theo.'
  } else if (recommendation.reasonCode === DAILY_STUDY_REASON_CODES.LOW_QUIZ_SCORE) {
    tipVi = `Panda đề xuất xem lại bài “${lessonName}”.`
    reasonVi = 'Kết quả Quiz gần nhất cho thấy bạn nên củng cố nội dung cốt lõi trước khi thử lại.'
  } else if (recommendation.reasonCode === DAILY_STUDY_REASON_CODES.CONTINUE_LESSON) {
    tipVi = `Panda nhận thấy bạn đang học dở bài “${lessonName}”.`
    reasonVi = 'Tiếp tục đúng bài đang dang dở sẽ giúp duy trì mạch học và tránh phải bắt đầu lại.'
  } else if (recommendation.reasonCode === DAILY_STUDY_REASON_CODES.START_LESSON) {
    tipVi = `Panda gợi ý bắt đầu với bài “${lessonName}”.`
    reasonVi = 'Đây là bước tiếp theo phù hợp với lộ trình học hiện tại của bạn.'
  }

  return {
    ok: true,
    status: 'fallback',
    fallbackUsed: true,
    action: 'generate_daily_study_tip',
    source: 'deterministic_fallback',
    data: {
      title: 'Gợi ý của Hanyu Panda',
      tipVi,
      reasonVi,
      actionLabel: actionLabel(allowedAction.type),
      actionType: allowedAction.type,
      targetId: allowedAction.targetId,
    },
    validation: { status: 'not_applicable', errors: [] },
    meta: {
      requestId: null,
      provider: null,
      model: null,
      latencyMs: 0,
      externalAiUsed: false,
    },
  }
}

function numbersIn(value) {
  return [...String(value || '').matchAll(/\b\d{1,3}\b/g)].map((match) => Number(match[0]))
}

function removeKnownFactText(value, recommendation) {
  const title = String(recommendation?.facts?.targetLessonTitle || '').trim()
  if (!title) return String(value || '')
  return String(value || '').split(title).join('')
}

export function validateDailyStudyTipResponse(response, recommendation) {
  const data = response?.data
  const errors = []
  const providerValidationStatus = response?.validation?.status
  const acceptedProviderStatuses = new Set(['valid', 'fallback'])

  if (!response?.ok || response.action !== 'generate_daily_study_tip') errors.push('invalid_response')
  if (!acceptedProviderStatuses.has(providerValidationStatus)) errors.push('provider_rejected')
  if (!data || typeof data !== 'object') errors.push('invalid_data')
  if (data?.actionType !== recommendation.allowedAction.type) errors.push('action_mismatch')
  if (data?.targetId !== recommendation.allowedAction.targetId) errors.push('target_mismatch')

  const combined = [data?.tipVi, data?.reasonVi].filter(Boolean).join(' ')
  if (!data?.tipVi || !data?.reasonVi || combined.length > 480) errors.push('invalid_copy')
  if (!/\b(bạn|bài|học|ôn|luyện|quiz|tiến độ|tiếp tục|hôm nay)\b/iu.test(combined)) {
    errors.push('invalid_locale')
  }
  if ((combined.match(/[.!?]+/g) || []).length > 3) errors.push('copy_too_long')
  if (/\b(trầm cảm|rối loạn|chẩn đoán|tâm lý|bệnh)\b/iu.test(combined)) {
    errors.push('unsafe_judgment')
  }

  const allowedNumbers = new Set([
    recommendation.facts.weakQuestionCount,
    recommendation.facts.reviewDueCount,
    recommendation.facts.recentIncorrectCount,
    recommendation.facts.recentQuizScore,
    recommendation.facts.bestScore,
    recommendation.facts.weakQuestionCount + recommendation.facts.reviewDueCount,
  ].map(Number))
  if (numbersIn(removeKnownFactText(combined, recommendation)).some((value) => !allowedNumbers.has(value))) errors.push('invented_metric')

  return {
    accepted: errors.length === 0,
    isFallback: providerValidationStatus === 'fallback'
      || response?.status === 'fallback'
      || response?.fallbackUsed === true,
    providerValidationStatus: providerValidationStatus || null,
    errors: [...new Set(errors)],
  }
}

function cacheKey(uid, recommendation, now) {
  return [String(uid || 'anonymous'), localDateKey(now), recommendation.factsHash].join(':')
}

function putCache(key, value, now) {
  studyTipCache.delete(key)
  studyTipCache.set(key, { value, expiresAt: now.getTime() + CACHE_TTL_MS })
  while (studyTipCache.size > CACHE_LIMIT) {
    studyTipCache.delete(studyTipCache.keys().next().value)
  }
}

function browserStorage() {
  try {
    return typeof globalThis !== 'undefined' ? globalThis.localStorage || null : null
  } catch {
    return null
  }
}

function persistedCacheKey(key) {
  return PERSISTED_CACHE_PREFIX + key
}

function prunePersistedCache(storage, now) {
  const rows = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (!key?.startsWith(PERSISTED_CACHE_PREFIX)) continue
    try {
      const parsed = JSON.parse(storage.getItem(key) || '{}')
      if (!parsed.expiresAt || parsed.expiresAt <= now.getTime()) {
        storage.removeItem(key)
      } else {
        rows.push({ key, expiresAt: parsed.expiresAt })
      }
    } catch {
      storage.removeItem(key)
    }
  }
  rows.sort((left, right) => left.expiresAt - right.expiresAt)
  while (rows.length >= CACHE_LIMIT) {
    storage.removeItem(rows.shift().key)
  }
}

function readPersistedCache(key, now) {
  const storage = browserStorage()
  if (!storage) return null
  const storageKey = persistedCacheKey(key)
  try {
    const parsed = JSON.parse(storage.getItem(storageKey) || 'null')
    if (!parsed?.value || !parsed.expiresAt) return null
    if (parsed.expiresAt <= now.getTime()) {
      storage.removeItem(storageKey)
      return null
    }
    return parsed.value
  } catch {
    storage.removeItem(storageKey)
    return null
  }
}

function putPersistedCache(key, value, now) {
  const storage = browserStorage()
  if (!storage) return
  try {
    prunePersistedCache(storage, now)
    storage.setItem(persistedCacheKey(key), JSON.stringify({ value, expiresAt: now.getTime() + CACHE_TTL_MS }))
  } catch {
    // localStorage quota/private-mode failures must not block the deterministic fallback.
  }
}

function clearPersistedCache() {
  const storage = browserStorage()
  if (!storage) return
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index)
    if (key?.startsWith(PERSISTED_CACHE_PREFIX)) storage.removeItem(key)
  }
}

export async function resolveDailyStudyTip({
  uid,
  learningData,
  requestTip,
  environment = 'development',
  now = new Date(),
} = {}) {
  const recommendation = buildDailyStudyRecommendation({ ...learningData, now })
  const fallback = buildDeterministicStudyTip(recommendation)
  const key = cacheKey(uid, recommendation, now)
  const cached = studyTipCache.get(key)
  if (cached && cached.expiresAt > now.getTime()) {
    return { ...cached.value, cacheHit: true }
  }
  if (cached) studyTipCache.delete(key)

  const persisted = readPersistedCache(key, now)
  if (persisted) {
    putCache(key, persisted, now)
    return { ...persisted, cacheHit: true }
  }

  let response = null
  try {
    response = typeof requestTip === 'function'
      ? await requestTip(recommendation)
      : null
  } catch {
    response = null
  }

  const validation = validateDailyStudyTipResponse(response, recommendation)
  const resolved = validation.accepted
    ? response
    : {
      ...fallback,
      validation: {
        status: response ? 'rejected' : 'not_applicable',
        errors: validation.errors,
      },
    }

  // FIX FRONTEND WORKER FALLBACK:
  // A Worker fallback is a valid response after one real model attempt. Keep
  // fallback status separate from externalAiUsed and cache it to avoid calling
  // the model again every time Home is opened.
  const externalAiUsed = Boolean(
    response?.externalAiUsed
    || response?.meta?.externalAiUsed
    || response?.provider
    || response?.meta?.provider
    || response?.model
    || response?.meta?.model,
  )
  const provider = externalAiUsed
    ? response?.meta?.provider || response?.provider || null
    : null
  const model = externalAiUsed
    ? response?.meta?.model
      || (typeof response?.model === 'string' ? response.model : response?.model?.name)
      || null
    : null

  const result = {
    ...resolved,
    recommendation,
    factsHash: recommendation.factsHash,
    cacheHit: false,
    telemetry: {
      environment,
      action: 'daily_study_tip',
      status: validation.isFallback || !validation.accepted ? 'fallback' : 'success',
      externalAiUsed,
      provider,
      model,
      validationStatus: resolved.validation?.status || 'not_applicable',
      latencyMs: Number(response?.meta?.latencyMs || response?.timing?.totalMs || 0),
      factsHash: recommendation.factsHash,
      createdAt: now.toISOString(),
    },
  }

  if (validation.accepted) {
    putCache(key, result, now)
    putPersistedCache(key, result, now)
  }
  return result
}

export const __test__ = {
  clearCache() {
    studyTipCache.clear()
    clearPersistedCache()
  },
  getCacheSize() {
    return studyTipCache.size
  },
  localDateKey,
}
