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

import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import { normalizeLearningError } from './learning-normalizers'
import { derivePracticeMastery } from '../learning/practice-rotation-service'
import { getPracticeProgressPercent } from '../learning/learning-progress-policy-service'

export const PROGRESS_STATUSES = {
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
}

function toIsoString(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

function normalizeProgressData(id, data = {}) {
  return {
    ...data,
    id,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    lastPracticedAt: toIsoString(data.lastPracticedAt),
    lastQuizCompletedAt: toIsoString(data.lastQuizCompletedAt),
    lastStudiedAt: toIsoString(data.lastStudiedAt),
    progressPercent: Number(data.progressPercent || 0),
    practiceAnsweredCount: Number(data.practiceAnsweredCount || 0),
    practiceCorrectCount: Number(data.practiceCorrectCount || 0),
    quizAttemptCount: Number(data.quizAttemptCount || 0),
    bestScore: Number(data.bestScore || 0),
    lastScore: data.lastScore == null ? null : Number(data.lastScore),
  }
}

export function normalizeProgressSnapshot(snapshot) {
  if (!snapshot?.exists?.()) return null
  return normalizeProgressData(snapshot.id, snapshot.data())
}

export function getUserProgressCollectionRef(uid) {
  return collection(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.PROGRESS)
}

export function getUserLessonProgressRef(uid, lessonId) {
  return doc(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.PROGRESS, lessonId)
}

function getLessonMetadata(lesson = {}, lessonId) {
  return {
    lessonId: lesson.id || lessonId,
    lessonTitle: lesson.titleVi || '',
    topicId: lesson.topicId || '',
  }
}

export async function getUserLessonProgress(uid, lessonId) {
  if (!uid || !lessonId) return null

  try {
    return normalizeProgressSnapshot(await getDoc(getUserLessonProgressRef(uid, lessonId)))
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getUserProgress(uid) {
  if (!uid) return []

  try {
    const snapshot = await getDocs(getUserProgressCollectionRef(uid))
    return snapshot.docs
      .map(normalizeProgressSnapshot)
      .filter(Boolean)
      .sort((left, right) => (right.lastStudiedAt || '').localeCompare(left.lastStudiedAt || ''))
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

function normalizePracticeAttemptData(id, data = {}) {
  return {
    ...data,
    id,
    isCorrect: Boolean(data.isCorrect),
    attemptNumber: Number(data.attemptNumber || 0),
    responseTimeMs: Number(data.responseTimeMs || 0),
    attemptedAt: toIsoString(data.attemptedAt),
    createdAt: toIsoString(data.createdAt),
  }
}

function normalizePracticeMasteryData(id, data = {}) {
  return {
    ...data,
    id,
    totalAttempts: Number(data.totalAttempts || 0),
    correctAttempts: Number(data.correctAttempts || 0),
    incorrectAttempts: Number(data.incorrectAttempts || 0),
    consecutiveCorrect: Number(data.consecutiveCorrect || 0),
    nextReviewAt: toIsoString(data.nextReviewAt),
    lastCorrectAt: toIsoString(data.lastCorrectAt),
    lastIncorrectAt: toIsoString(data.lastIncorrectAt),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  }
}

function practiceMasteryId(lessonId, questionId) {
  return String(lessonId + '__' + questionId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 220)
}

function stablePracticeHash(value = '') {
  let result = 2166136261
  for (const character of String(value)) {
    result ^= character.charCodeAt(0)
    result = Math.imul(result, 16777619)
  }
  return (result >>> 0).toString(36)
}

function canonicalPracticeIdPart(value, maxLength = 120) {
  const raw = String(value || '').normalize('NFKC').trim()
  if (!raw) return ''
  const encoded = encodeURIComponent(raw).replace(/%/g, '').replace(/[^A-Za-z0-9_-]/g, '_')
  return encoded.slice(0, maxLength) + '_' + stablePracticeHash(raw)
}

export function createPracticeAttemptId({ sessionId, questionId, attemptNumber }) {
  const safeSessionId = canonicalPracticeIdPart(sessionId)
  const safeQuestionId = canonicalPracticeIdPart(questionId)
  const safeAttemptNumber = Math.floor(Number(attemptNumber || 0))
  if (!safeSessionId || !safeQuestionId || safeAttemptNumber < 1) {
    throw new Error('Practice submission identity is incomplete.')
  }
  return ['practice', safeSessionId, safeQuestionId, safeAttemptNumber].join('__')
}

function serializePracticeAnswer(selectedAnswer) {
  if (selectedAnswer == null) return null
  if (typeof selectedAnswer === 'string') return selectedAnswer.slice(0, 500)
  try {
    return JSON.stringify(selectedAnswer).slice(0, 500)
  } catch {
    return String(selectedAnswer).slice(0, 500)
  }
}

function isSamePracticeSubmission(existing = {}, expected = {}) {
  return existing.uid === expected.uid
    && existing.lessonId === expected.lessonId
    && existing.questionId === expected.questionId
    && existing.questionType === expected.questionType
    && existing.isCorrect === expected.isCorrect
    && existing.selectedAnswer === expected.selectedAnswer
    && existing.sessionId === expected.sessionId
    && Number(existing.attemptNumber || 0) === Number(expected.attemptNumber || 0)
}

function getUserPracticeAttemptsCollectionRef(uid) {
  return collection(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.PRACTICE_ATTEMPTS)
}

function getUserPracticeMasteryCollectionRef(uid) {
  return collection(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.PRACTICE_MASTERY)
}

function getUserPracticeMasteryRef(uid, lessonId, questionId) {
  return doc(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.PRACTICE_MASTERY, practiceMasteryId(lessonId, questionId))
}

export async function getUserPracticeAttempts(uid, limitCount = 80) {
  if (!uid) return []
  try {
    const constraints = [orderBy('attemptedAt', 'desc')]
    if (limitCount) constraints.push(limitQuery(limitCount))
    const snapshot = await getDocs(query(getUserPracticeAttemptsCollectionRef(uid), ...constraints))
    return snapshot.docs.map((item) => normalizePracticeAttemptData(item.id, item.data()))
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getUserPracticeMastery(uid, lessonId = '') {
  if (!uid) return []
  try {
    const snapshot = await getDocs(getUserPracticeMasteryCollectionRef(uid))
    return snapshot.docs
      .map((item) => normalizePracticeMasteryData(item.id, item.data()))
      .filter((item) => !lessonId || item.lessonId === lessonId)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function recordPracticeAttempt({
  uid,
  lesson,
  lessonId,
  questionId,
  questionType = 'multiple_choice',
  selectedAnswer = null,
  isCorrect,
  totalPracticeQuestions,
  sessionId = null,
  attemptNumber = 0,
  responseTimeMs = 0,
}) {
  const resolvedLessonId = lesson?.id || lessonId
  if (!uid || !resolvedLessonId || !questionId || typeof isCorrect !== 'boolean') {
    throw new Error('Missing practice attempt data.')
  }

  const resolvedSessionId = String(sessionId || '').trim()
  const resolvedAttemptNumber = Math.floor(Number(attemptNumber || 0))
  const attemptId = createPracticeAttemptId({
    sessionId: resolvedSessionId,
    questionId,
    attemptNumber: resolvedAttemptNumber,
  })
  const serializedAnswer = serializePracticeAnswer(selectedAnswer)

  try {
    return await runTransaction(firestoreDb, async (transaction) => {
      const attemptRef = doc(getUserPracticeAttemptsCollectionRef(uid), attemptId)
      const masteryRef = getUserPracticeMasteryRef(uid, resolvedLessonId, questionId)
      const progressRef = getUserLessonProgressRef(uid, resolvedLessonId)
      const [attemptSnapshot, masterySnapshot, progressSnapshot] = await Promise.all([
        transaction.get(attemptRef),
        transaction.get(masteryRef),
        transaction.get(progressRef),
      ])
      const existingMastery = masterySnapshot.exists() ? masterySnapshot.data() : {}
      const existingProgress = progressSnapshot.exists() ? progressSnapshot.data() : {}
      const submissionIdentity = {
        uid,
        lessonId: resolvedLessonId,
        questionId: String(questionId),
        questionType: String(questionType || 'multiple_choice'),
        isCorrect,
        selectedAnswer: serializedAnswer,
        sessionId: resolvedSessionId,
        attemptNumber: resolvedAttemptNumber,
      }

      if (attemptSnapshot.exists()) {
        const persistedAttempt = attemptSnapshot.data()
        if (!isSamePracticeSubmission(persistedAttempt, submissionIdentity)) {
          throw new Error('Practice submission identity conflict.')
        }
        if (!masterySnapshot.exists() || !progressSnapshot.exists()) {
          throw new Error('Practice submission integrity check failed.')
        }
        return {
          attemptId,
          lessonId: resolvedLessonId,
          questionId: String(questionId),
          sessionId: resolvedSessionId,
          committed: true,
          idempotentReplay: true,
          masteryUpdated: false,
          progressUpdated: false,
          attempt: normalizePracticeAttemptData(attemptSnapshot.id, persistedAttempt),
          mastery: normalizePracticeMasteryData(masterySnapshot.id, masterySnapshot.data()),
          progress: normalizeProgressSnapshot(progressSnapshot),
        }
      }

      const derivedMastery = derivePracticeMastery(existingMastery, { isCorrect, now: new Date() })
      const firstAttemptForQuestion = !masterySnapshot.exists()
      const firstCorrectForQuestion = isCorrect && Number(existingMastery.correctAttempts || 0) === 0
      const practiceAnsweredCount = Number(existingProgress.practiceAnsweredCount || 0) + (firstAttemptForQuestion ? 1 : 0)
      const practiceCorrectCount = Number(existingProgress.practiceCorrectCount || 0) + (firstCorrectForQuestion ? 1 : 0)
      const progressPercent = Math.max(
        Number(existingProgress.progressPercent || 0),
        getPracticeProgressPercent(practiceAnsweredCount, totalPracticeQuestions),
      )
      const status = existingProgress.status === PROGRESS_STATUSES.COMPLETED
        ? PROGRESS_STATUSES.COMPLETED
        : PROGRESS_STATUSES.IN_PROGRESS
      const progressUpdate = {
        ...getLessonMetadata(lesson, resolvedLessonId),
        status,
        progressPercent,
        practiceAnsweredCount,
        practiceCorrectCount,
        quizAttemptCount: Number(existingProgress.quizAttemptCount || 0),
        bestScore: Number(existingProgress.bestScore || 0),
        lastScore: existingProgress.lastScore == null ? null : Number(existingProgress.lastScore),
        lastQuizAttemptId: existingProgress.lastQuizAttemptId || null,
        lastQuizCompletedAt: existingProgress.lastQuizCompletedAt || null,
        lastPracticeQuestionId: String(questionId),
        lastPracticedAt: serverTimestamp(),
        lastStudiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }
      const attemptData = {
        id: attemptId,
        ...submissionIdentity,
        responseTimeMs: Math.max(0, Math.min(Number(responseTimeMs || 0), 600000)),
        sourceVersion: 'phase2c',
        createdAt: serverTimestamp(),
        attemptedAt: serverTimestamp(),
      }
      const masteryData = {
        uid,
        lessonId: resolvedLessonId,
        questionId: String(questionId),
        questionType: String(questionType || 'multiple_choice'),
        ...derivedMastery,
        nextReviewAt: derivedMastery.nextReviewAt,
        lastCorrectAt: isCorrect ? serverTimestamp() : (existingMastery.lastCorrectAt || null),
        lastIncorrectAt: isCorrect ? (existingMastery.lastIncorrectAt || null) : serverTimestamp(),
        lastAttemptId: attemptId,
        createdAt: masterySnapshot.exists() ? existingMastery.createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }

      transaction.set(attemptRef, attemptData)
      if (masterySnapshot.exists()) transaction.update(masteryRef, masteryData)
      else transaction.set(masteryRef, masteryData)
      if (progressSnapshot.exists()) transaction.update(progressRef, progressUpdate)
      else transaction.set(progressRef, { uid, ...progressUpdate, createdAt: serverTimestamp() })

      return {
        attemptId,
        lessonId: resolvedLessonId,
        questionId: String(questionId),
        sessionId: resolvedSessionId,
        committed: true,
        idempotentReplay: false,
        masteryUpdated: true,
        progressUpdated: true,
        attempt: normalizePracticeAttemptData(attemptId, attemptData),
        mastery: normalizePracticeMasteryData(masteryRef.id, masteryData),
        progress: normalizeProgressData(resolvedLessonId, { uid, ...existingProgress, ...progressUpdate }),
      }
    })
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function recordPracticeProgress(payload) {
  const result = await recordPracticeAttempt(payload)
  return result.progress
}

export const __test__ = { createPracticeAttemptId, practiceMasteryId, serializePracticeAnswer }
