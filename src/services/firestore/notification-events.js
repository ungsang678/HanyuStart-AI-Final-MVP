export const NOTIFICATION_ROLE_SCOPES = Object.freeze({
  USER: 'user',
  ADMIN: 'admin',
})

export const LEARNER_NOTIFICATION_TYPES = Object.freeze({
  LESSON_COMPLETED: 'lesson_completed',
  QUIZ_PERSONAL_BEST: 'quiz_personal_best',
  PANDA_DAILY_RECOMMENDATION: 'panda_daily_recommendation',
})

function stableNotificationHash(value = '') {
  let result = 2166136261
  for (const character of String(value)) {
    result ^= character.codePointAt(0)
    result = Math.imul(result, 16777619)
  }
  return (result >>> 0).toString(36)
}

function safeEventKeyPart(value = '') {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/[|]+/g, '_')
    .slice(0, 180)
}

export function createNotificationEventId(eventKey = '') {
  const normalized = String(eventKey || '').trim()
  if (!normalized) throw new Error('Missing notification event key.')

  const forwardHash = stableNotificationHash(normalized)
  const reverseHash = stableNotificationHash([...normalized].reverse().join(''))
  return `notif_${forwardHash}_${reverseHash}`
}

export function createQuizProgressNotificationEvents({
  uid,
  lesson,
  attemptId,
  score,
  existingProgress = {},
} = {}) {
  if (!uid || !lesson?.id || !attemptId) return []

  const lessonTitle = lesson.titleVi || lesson.title || ''
  const previousBestScore = Number(existingProgress.bestScore || 0)
  const wasCompleted = existingProgress.status === 'completed'
  const events = []

  if (!wasCompleted) {
    events.push({
      recipientUserId: uid,
      roleScope: NOTIFICATION_ROLE_SCOPES.USER,
      type: LEARNER_NOTIFICATION_TYPES.LESSON_COMPLETED,
      title: 'Đã hoàn thành bài học',
      message: lessonTitle
        ? `Bạn đã hoàn thành bài học "${lessonTitle}".`
        : 'Bạn đã hoàn thành một bài học.',
      entityTitle: lessonTitle,
      entityType: 'lesson',
      entityId: lesson.id,
      targetRoute: `/app/lessons/${lesson.id}`,
      eventKey: [
        LEARNER_NOTIFICATION_TYPES.LESSON_COMPLETED,
        safeEventKeyPart(uid),
        safeEventKeyPart(lesson.id),
      ].join(':'),
      source: {
        module: 'quiz',
        entityType: 'lesson',
        entityId: lesson.id,
      },
    })
  }

  if (Number(score || 0) > previousBestScore) {
    events.push({
      recipientUserId: uid,
      roleScope: NOTIFICATION_ROLE_SCOPES.USER,
      type: LEARNER_NOTIFICATION_TYPES.QUIZ_PERSONAL_BEST,
      title: 'Kỷ lục Quiz mới',
      message: lessonTitle
        ? `Bạn vừa đạt điểm Quiz tốt nhất cho "${lessonTitle}".`
        : 'Bạn vừa đạt điểm Quiz tốt nhất mới.',
      entityTitle: lessonTitle,
      entityType: 'quizAttempt',
      entityId: attemptId,
      targetRoute: `/app/quiz-results/${attemptId}`,
      eventKey: [
        LEARNER_NOTIFICATION_TYPES.QUIZ_PERSONAL_BEST,
        safeEventKeyPart(uid),
        safeEventKeyPart(lesson.id),
        safeEventKeyPart(attemptId),
      ].join(':'),
      source: {
        module: 'quiz',
        entityType: 'quizAttempt',
        entityId: attemptId,
      },
    })
  }

  return events
}
