import { deleteDoc, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore'

import { QUESTION_SKILL_TYPES, QUESTION_TYPES, QUESTION_USAGE } from '../../constants/learning'
import { COLLECTIONS } from './firestore-paths'
import { normalizePracticeQuestionSnapshot } from './learning-normalizers'
import {
  assertValidPayload,
  cleanString,
  createBrowserTtsAudioSource,
  createTimestamps,
  normalizeImageSourceForWrite,
  sortBySortOrder,
  toNumber,
  updateTimestamp,
} from './admin-content-utils'
import {
  adminRecalculateLessonCounts,
  getAdminLessonSubcollectionRef,
} from './admin-lesson-service'

function getQuestionRef(lessonId, questionId) {
  return doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.PRACTICE_QUESTIONS), questionId)
}

function normalizeOptions(value) {
  if (Array.isArray(value)) return value.map(cleanString).filter(Boolean)
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map(cleanString)
      .filter(Boolean)
  }
  return []
}

function normalizeUsage(value) {
  const source = Array.isArray(value) ? value : [value]
  const usage = source.filter((item) => Object.values(QUESTION_USAGE).includes(item))
  return usage.length ? Array.from(new Set(usage)) : [QUESTION_USAGE.PRACTICE]
}

function normalizeCorrectAnswer(payload) {
  if (payload.type === QUESTION_TYPES.SENTENCE_ORDER) {
    return normalizeOptions(payload.correctAnswer)
  }

  if (Array.isArray(payload.correctAnswer)) return payload.correctAnswer.map(cleanString).filter(Boolean)
  return cleanString(payload.correctAnswer)
}

function questionPayloadForWrite(lessonId, payload, mode = 'create') {
  const promptHanzi = cleanString(payload.promptHanzi)
  const type = Object.values(QUESTION_TYPES).includes(payload.type) ? payload.type : QUESTION_TYPES.MULTIPLE_CHOICE

  return {
    lessonId,
    type,
    skillType: Object.values(QUESTION_SKILL_TYPES).includes(payload.skillType)
      ? payload.skillType
      : QUESTION_SKILL_TYPES.VOCABULARY,
    usage: normalizeUsage(payload.usage),
    promptVi: cleanString(payload.promptVi),
    promptHanzi,
    promptPinyin: cleanString(payload.promptPinyin),
    options: normalizeOptions(payload.options),
    correctAnswer: normalizeCorrectAnswer({ ...payload, type }),
    explanationVi: cleanString(payload.explanationVi),
    sortOrder: toNumber(payload.sortOrder),
    imageSource: normalizeImageSourceForWrite(payload.imageSource, payload.promptVi || promptHanzi),
    audioSource: payload.audioSource || createBrowserTtsAudioSource(promptHanzi),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validatePracticeQuestionPayload(payload = {}) {
  const type = payload.type || QUESTION_TYPES.MULTIPLE_CHOICE
  const options = normalizeOptions(payload.options)
  const correctAnswer = normalizeCorrectAnswer({ ...payload, type })
  const usage = normalizeUsage(payload.usage)
  const errors = []

  if (!Object.values(QUESTION_TYPES).includes(type)) errors.push('type is invalid.')
  if (!Object.values(QUESTION_SKILL_TYPES).includes(payload.skillType)) errors.push('skillType is invalid.')
  if (!usage.some((item) => Object.values(QUESTION_USAGE).includes(item))) errors.push('usage is required.')
  if (!cleanString(payload.promptVi)) errors.push('promptVi is required.')

  if ([QUESTION_TYPES.MULTIPLE_CHOICE, QUESTION_TYPES.LISTENING_CHOICE].includes(type)) {
    if (options.length < 2) errors.push('options needs at least 2 items.')
    if (!options.includes(correctAnswer)) errors.push('correctAnswer must exist in options.')
  }

  if (type === QUESTION_TYPES.FILL_BLANK && !correctAnswer) errors.push('correctAnswer is required.')
  if (type === QUESTION_TYPES.SENTENCE_ORDER && (!Array.isArray(correctAnswer) || correctAnswer.length === 0)) {
    errors.push('correctAnswer must be an ordered array.')
  }

  if (!cleanString(payload.explanationVi)) errors.push('explanationVi is required.')

  return { valid: errors.length === 0, errors }
}

export async function adminListPracticeQuestions(lessonId) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.PRACTICE_QUESTIONS))
  return sortBySortOrder(snapshot.docs.map(normalizePracticeQuestionSnapshot))
}

export async function adminCreatePracticeQuestion(lessonId, payload) {
  const validation = validatePracticeQuestionPayload(payload)
  assertValidPayload(validation.errors, 'Question chua hop le.')
  const ref = doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.PRACTICE_QUESTIONS))
  await setDoc(ref, {
    id: ref.id,
    ...questionPayloadForWrite(lessonId, payload, 'create'),
  })
  await adminRecalculateLessonCounts(lessonId)
  return { id: ref.id }
}

export async function adminUpdatePracticeQuestion(lessonId, questionId, payload) {
  const validation = validatePracticeQuestionPayload(payload)
  assertValidPayload(validation.errors, 'Question chua hop le.')
  await updateDoc(getQuestionRef(lessonId, questionId), questionPayloadForWrite(lessonId, payload, 'update'))
  await adminRecalculateLessonCounts(lessonId)
  return { id: questionId }
}

export async function adminDeletePracticeQuestion(lessonId, questionId) {
  await deleteDoc(getQuestionRef(lessonId, questionId))
  await adminRecalculateLessonCounts(lessonId)
  return { id: questionId, deleted: true }
}

export async function adminReorderPracticeQuestions(lessonId, orders) {
  await Promise.all(orders.map((item) => updateDoc(getQuestionRef(lessonId, item.id), {
    sortOrder: toNumber(item.sortOrder),
    ...updateTimestamp(),
  })))
  return adminListPracticeQuestions(lessonId)
}
