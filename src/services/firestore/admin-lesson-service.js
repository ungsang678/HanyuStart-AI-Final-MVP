import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'

import {
  LEARNING_LEVELS,
  LEARNING_STATUSES,
  QUESTION_TYPES,
  QUESTION_USAGE,
} from '../../constants/learning'
import { firestoreDb } from '../firebase/firebase-app'
import {
  buildLessonDeleteInspection,
  deleteInspectionMessage,
} from './admin-topic-lesson-lifecycle'
import { COLLECTIONS } from './firestore-paths'
import { getLessonDeleteImageDependencies } from './image-usage-service'
import {
  normalizeDialogueSnapshot,
  normalizeLessonSnapshot,
  normalizePracticeQuestionSnapshot,
  normalizeSentencePatternSnapshot,
  normalizeVocabularySnapshot,
} from './learning-normalizers'
import {
  adminGetTopic,
  adminRecalculateTopicLessonCount,
} from './admin-topic-service'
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
  return collection(
    firestoreDb,
    COLLECTIONS.LESSONS,
    lessonId,
    subcollectionName,
  )
}

function createLessonLifecycleError(code, message, inspection = null) {
  const error = new Error(message)
  error.name = 'AdminLessonLifecycleError'
  error.code = code
  error.inspection = inspection
  error.isAdminLessonLifecycleError = true
  return error
}

function throwNormalizedLessonError(error) {
  if (error?.isAdminLessonLifecycleError) throw error

  const normalized = new Error(normalizeAdminLessonError(error))
  normalized.code = error?.code || 'admin_lesson_operation_failed'
  normalized.cause = error
  if (Array.isArray(error?.validationErrors)) {
    normalized.validationErrors = error.validationErrors
  }
  throw normalized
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

function normalizeQuestionComparableText(value) {
  return cleanString(value)
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('vi')
}

function hasDuplicateQuestionOptions(options) {
  const normalized = options.map(normalizeQuestionComparableText)
  return new Set(normalized).size !== normalized.length
}

function questionOptionsContainAnswer(options, answer) {
  const normalizedAnswer = normalizeQuestionComparableText(answer)
  return options.some((option) => normalizeQuestionComparableText(option) === normalizedAnswer)
}

function sameQuestionTokenMultiset(left, right) {
  const leftValues = left.map(normalizeQuestionComparableText).sort()
  const rightValues = right.map(normalizeQuestionComparableText).sort()
  return leftValues.length === rightValues.length
    && leftValues.every((value, index) => value === rightValues[index])
}

function lessonPayloadForWrite(payload, mode = 'create') {
  const titleVi = cleanString(payload.titleVi)
  const slug = createSlug(payload.slug || titleVi, 'lesson')
  const status = CONTENT_STATUS_VALUES.includes(payload.status)
    ? payload.status
    : LEARNING_STATUSES.DRAFT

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

export async function adminListLessons({
  status = 'all',
  topicId = 'all',
  includeArchived = true,
} = {}) {
  try {
    const snapshot = await getDocs(getLessonsCollectionRef())
    const lessons = snapshot.docs
      .map(normalizeLessonSnapshot)
      .filter((lesson) => includeArchived || lesson.contentStatus !== LEARNING_STATUSES.ARCHIVED)
      .filter((lesson) => status === 'all' || lesson.contentStatus === status)
      .filter((lesson) => topicId === 'all' || lesson.topicId === topicId)

    return sortBySortOrder(lessons)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminGetLesson(lessonId) {
  if (!lessonId) return null

  try {
    const snapshot = await getDoc(getAdminLessonRef(lessonId))
    return snapshot.exists() ? normalizeLessonSnapshot(snapshot) : null
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminCreateLesson(payload) {
  const validation = validateLessonPayload(payload)
  assertValidPayload(validation.errors, 'Bài học chưa hợp lệ.')

  try {
    const topic = await adminGetTopic(payload.topicId)
    if (!topic) {
      throw createLessonLifecycleError(
        'lesson_topic_not_found',
        'Không tìm thấy chủ đề của bài học.',
      )
    }
    if (topic.status === LEARNING_STATUSES.ARCHIVED) {
      throw createLessonLifecycleError(
        'lesson_topic_archived',
        'Không thể tạo bài học trong một chủ đề đã lưu trữ.',
      )
    }

    const writePayload = lessonPayloadForWrite(payload, 'create')
    const lessonId = payload.id || await createUniqueLessonId(writePayload.slug)
    await setDoc(getAdminLessonRef(lessonId), {
      id: lessonId,
      ...writePayload,
    })
    return adminGetLesson(lessonId)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminUpdateLesson(lessonId, payload) {
  if (!lessonId) throw new Error('Missing lesson id.')
  const validation = validateLessonPayload(payload)
  assertValidPayload(validation.errors, 'Bài học chưa hợp lệ.')

  try {
    const currentLesson = await adminGetLesson(lessonId)
    if (!currentLesson) {
      throw createLessonLifecycleError(
        'lesson_not_found',
        'Không tìm thấy bài học cần cập nhật.',
      )
    }

    if (cleanString(payload.topicId) !== cleanString(currentLesson.topicId)) {
      const targetTopic = await adminGetTopic(payload.topicId)
      if (!targetTopic) {
        throw createLessonLifecycleError(
          'lesson_topic_not_found',
          'Không tìm thấy chủ đề đích của bài học.',
        )
      }
      if (targetTopic.status === LEARNING_STATUSES.ARCHIVED) {
        throw createLessonLifecycleError(
          'lesson_topic_archived',
          'Không thể chuyển bài học vào một chủ đề đã lưu trữ.',
        )
      }
    }

    await updateDoc(
      getAdminLessonRef(lessonId),
      lessonPayloadForWrite(payload, 'update'),
    )
    return adminGetLesson(lessonId)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminArchiveLesson(lessonId) {
  try {
    await updateDoc(getAdminLessonRef(lessonId), {
      status: LEARNING_STATUSES.ARCHIVED,
      archivedAt: serverTimestamp(),
      ...updateTimestamp(),
    })
    return adminGetLesson(lessonId)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminUnarchiveLesson(lessonId) {
  try {
    const lesson = await adminGetLesson(lessonId)
    if (!lesson) {
      throw createLessonLifecycleError(
        'lesson_not_found',
        'Không tìm thấy bài học cần khôi phục.',
      )
    }

    const topic = await adminGetTopic(lesson.topicId)
    if (!topic || topic.status === LEARNING_STATUSES.ARCHIVED) {
      throw createLessonLifecycleError(
        'lesson_topic_unavailable',
        'Không thể khôi phục bài học vì chủ đề của bài học không tồn tại hoặc đã lưu trữ.',
      )
    }

    await updateDoc(getAdminLessonRef(lessonId), {
      status: LEARNING_STATUSES.DRAFT,
      archivedAt: null,
      ...updateTimestamp(),
    })
    return adminGetLesson(lessonId)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminPublishLesson(lessonId) {
  try {
    const validation = await adminValidateLessonForPublish(lessonId)
    if (!validation.valid) {
      const error = new Error('Bài học chưa đủ điều kiện xuất bản.')
      error.validationErrors = validation.errors
      throw error
    }

    await updateDoc(getAdminLessonRef(lessonId), {
      status: LEARNING_STATUSES.PUBLISHED,
      publishedAt: serverTimestamp(),
      archivedAt: null,
      ...updateTimestamp(),
    })
    return adminGetLesson(lessonId)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminUnpublishLesson(lessonId) {
  try {
    await updateDoc(getAdminLessonRef(lessonId), {
      status: LEARNING_STATUSES.DRAFT,
      ...updateTimestamp(),
    })
    return adminGetLesson(lessonId)
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

async function getSubcollectionCount(lessonId, subcollectionName) {
  const countSnapshot = await getCountFromServer(
    getAdminLessonSubcollectionRef(lessonId, subcollectionName),
  )
  return countSnapshot.data().count
}

export async function adminRecalculateLessonCounts(lessonId) {
  if (!lessonId) throw new Error('Missing lesson id.')

  try {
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

    return {
      vocabularyCount,
      patternCount,
      dialogueCount,
      questionCount,
    }
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

async function getSortedSubcollection(lessonId, subcollectionName, normalizer) {
  const snapshot = await getDocs(
    getAdminLessonSubcollectionRef(lessonId, subcollectionName),
  )
  return sortBySortOrder(snapshot.docs.map(normalizer))
}

export async function adminGetLessonContent(lessonId) {
  try {
    const lesson = await adminGetLesson(lessonId)
    if (!lesson) return null

    const [vocabularies, sentencePatterns, dialogues, practiceQuestions] = await Promise.all([
      getSortedSubcollection(
        lessonId,
        COLLECTIONS.VOCABULARIES,
        normalizeVocabularySnapshot,
      ),
      getSortedSubcollection(
        lessonId,
        COLLECTIONS.SENTENCE_PATTERNS,
        normalizeSentencePatternSnapshot,
      ),
      getSortedSubcollection(
        lessonId,
        COLLECTIONS.DIALOGUES,
        normalizeDialogueSnapshot,
      ),
      getSortedSubcollection(
        lessonId,
        COLLECTIONS.PRACTICE_QUESTIONS,
        normalizePracticeQuestionSnapshot,
      ),
    ])

    return {
      lesson,
      vocabularies,
      sentencePatterns,
      dialogues,
      practiceQuestions,
    }
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminValidateLessonForPublish(lessonId) {
  try {
    const content = await adminGetLessonContent(lessonId)
    const errors = []

    if (!content?.lesson) {
      return {
        valid: false,
        errors: ['Bài học không tồn tại.'],
      }
    }

    const {
      lesson,
      vocabularies,
      sentencePatterns,
      practiceQuestions,
    } = content
    const topic = await adminGetTopic(lesson.topicId)

    if (!topic) {
      errors.push('Chủ đề của bài học không tồn tại.')
    } else if (topic.status !== LEARNING_STATUSES.PUBLISHED) {
      errors.push('Chủ đề phải được xuất bản trước khi xuất bản bài học.')
    }

    if (!cleanString(lesson.titleVi)) errors.push('Thiếu tiêu đề tiếng Việt.')
    if (!cleanString(lesson.titleHanzi)) errors.push('Thiếu tiêu đề Hanzi.')
    if (!cleanString(lesson.pinyin)) errors.push('Thiếu pinyin.')
    if (!cleanString(lesson.summaryVi || lesson.descriptionVi)) {
      errors.push('Thiếu mô tả hoặc tóm tắt bài học.')
    }
    if (vocabularies.length < 3) errors.push('Cần ít nhất 3 từ vựng.')
    if (sentencePatterns.length < 1) errors.push('Cần ít nhất 1 mẫu câu.')
    if (practiceQuestions.length < 2) errors.push('Cần ít nhất 2 câu hỏi luyện tập.')
    if (!practiceQuestions.some((question) => question.usage.includes(QUESTION_USAGE.PRACTICE))) {
      errors.push('Cần ít nhất 1 câu hỏi dùng cho luyện tập.')
    }
    if (!practiceQuestions.some((question) => question.usage.includes(QUESTION_USAGE.QUIZ))) {
      errors.push('Cần ít nhất 1 câu hỏi dùng cho quiz.')
    }

    for (const question of practiceQuestions) {
      const questionName = question.promptVi || question.id
      const options = Array.isArray(question.options) ? question.options : []
      const usage = Array.isArray(question.usage) ? question.usage : []

      if (!Number.isInteger(Number(question.sortOrder)) || Number(question.sortOrder) <= 0) {
        errors.push(`Câu hỏi “${questionName}” cần thứ tự mặc định hợp lệ.`)
      }

      if (!Object.values(QUESTION_TYPES).includes(question.type)) {
        errors.push(`Câu hỏi “${questionName}” có loại câu hỏi không được hỗ trợ.`)
      }

      if (!cleanString(question.promptVi)) {
        errors.push(`Câu hỏi ${question.id} thiếu nội dung tiếng Việt.`)
      }

      if (!usage.some((item) => Object.values(QUESTION_USAGE).includes(item))) {
        errors.push(`Câu hỏi “${questionName}” chưa chọn phạm vi Luyện tập hoặc Quiz.`)
      }

      if (!cleanString(question.explanationVi)) {
        errors.push(`Câu hỏi “${questionName}” thiếu giải thích đáp án.`)
      }

      if ([QUESTION_TYPES.MULTIPLE_CHOICE, QUESTION_TYPES.LISTENING_CHOICE].includes(question.type)) {
        if (options.length < 2) {
          errors.push(`Câu hỏi “${questionName}” cần ít nhất 2 lựa chọn.`)
        }
        if (hasDuplicateQuestionOptions(options)) {
          errors.push(`Câu hỏi “${questionName}” có lựa chọn bị trùng.`)
        }
        if (!cleanString(question.correctAnswer)) {
          errors.push(`Câu hỏi “${questionName}” thiếu đáp án đúng.`)
        } else if (!questionOptionsContainAnswer(options, question.correctAnswer)) {
          errors.push(`Đáp án đúng của câu hỏi “${questionName}” không nằm trong danh sách lựa chọn.`)
        }
      }

      if (question.type === QUESTION_TYPES.LISTENING_CHOICE && !cleanString(question.promptHanzi)) {
        errors.push(`Câu hỏi nghe “${questionName}” thiếu nội dung chữ Hán để phát âm.`)
      }

      if (question.type === QUESTION_TYPES.FILL_BLANK && !cleanString(question.correctAnswer)) {
        errors.push(`Câu điền trống “${questionName}” thiếu đáp án đúng.`)
      }

      if (question.type === QUESTION_TYPES.SENTENCE_ORDER) {
        const correctAnswer = Array.isArray(question.correctAnswer) ? question.correctAnswer : []
        if (options.length < 2 || correctAnswer.length < 2) {
          errors.push(`Câu sắp xếp “${questionName}” cần ít nhất 2 thành phần.`)
        } else if (!sameQuestionTokenMultiset(options, correctAnswer)) {
          errors.push(`Câu sắp xếp “${questionName}” có thành phần không khớp đáp án chuẩn.`)
        }
      }
    }

    for (const item of [...vocabularies, ...sentencePatterns]) {
      if (item.sortOrder == null) {
        errors.push(`${item.id} thiếu sortOrder.`)
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    }
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

/**
 * FIX P0 - safe lesson hard-delete:
 * Chỉ dùng aggregate count nên không tải toàn bộ nội dung con. Bài học có ảnh
 * runtime hoặc bất kỳ subcollection nào còn dữ liệu đều bị chặn bằng lỗi nghiệp vụ.
 */
export async function adminGetLessonDeleteInspection(lessonId) {
  if (!lessonId) return buildLessonDeleteInspection({ lesson: null })

  try {
    const lesson = await adminGetLesson(lessonId)
    if (!lesson) return buildLessonDeleteInspection({ lesson: null })

    const [
      vocabularies,
      sentencePatterns,
      dialogues,
      practiceQuestions,
    ] = await Promise.all([
      getSubcollectionCount(lessonId, COLLECTIONS.VOCABULARIES),
      getSubcollectionCount(lessonId, COLLECTIONS.SENTENCE_PATTERNS),
      getSubcollectionCount(lessonId, COLLECTIONS.DIALOGUES),
      getSubcollectionCount(lessonId, COLLECTIONS.PRACTICE_QUESTIONS),
    ])

    return buildLessonDeleteInspection({
      lesson,
      counts: {
        vocabularies,
        sentencePatterns,
        dialogues,
        practiceQuestions,
      },
      imageDependencies: getLessonDeleteImageDependencies(lesson),
    })
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminDeleteLesson(lessonId) {
  if (!lessonId) throw createLessonLifecycleError(
    'missing_lesson_id',
    'Thiếu mã bài học cần xóa.',
  )

  try {
    const inspection = await adminGetLessonDeleteInspection(lessonId)

    if (!inspection.canDelete) {
      throw createLessonLifecycleError(
        inspection.blockers[0]?.code || 'lesson_delete_blocked',
        deleteInspectionMessage(inspection, 'Không thể xóa bài học này.'),
        inspection,
      )
    }

    await deleteDoc(getAdminLessonRef(lessonId))

    let topicLessonCount = null
    if (inspection.topicId) {
      try {
        topicLessonCount = await adminRecalculateTopicLessonCount(
          inspection.topicId,
        )
      } catch (error) {
        // Delete đã commit. Recount là best-effort và không được biến kết quả
        // thành lỗi giả; store vẫn cập nhật bộ đếm local ngay lập tức.
        console.warn('[AdminLessonService] Topic lessonCount recount failed', {
          code: error?.code || null,
          message: error?.message || null,
          topicId: inspection.topicId,
        })
      }
    }

    return {
      id: lessonId,
      deleted: true,
      topicId: inspection.topicId,
      topicLessonCount,
      inspection,
    }
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export async function adminDuplicateLesson(lessonId) {
  try {
    const content = await adminGetLessonContent(lessonId)
    if (!content?.lesson) {
      throw createLessonLifecycleError(
        'lesson_not_found',
        'Bài học không tồn tại.',
      )
    }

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
  } catch (error) {
    throwNormalizedLessonError(error)
  }
}

export function normalizeAdminLessonError(error) {
  return normalizeAdminError(error, 'Không thể xử lý bài học lúc này.')
}
