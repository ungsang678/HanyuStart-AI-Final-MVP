import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'

import { LEARNING_LEVELS, LEARNING_STATUSES, QUESTION_USAGE } from '../../constants/learning'
import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import {
  normalizeDialogueSnapshot,
  normalizeLessonSnapshot,
  normalizePracticeQuestionSnapshot,
  normalizeSentencePatternSnapshot,
  normalizeVocabularySnapshot,
} from './learning-normalizers'
import { adminGetTopic } from './admin-topic-service'
import {
  assertValidPayload,
  cleanString,
  CONTENT_STATUS_VALUES,
  createSlug,
  createTimestamps,
  normalizeAdminError,
  normalizeImageSourceForWrite,
  sortBySortOrder,
  toNumber,
  updateTimestamp,
} from './admin-content-utils'

function getLessonsCollectionRef() {
  return collection(firestoreDb, COLLECTIONS.LESSONS)
}

export function getAdminLessonRef(lessonId) {
  return doc(firestoreDb, COLLECTIONS.LESSONS, lessonId)
}

export function getAdminLessonSubcollectionRef(lessonId, subcollectionName) {
  return collection(firestoreDb, COLLECTIONS.LESSONS, lessonId, subcollectionName)
}

async function createUniqueLessonId(slug) {
  const baseId = `lesson-${slug}`
  const existing = await getDoc(getAdminLessonRef(baseId))
  return existing.exists() ? `${baseId}-${Date.now()}` : baseId
}

function normalizeStringArray(value) {
  if (Array.isArray(value)) return value.map(cleanString).filter(Boolean)
  if (typeof value === 'string') {
    return value
      .split(/\r?\n|,/)
      .map(cleanString)
      .filter(Boolean)
  }
  return []
}

function lessonPayloadForWrite(payload, mode = 'create') {
  const titleVi = cleanString(payload.titleVi)
  const slug = createSlug(payload.slug || titleVi, 'lesson')
  const status = CONTENT_STATUS_VALUES.includes(payload.status) ? payload.status : LEARNING_STATUSES.DRAFT

  return {
    topicId: cleanString(payload.topicId),
    slug,
    titleVi,
    titleHanzi: cleanString(payload.titleHanzi),
    pinyin: cleanString(payload.pinyin),
    descriptionVi: cleanString(payload.descriptionVi),
    summaryVi: cleanString(payload.summaryVi),
    level: cleanString(payload.level) || LEARNING_LEVELS.BEGINNER,
    status,
    sortOrder: toNumber(payload.sortOrder),
    estimatedMinutes: toNumber(payload.estimatedMinutes),
    vocabularyCount: toNumber(payload.vocabularyCount),
    patternCount: toNumber(payload.patternCount),
    dialogueCount: toNumber(payload.dialogueCount),
    questionCount: toNumber(payload.questionCount),
    coverImageSource: normalizeImageSourceForWrite(payload.coverImageSource, titleVi),
    tags: normalizeStringArray(payload.tags),
    objectives: normalizeStringArray(payload.objectives),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validateLessonPayload(payload = {}) {
  const errors = []
  if (!cleanString(payload.topicId)) errors.push('topicId is required.')
  if (!cleanString(payload.titleVi)) errors.push('titleVi is required.')
  if (payload.status && !CONTENT_STATUS_VALUES.includes(payload.status)) errors.push('status is invalid.')
  return {
    valid: errors.length === 0,
    errors,
  }
}

export async function adminListLessons({ status = 'all', topicId = 'all', includeArchived = true } = {}) {
  try {
    const snapshot = await getDocs(getLessonsCollectionRef())
    const lessons = snapshot.docs
      .map(normalizeLessonSnapshot)
      .filter((lesson) => includeArchived || lesson.contentStatus !== LEARNING_STATUSES.ARCHIVED)
      .filter((lesson) => status === 'all' || lesson.contentStatus === status)
      .filter((lesson) => topicId === 'all' || lesson.topicId === topicId)

    return sortBySortOrder(lessons)
  } catch (error) {
    throw new Error(normalizeAdminLessonError(error))
  }
}

export async function adminGetLesson(lessonId) {
  if (!lessonId) return null

  try {
    const snapshot = await getDoc(getAdminLessonRef(lessonId))
    return snapshot.exists() ? normalizeLessonSnapshot(snapshot) : null
  } catch (error) {
    throw new Error(normalizeAdminLessonError(error))
  }
}

export async function adminCreateLesson(payload) {
  const validation = validateLessonPayload(payload)
  assertValidPayload(validation.errors, 'Lesson chua hop le.')

  try {
    const writePayload = lessonPayloadForWrite(payload, 'create')
    const lessonId = payload.id || await createUniqueLessonId(writePayload.slug)
    await setDoc(getAdminLessonRef(lessonId), {
      id: lessonId,
      ...writePayload,
    })
    return adminGetLesson(lessonId)
  } catch (error) {
    throw new Error(normalizeAdminLessonError(error))
  }
}

export async function adminUpdateLesson(lessonId, payload) {
  if (!lessonId) throw new Error('Missing lesson id.')
  const validation = validateLessonPayload(payload)
  assertValidPayload(validation.errors, 'Lesson chua hop le.')

  try {
    await updateDoc(getAdminLessonRef(lessonId), lessonPayloadForWrite(payload, 'update'))
    return adminGetLesson(lessonId)
  } catch (error) {
    throw new Error(normalizeAdminLessonError(error))
  }
}

export async function adminArchiveLesson(lessonId) {
  await updateDoc(getAdminLessonRef(lessonId), {
    status: LEARNING_STATUSES.ARCHIVED,
    archivedAt: serverTimestamp(),
    ...updateTimestamp(),
  })
  return adminGetLesson(lessonId)
}

export async function adminUnarchiveLesson(lessonId) {
  await updateDoc(getAdminLessonRef(lessonId), {
    status: LEARNING_STATUSES.DRAFT,
    archivedAt: null,
    ...updateTimestamp(),
  })
  return adminGetLesson(lessonId)
}

export async function adminPublishLesson(lessonId) {
  const validation = await adminValidateLessonForPublish(lessonId)
  if (!validation.valid) {
    const error = new Error('Lesson chua du dieu kien publish.')
    error.validationErrors = validation.errors
    throw error
  }

  await updateDoc(getAdminLessonRef(lessonId), {
    status: LEARNING_STATUSES.PUBLISHED,
    publishedAt: serverTimestamp(),
    ...updateTimestamp(),
  })
  return adminGetLesson(lessonId)
}

export async function adminUnpublishLesson(lessonId) {
  await updateDoc(getAdminLessonRef(lessonId), {
    status: LEARNING_STATUSES.DRAFT,
    ...updateTimestamp(),
  })
  return adminGetLesson(lessonId)
}

async function getSubcollectionCount(lessonId, subcollectionName) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, subcollectionName))
  return snapshot.size
}

export async function adminRecalculateLessonCounts(lessonId) {
  if (!lessonId) throw new Error('Missing lesson id.')

  const [vocabularyCount, patternCount, dialogueCount, questionCount] = await Promise.all([
    getSubcollectionCount(lessonId, COLLECTIONS.VOCABULARIES),
    getSubcollectionCount(lessonId, COLLECTIONS.SENTENCE_PATTERNS),
    getSubcollectionCount(lessonId, COLLECTIONS.DIALOGUES),
    getSubcollectionCount(lessonId, COLLECTIONS.PRACTICE_QUESTIONS),
  ])

  await updateDoc(getAdminLessonRef(lessonId), {
    vocabularyCount,
    patternCount,
    dialogueCount,
    questionCount,
    ...updateTimestamp(),
  })

  return { vocabularyCount, patternCount, dialogueCount, questionCount }
}

async function getSortedSubcollection(lessonId, subcollectionName, normalizer) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, subcollectionName))
  return sortBySortOrder(snapshot.docs.map(normalizer))
}

export async function adminGetLessonContent(lessonId) {
  const lesson = await adminGetLesson(lessonId)
  if (!lesson) return null

  const [vocabularies, sentencePatterns, dialogues, practiceQuestions] = await Promise.all([
    getSortedSubcollection(lessonId, COLLECTIONS.VOCABULARIES, normalizeVocabularySnapshot),
    getSortedSubcollection(lessonId, COLLECTIONS.SENTENCE_PATTERNS, normalizeSentencePatternSnapshot),
    getSortedSubcollection(lessonId, COLLECTIONS.DIALOGUES, normalizeDialogueSnapshot),
    getSortedSubcollection(lessonId, COLLECTIONS.PRACTICE_QUESTIONS, normalizePracticeQuestionSnapshot),
  ])

  return {
    lesson,
    vocabularies,
    sentencePatterns,
    dialogues,
    practiceQuestions,
  }
}

export async function adminValidateLessonForPublish(lessonId) {
  const content = await adminGetLessonContent(lessonId)
  const errors = []

  if (!content?.lesson) {
    return {
      valid: false,
      errors: ['Lesson does not exist.'],
    }
  }

  const { lesson, vocabularies, sentencePatterns, practiceQuestions } = content
  const topic = await adminGetTopic(lesson.topicId)

  if (!topic) errors.push('Topic does not exist.')
  if (!cleanString(lesson.titleVi)) errors.push('titleVi is required.')
  if (!cleanString(lesson.titleHanzi)) errors.push('titleHanzi is required.')
  if (!cleanString(lesson.pinyin)) errors.push('pinyin is required.')
  if (!cleanString(lesson.summaryVi || lesson.descriptionVi)) errors.push('summaryVi or descriptionVi is required.')
  if (vocabularies.length < 3) errors.push('At least 3 vocabularies are required.')
  if (sentencePatterns.length < 1) errors.push('At least 1 sentence pattern is required.')
  if (practiceQuestions.length < 2) errors.push('At least 2 practice questions are required.')
  if (!practiceQuestions.some((question) => question.usage.includes(QUESTION_USAGE.PRACTICE))) {
    errors.push('At least 1 question must include practice usage.')
  }
  if (!practiceQuestions.some((question) => question.usage.includes(QUESTION_USAGE.QUIZ))) {
    errors.push('At least 1 question must include quiz usage.')
  }

  for (const question of practiceQuestions) {
    if (question.sortOrder == null) errors.push(`Question ${question.id} is missing sortOrder.`)
    if (['multiple_choice', 'listening_choice'].includes(question.type)) {
      if (!Array.isArray(question.options) || question.options.length < 2) {
        errors.push(`Question ${question.id} needs at least 2 options.`)
      }
      if (!question.correctAnswer) errors.push(`Question ${question.id} needs correctAnswer.`)
    }
  }

  for (const item of [...vocabularies, ...sentencePatterns]) {
    if (item.sortOrder == null) errors.push(`${item.id} is missing sortOrder.`)
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export async function adminDuplicateLesson(lessonId) {
  const content = await adminGetLessonContent(lessonId)
  if (!content?.lesson) throw new Error('Lesson does not exist.')

  const source = content.lesson
  return adminCreateLesson({
    ...source,
    id: '',
    slug: `${source.slug || source.id}-copy`,
    titleVi: `${source.titleVi} copy`,
    status: LEARNING_STATUSES.DRAFT,
    publishedAt: null,
    archivedAt: null,
  })
}

export function normalizeAdminLessonError(error) {
  return normalizeAdminError(error, 'Khong the xu ly lesson luc nay.')
}
