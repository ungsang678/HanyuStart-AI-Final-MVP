import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as limitQuery,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore'

import { evaluateQuestionSet } from '../learning/answer-evaluator'
import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import { normalizeLearningError } from './learning-normalizers'
import {
  createQuizProgressNotificationEvents,
  writeNotificationEventInTransaction,
} from './notification-service'
import {
  getUserLessonProgressRef,
  normalizeProgressSnapshot,
  PROGRESS_STATUSES,
} from './progress-service'

function toIsoString(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

function normalizeAttemptData(id, data = {}) {
  return {
    ...data,
    id,
    score: Number(data.score || 0),
    correctCount: Number(data.correctCount || 0),
    incorrectCount: Number(data.incorrectCount || 0),
    totalQuestions: Number(data.totalQuestions || 0),
    answers: Array.isArray(data.answers) ? data.answers : [],
    createdAt: toIsoString(data.createdAt),
    completedAt: toIsoString(data.completedAt),
  }
}

function normalizeAttemptSnapshot(snapshot) {
  if (!snapshot?.exists?.()) return null
  return normalizeAttemptData(snapshot.id, snapshot.data())
}

function getUserQuizAttemptsCollectionRef(uid) {
  return collection(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.QUIZ_ATTEMPTS)
}

function getUserQuizAttemptRef(uid, attemptId) {
  return doc(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.QUIZ_ATTEMPTS, attemptId)
}

function stableQuizHash(value = '') {
  let result = 2166136261
  for (const character of String(value)) {
    result ^= character.charCodeAt(0)
    result = Math.imul(result, 16777619)
  }
  return (result >>> 0).toString(36)
}

export function createQuizSubmissionId({
  lessonId = 'lesson',
  now = Date.now(),
  nonce = Math.random(),
} = {}) {
  return 'quiz_' + stableQuizHash([lessonId, now, nonce].join('|'))
}

export function createQuizAttemptId({ lessonId, submissionId }) {
  const raw = String(submissionId || '').normalize('NFKC').trim()
  if (!lessonId || !raw) throw new Error('Quiz submission identity is incomplete.')
  const safe = encodeURIComponent(raw).replace(/%/g, '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 180)
  return 'quiz__' + safe + '_' + stableQuizHash(lessonId + '|' + raw)
}

function isSameQuizSubmission(existing = {}, expected = {}) {
  return existing.uid === expected.uid
    && existing.lessonId === expected.lessonId
    && Number(existing.score || 0) === Number(expected.score || 0)
    && JSON.stringify(existing.answers || []) === JSON.stringify(expected.answers || [])
}

function getLessonMetadata(lesson = {}) {
  return {
    lessonId: lesson.id,
    lessonTitle: lesson.titleVi || '',
    topicId: lesson.topicId || '',
  }
}

function buildProgressUpdate({ uid, lesson, attemptId, score, existingProgress }) {
  return {
    uid,
    ...getLessonMetadata(lesson),
    status: PROGRESS_STATUSES.COMPLETED,
    progressPercent: 100,
    practiceAnsweredCount: Number(existingProgress.practiceAnsweredCount || 0),
    practiceCorrectCount: Number(existingProgress.practiceCorrectCount || 0),
    quizAttemptCount: Number(existingProgress.quizAttemptCount || 0) + 1,
    bestScore: Math.max(Number(existingProgress.bestScore || 0), score),
    lastScore: score,
    lastQuizAttemptId: attemptId,
    lastQuizCompletedAt: serverTimestamp(),
    lastStudiedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
}

export async function submitQuizAttempt({
  uid,
  lesson,
  questions,
  answers,
  submissionId,
}) {
  if (!uid || !lesson?.id) throw new Error('Missing quiz owner or lesson.')
  if (!Array.isArray(questions) || questions.length === 0) throw new Error('Quiz has no questions.')

  const evaluation = evaluateQuestionSet(questions, answers)
  const resolvedSubmissionId = submissionId || createQuizSubmissionId({ lessonId: lesson.id })
  const attemptId = createQuizAttemptId({
    lessonId: lesson.id,
    submissionId: resolvedSubmissionId,
  })

  try {
    return await runTransaction(firestoreDb, async (transaction) => {
      const attemptRef = doc(getUserQuizAttemptsCollectionRef(uid), attemptId)
      const progressRef = getUserLessonProgressRef(uid, lesson.id)
      const [attemptSnapshot, progressSnapshot] = await Promise.all([
        transaction.get(attemptRef),
        transaction.get(progressRef),
      ])
      const existingProgress = progressSnapshot.exists() ? progressSnapshot.data() : {}

      if (attemptSnapshot.exists()) {
        const persistedAttempt = attemptSnapshot.data()
        if (!isSameQuizSubmission(persistedAttempt, {
          uid,
          lessonId: lesson.id,
          score: evaluation.score,
          answers: evaluation.answers,
        })) {
          throw new Error('Quiz submission identity conflict.')
        }
        if (!progressSnapshot.exists()) throw new Error('Quiz submission integrity check failed.')
        return {
          attempt: normalizeAttemptData(attemptSnapshot.id, persistedAttempt),
          progress: normalizeProgressSnapshot(progressSnapshot),
          committed: true,
          idempotentReplay: true,
        }
      }

      const progressUpdate = buildProgressUpdate({
        uid,
        lesson,
        attemptId,
        score: evaluation.score,
        existingProgress,
      })
      const attemptData = {
        id: attemptId,
        uid,
        quizId: 'quiz-' + lesson.id,
        ...getLessonMetadata(lesson),
        score: evaluation.score,
        correctCount: evaluation.correctCount,
        incorrectCount: evaluation.incorrectCount,
        totalQuestions: evaluation.totalQuestions,
        answers: evaluation.answers,
        createdAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      }

      transaction.set(attemptRef, attemptData)
      if (progressSnapshot.exists()) {
        transaction.update(progressRef, progressUpdate)
      } else {
        transaction.set(progressRef, {
          ...progressUpdate,
          lastPracticeQuestionId: null,
          lastPracticedAt: null,
          createdAt: serverTimestamp(),
        })
      }

      for (const notificationEvent of createQuizProgressNotificationEvents({
        uid,
        lesson,
        attemptId,
        score: evaluation.score,
        existingProgress,
      })) {
        writeNotificationEventInTransaction(transaction, notificationEvent)
      }

      return {
        attempt: normalizeAttemptData(attemptId, attemptData),
        progress: {
          ...existingProgress,
          ...progressUpdate,
          id: lesson.id,
          bestScore: progressUpdate.bestScore,
          quizAttemptCount: progressUpdate.quizAttemptCount,
        },
        committed: true,
        idempotentReplay: false,
      }
    })
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getQuizAttempt(uid, attemptId) {
  if (!uid || !attemptId) return null

  try {
    return normalizeAttemptSnapshot(await getDoc(getUserQuizAttemptRef(uid, attemptId)))
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getUserQuizAttempts(uid, limitCount = 20) {
  if (!uid) return []

  try {
    const constraints = [orderBy('completedAt', 'desc')]
    if (limitCount) constraints.push(limitQuery(limitCount))

    const snapshot = await getDocs(query(getUserQuizAttemptsCollectionRef(uid), ...constraints))
    return snapshot.docs.map(normalizeAttemptSnapshot).filter(Boolean)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}
