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

const CHOICE_TYPES = new Set([
  QUESTION_TYPES.MULTIPLE_CHOICE,
  QUESTION_TYPES.LISTENING_CHOICE,
])

function getQuestionRef(lessonId, questionId) {
  return doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.PRACTICE_QUESTIONS), questionId)
}

function normalizeComparableText(value) {
  return cleanString(value)
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('vi')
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

function normalizeUsage(value, { fallbackToPractice = true } = {}) {
  const source = Array.isArray(value) ? value : [value]
  const usage = source.filter((item) => Object.values(QUESTION_USAGE).includes(item))
  const uniqueUsage = Array.from(new Set(usage))

  if (uniqueUsage.length || !fallbackToPractice) return uniqueUsage
  return [QUESTION_USAGE.PRACTICE]
}

function normalizeCorrectAnswer(payload) {
  if (payload.type === QUESTION_TYPES.SENTENCE_ORDER) {
    return normalizeOptions(payload.correctAnswer)
  }

  if (Array.isArray(payload.correctAnswer)) {
    return payload.correctAnswer.map(cleanString).filter(Boolean)
  }

  return cleanString(payload.correctAnswer)
}

function sameNormalizedMultiset(left, right) {
  const leftValues = left.map(normalizeComparableText).sort()
  const rightValues = right.map(normalizeComparableText).sort()

  return leftValues.length === rightValues.length
    && leftValues.every((value, index) => value === rightValues[index])
}

function hasDuplicateOptions(options) {
  const normalized = options.map(normalizeComparableText)
  return new Set(normalized).size !== normalized.length
}

function normalizedOptionIncludes(options, correctAnswer) {
  const expected = normalizeComparableText(correctAnswer)
  return options.some((option) => normalizeComparableText(option) === expected)
}

function resolveCanonicalChoiceAnswer(options, correctAnswer) {
  const expected = normalizeComparableText(correctAnswer)
  return options.find((option) => normalizeComparableText(option) === expected)
    || cleanString(correctAnswer)
}

function normalizedSortOrder(value) {
  const nextValue = Math.trunc(toNumber(value))
  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : 0
}

function questionPayloadForWrite(lessonId, payload, mode = 'create') {
  const promptHanzi = cleanString(payload.promptHanzi)
  const type = Object.values(QUESTION_TYPES).includes(payload.type)
    ? payload.type
    : QUESTION_TYPES.MULTIPLE_CHOICE

  const options = CHOICE_TYPES.has(type) || type === QUESTION_TYPES.SENTENCE_ORDER
    ? normalizeOptions(payload.options)
    : []
  const normalizedAnswer = normalizeCorrectAnswer({ ...payload, type })
  const correctAnswer = CHOICE_TYPES.has(type)
    ? resolveCanonicalChoiceAnswer(options, normalizedAnswer)
    : normalizedAnswer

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
    options,
    correctAnswer,
    explanationVi: cleanString(payload.explanationVi),
    sortOrder: normalizedSortOrder(payload.sortOrder),
    imageSource: normalizeImageSourceForWrite(payload.imageSource, payload.promptVi || promptHanzi),
    audioSource: payload.audioSource || createBrowserTtsAudioSource(promptHanzi),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validatePracticeQuestionPayload(payload = {}) {
  const type = payload.type || QUESTION_TYPES.MULTIPLE_CHOICE
  const options = normalizeOptions(payload.options)
  const correctAnswer = normalizeCorrectAnswer({ ...payload, type })
  const usage = normalizeUsage(payload.usage, { fallbackToPractice: false })
  const errors = []

  if (!Object.values(QUESTION_TYPES).includes(type)) {
    errors.push('Loại câu hỏi không hợp lệ.')
  }

  if (!Object.values(QUESTION_SKILL_TYPES).includes(payload.skillType)) {
    errors.push('Kỹ năng của câu hỏi không hợp lệ.')
  }

  if (usage.length === 0) {
    errors.push('Hãy chọn ít nhất một phạm vi sử dụng: Luyện tập hoặc Quiz.')
  }

  if (!cleanString(payload.promptVi)) {
    errors.push('Câu hỏi tiếng Việt không được để trống.')
  }

  if (CHOICE_TYPES.has(type)) {
    if (options.length < 2) {
      errors.push('Câu hỏi lựa chọn cần ít nhất hai đáp án.')
    }

    if (hasDuplicateOptions(options)) {
      errors.push('Các lựa chọn không được trùng nhau.')
    }

    if (!cleanString(correctAnswer)) {
      errors.push('Hãy chọn đáp án đúng.')
    } else if (!normalizedOptionIncludes(options, correctAnswer)) {
      errors.push('Đáp án đúng phải nằm trong danh sách lựa chọn.')
    }
  }

  if (type === QUESTION_TYPES.LISTENING_CHOICE && !cleanString(payload.promptHanzi)) {
    errors.push('Câu hỏi nghe cần có nội dung chữ Hán để phát âm.')
  }

  if (type === QUESTION_TYPES.FILL_BLANK && !cleanString(correctAnswer)) {
    errors.push('Đáp án cho câu điền vào chỗ trống không được để trống.')
  }

  if (type === QUESTION_TYPES.SENTENCE_ORDER) {
    if (options.length < 2) {
      errors.push('Câu sắp xếp cần ít nhất hai thành phần.')
    }

    if (!Array.isArray(correctAnswer) || correctAnswer.length < 2) {
      errors.push('Câu sắp xếp cần một thứ tự đáp án đầy đủ.')
    } else if (!sameNormalizedMultiset(options, correctAnswer)) {
      errors.push('Các thành phần và thứ tự đáp án phải chứa cùng một tập từ.')
    }
  }

  if (!cleanString(payload.explanationVi)) {
    errors.push('Giải thích đáp án không được để trống.')
  }

  const sortOrder = normalizedSortOrder(payload.sortOrder)
  if (payload.sortOrder != null && payload.sortOrder !== '' && sortOrder === 0) {
    errors.push('Thứ tự mặc định phải là số nguyên lớn hơn không.')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export async function adminListPracticeQuestions(lessonId) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.PRACTICE_QUESTIONS))
  return sortBySortOrder(snapshot.docs.map(normalizePracticeQuestionSnapshot))
}

async function resolveCreateSortOrder(lessonId, requestedSortOrder) {
  const normalized = normalizedSortOrder(requestedSortOrder)
  if (normalized > 0) return normalized

  const questions = await adminListPracticeQuestions(lessonId)
  return questions.reduce(
    (maximum, question) => Math.max(maximum, normalizedSortOrder(question.sortOrder)),
    0,
  ) + 1
}

export async function adminCreatePracticeQuestion(lessonId, payload) {
  const validation = validatePracticeQuestionPayload(payload)
  assertValidPayload(validation.errors, 'Câu hỏi chưa hợp lệ.')

  const ref = doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.PRACTICE_QUESTIONS))
  const sortOrder = await resolveCreateSortOrder(lessonId, payload.sortOrder)

  await setDoc(ref, {
    id: ref.id,
    ...questionPayloadForWrite(lessonId, { ...payload, sortOrder }, 'create'),
  })

  await adminRecalculateLessonCounts(lessonId)
  return { id: ref.id }
}

export async function adminUpdatePracticeQuestion(lessonId, questionId, payload) {
  const validation = validatePracticeQuestionPayload(payload)
  assertValidPayload(validation.errors, 'Câu hỏi chưa hợp lệ.')

  await updateDoc(
    getQuestionRef(lessonId, questionId),
    questionPayloadForWrite(lessonId, payload, 'update'),
  )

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
    sortOrder: normalizedSortOrder(item.sortOrder),
    ...updateTimestamp(),
  })))

  return adminListPracticeQuestions(lessonId)
}
