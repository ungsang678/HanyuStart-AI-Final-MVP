import { z } from 'zod'

import { ASSETS } from '../../constants/assets'
import { LEARNING_STATUSES, QUESTION_USAGE } from '../../constants/learning'

const learningImageSchema = z.object({
  type: z.enum(['static', 'rtdb', 'none']).optional(),
  path: z.string().optional(),
  staticPath: z.string().optional(),
  imageId: z.string().optional(),
  variant: z.string().optional(),
  fallbackPath: z.string().optional(),
  alt: z.string().optional(),
}).passthrough().optional()

const topicSchema = z.object({
  id: z.string().optional(),
  slug: z.string().optional(),
  titleVi: z.string().optional(),
  descriptionVi: z.string().optional(),
  status: z.string().optional(),
  sortOrder: z.number().optional(),
  lessonCount: z.number().optional(),
  iconSource: learningImageSchema,
}).passthrough()

const lessonSchema = z.object({
  id: z.string().optional(),
  topicId: z.string().optional(),
  titleVi: z.string().optional(),
  titleHanzi: z.string().optional(),
  pinyin: z.string().optional(),
  summaryVi: z.string().optional(),
  descriptionVi: z.string().optional(),
  status: z.string().optional(),
  sortOrder: z.number().optional(),
  estimatedMinutes: z.number().optional(),
  coverImageSource: learningImageSchema,
}).passthrough()

function readSnapshotData(docSnap, schema) {
  const data = docSnap?.data?.() || {}
  const parsed = schema.safeParse(data)
  return parsed.success ? parsed.data : data
}

function toIsoString(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

function normalizeArray(value) {
  return Array.isArray(value) ? value : []
}

export function normalizeImageSource(source, alt = '') {
  const safeSource = source || {}
  const allowedTypes = ['static', 'rtdb', 'none']
  const type = allowedTypes.includes(safeSource.type) ? safeSource.type : 'none'
  const fallbackPath = safeSource.fallbackPath || ASSETS.placeholders.image

  if (type === 'static') {
    return {
      type: 'static',
      staticPath: safeSource.staticPath || safeSource.path || fallbackPath,
      fallbackPath,
      alt: safeSource.alt || alt,
    }
  }

  if (type === 'rtdb' && safeSource.imageId) {
    return {
      type: 'rtdb',
      imageId: safeSource.imageId,
      variant: safeSource.variant || 'card',
      fallbackPath,
      alt: safeSource.alt || alt,
    }
  }

  return {
    type: 'none',
    fallbackPath,
    alt: safeSource.alt || alt,
  }
}

function normalizeBase(data, fallbackId) {
  return {
    // Firestore document paths are canonical. A stale or user-controlled `id`
    // field must never redirect learner writes to a different question.
    id: fallbackId || data.id,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    publishedAt: toIsoString(data.publishedAt),
  }
}

export function normalizeTopicSnapshot(docSnap) {
  const data = readSnapshotData(docSnap, topicSchema)
  const base = normalizeBase(data, docSnap.id)
  const titleVi = data.titleVi || data.label || base.id

  return {
    ...data,
    ...base,
    titleVi,
    label: titleVi,
    slug: data.slug || base.id,
    descriptionVi: data.descriptionVi || '',
    level: data.level || 'beginner',
    status: data.status || LEARNING_STATUSES.DRAFT,
    sortOrder: Number(data.sortOrder || 0),
    lessonCount: Number(data.lessonCount || 0),
    iconSource: normalizeImageSource(data.iconSource, titleVi),
    icon: normalizeImageSource(data.iconSource, titleVi).staticPath || ASSETS.icons.learning.topic,
  }
}

export function normalizeLessonSnapshot(docSnap) {
  const data = readSnapshotData(docSnap, lessonSchema)
  const base = normalizeBase(data, docSnap.id)
  const titleVi = data.titleVi || base.id
  const estimatedMinutes = Number(data.estimatedMinutes || data.durationMinutes || 0)

  return {
    ...data,
    ...base,
    titleVi,
    slug: data.slug || base.id,
    titleHanzi: data.titleHanzi || '',
    pinyin: data.pinyin || '',
    descriptionVi: data.descriptionVi || data.summaryVi || '',
    summaryVi: data.summaryVi || data.descriptionVi || '',
    level: data.level || 'beginner',
    contentStatus: data.status || LEARNING_STATUSES.DRAFT,
    status: data.learningStatus || data.status || LEARNING_STATUSES.DRAFT,
    sortOrder: Number(data.sortOrder || 0),
    estimatedMinutes,
    durationMinutes: estimatedMinutes,
    progressPercent: Number(data.progressPercent || 0),
    vocabularyCount: Number(data.vocabularyCount || 0),
    patternCount: Number(data.patternCount || 0),
    dialogueCount: Number(data.dialogueCount || 0),
    questionCount: Number(data.questionCount || 0),
    tags: normalizeArray(data.tags),
    objectives: normalizeArray(data.objectives),
    coverImageSource: normalizeImageSource(data.coverImageSource, titleVi),
  }
}

export function normalizeVocabularySnapshot(docSnap) {
  const data = docSnap.data() || {}
  const examples = normalizeArray(data.examples)
  const firstExample = examples[0] || {}
  const displayText = data.displayText || (data.pinyin ? `${data.hanzi || ''} [${data.pinyin}]` : data.hanzi || '')

  return {
    ...data,
    ...normalizeBase(data, docSnap.id),
    hanzi: data.hanzi || '',
    pinyin: data.pinyin || '',
    meaningVi: data.meaningVi || '',
    displayText,
    wordType: data.wordType || '',
    sortOrder: Number(data.sortOrder || 0),
    examples,
    exampleHanzi: data.exampleHanzi || firstExample.hanzi || '',
    examplePinyin: data.examplePinyin || firstExample.pinyin || '',
    exampleMeaningVi: data.exampleMeaningVi || firstExample.meaningVi || '',
    imageSource: data.imageSource ? normalizeImageSource(data.imageSource, data.meaningVi || data.hanzi) : null,
  }
}

export function normalizeSentencePatternSnapshot(docSnap) {
  const data = docSnap.data() || {}
  const displayText = data.displayText || (data.patternPinyin ? `${data.patternHanzi || ''} [${data.patternPinyin}]` : data.patternHanzi || '')

  return {
    ...data,
    ...normalizeBase(data, docSnap.id),
    patternHanzi: data.patternHanzi || '',
    patternPinyin: data.patternPinyin || '',
    meaningVi: data.meaningVi || '',
    displayText,
    explanationVi: data.explanationVi || '',
    examples: normalizeArray(data.examples),
    sortOrder: Number(data.sortOrder || 0),
  }
}

export function normalizeDialogueSnapshot(docSnap) {
  const data = docSnap.data() || {}
  const lineDisplayText = data.lineDisplayText || (data.linePinyin ? `${data.lineHanzi || ''} [${data.linePinyin}]` : data.lineHanzi || '')

  return {
    ...data,
    ...normalizeBase(data, docSnap.id),
    speaker: data.speaker || 'A',
    speakerLabelVi: data.speakerLabelVi || data.speaker || 'A',
    lineHanzi: data.lineHanzi || '',
    linePinyin: data.linePinyin || '',
    lineDisplayText,
    lineMeaningVi: data.lineMeaningVi || '',
    sortOrder: Number(data.sortOrder || 0),
  }
}

export function normalizePracticeQuestionSnapshot(docSnap) {
  const data = docSnap.data() || {}
  const usage = normalizeArray(data.usage)
  const promptDisplayText = data.promptDisplayText || (data.promptPinyin ? `${data.promptHanzi || ''} [${data.promptPinyin}]` : data.promptHanzi || '')

  return {
    ...data,
    ...normalizeBase(data, docSnap.id),
    type: data.type || 'multiple_choice',
    skillType: data.skillType || 'vocabulary',
    usage: usage.length ? usage : [QUESTION_USAGE.PRACTICE],
    promptVi: data.promptVi || '',
    promptHanzi: data.promptHanzi || '',
    promptPinyin: data.promptPinyin || '',
    promptDisplayText,
    options: normalizeArray(data.options),
    correctAnswer: Array.isArray(data.correctAnswer) ? data.correctAnswer : data.correctAnswer || '',
    explanationVi: data.explanationVi || '',
    sortOrder: Number(data.sortOrder || 0),
    imageSource: data.imageSource ? normalizeImageSource(data.imageSource, data.promptVi) : null,
  }
}

export function normalizeLearningError(error) {
  if (error?.code === 'permission-denied') {
    return 'Không thể đọc dữ liệu học tập. Cần kiểm tra Firestore Rules.'
  }

  if (error?.code === 'not-found') {
    return 'Không tìm thấy bài học hoặc bài học chưa được publish.'
  }

  if (error?.code === 'unavailable' || error?.code === 'auth/network-request-failed') {
    return 'Không thể tải dữ liệu. Vui lòng thử lại.'
  }

  return error?.message || 'Không thể tải dữ liệu học tập. Vui lòng thử lại.'
}
