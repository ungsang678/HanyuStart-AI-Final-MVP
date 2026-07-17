import { LEARNING_STATUSES } from '../../constants/learning.js'

function normalizeCount(value) {
  const count = Number(value)
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
}

function normalizeDependencies(value) {
  return Array.isArray(value) ? value.filter(Boolean) : []
}

export function getTopicLifecycleStatus(topic = {}) {
  return String(topic?.status || LEARNING_STATUSES.DRAFT).trim()
}

export function getLessonLifecycleStatus(lesson = {}) {
  return String(
    lesson?.contentStatus
    || lesson?.status
    || LEARNING_STATUSES.DRAFT,
  ).trim()
}

export function isPublishedTopic(topic) {
  return getTopicLifecycleStatus(topic) === LEARNING_STATUSES.PUBLISHED
}

export function isPublishedLesson(lesson) {
  return getLessonLifecycleStatus(lesson) === LEARNING_STATUSES.PUBLISHED
}

export function isArchivedTopic(topic) {
  return getTopicLifecycleStatus(topic) === LEARNING_STATUSES.ARCHIVED
}

export function isArchivedLesson(lesson) {
  return getLessonLifecycleStatus(lesson) === LEARNING_STATUSES.ARCHIVED
}

/**
 * FIX P0 - publish target isolation:
 * Selector xuất bản chỉ nhận dữ liệu đã published. Hàm thuần này giúp UI,
 * service và test dùng chung một contract, tránh lặp điều kiện status ở nhiều nơi.
 */
export function filterPublishedTopics(topics = []) {
  return (Array.isArray(topics) ? topics : []).filter(isPublishedTopic)
}

export function filterPublishedLessons(lessons = []) {
  return (Array.isArray(lessons) ? lessons : []).filter(isPublishedLesson)
}

function blocker(code, message, count = 1, details = null) {
  return {
    code,
    message,
    count: normalizeCount(count) || 1,
    details,
  }
}

export function buildTopicDeleteInspection({
  topic = null,
  lessonCount = 0,
  imageDependencies = [],
} = {}) {
  const blockers = []
  const normalizedLessonCount = normalizeCount(lessonCount)
  const normalizedImageDependencies = normalizeDependencies(imageDependencies)

  if (!topic?.id) {
    blockers.push(blocker(
      'topic_not_found',
      'Không tìm thấy chủ đề cần xóa.',
    ))
  } else if (!isArchivedTopic(topic)) {
    blockers.push(blocker(
      'topic_not_archived',
      'Chủ đề phải được chuyển sang Đã lưu trữ trước khi xóa vĩnh viễn.',
    ))
  }

  if (normalizedLessonCount > 0) {
    blockers.push(blocker(
      'topic_has_lessons',
      `Không thể xóa chủ đề vì vẫn còn ${normalizedLessonCount} bài học thuộc chủ đề này.`,
      normalizedLessonCount,
    ))
  }

  if (normalizedImageDependencies.length > 0) {
    blockers.push(blocker(
      'topic_has_image_reference',
      'Không thể xóa chủ đề vì chủ đề vẫn đang tham chiếu ảnh runtime. Hãy gỡ ảnh trong màn hình Sửa trước.',
      normalizedImageDependencies.length,
      normalizedImageDependencies,
    ))
  }

  return {
    entityType: 'topic',
    entityId: topic?.id || null,
    status: getTopicLifecycleStatus(topic || {}),
    canDelete: Boolean(topic?.id) && blockers.length === 0,
    lessonCount: normalizedLessonCount,
    imageDependencies: normalizedImageDependencies,
    blockers,
  }
}

export function buildLessonDeleteInspection({
  lesson = null,
  counts = {},
  imageDependencies = [],
} = {}) {
  const normalizedCounts = {
    vocabularies: normalizeCount(counts?.vocabularies),
    sentencePatterns: normalizeCount(counts?.sentencePatterns),
    dialogues: normalizeCount(counts?.dialogues),
    practiceQuestions: normalizeCount(counts?.practiceQuestions),
  }
  const normalizedImageDependencies = normalizeDependencies(imageDependencies)
  const blockers = []

  if (!lesson?.id) {
    blockers.push(blocker(
      'lesson_not_found',
      'Không tìm thấy bài học cần xóa.',
    ))
  } else if (!isArchivedLesson(lesson)) {
    blockers.push(blocker(
      'lesson_not_archived',
      'Bài học phải được chuyển sang Đã lưu trữ trước khi xóa vĩnh viễn.',
    ))
  }

  const dependentLabels = [
    ['vocabularies', 'từ vựng'],
    ['sentencePatterns', 'mẫu câu'],
    ['dialogues', 'hội thoại'],
    ['practiceQuestions', 'câu hỏi'],
  ]
    .filter(([key]) => normalizedCounts[key] > 0)
    .map(([key, label]) => `${normalizedCounts[key]} ${label}`)

  if (dependentLabels.length > 0) {
    blockers.push(blocker(
      'lesson_has_content',
      `Không thể xóa bài học vì vẫn còn ${dependentLabels.join(', ')}.`,
      Object.values(normalizedCounts).reduce((sum, value) => sum + value, 0),
      normalizedCounts,
    ))
  }

  if (normalizedImageDependencies.length > 0) {
    blockers.push(blocker(
      'lesson_has_image_reference',
      'Không thể xóa bài học vì bài học vẫn đang tham chiếu ảnh runtime. Hãy gỡ ảnh bìa trong màn hình Sửa trước.',
      normalizedImageDependencies.length,
      normalizedImageDependencies,
    ))
  }

  return {
    entityType: 'lesson',
    entityId: lesson?.id || null,
    topicId: lesson?.topicId || null,
    status: getLessonLifecycleStatus(lesson || {}),
    canDelete: Boolean(lesson?.id) && blockers.length === 0,
    counts: normalizedCounts,
    imageDependencies: normalizedImageDependencies,
    blockers,
  }
}

export function deleteInspectionMessage(inspection, fallback = 'Không thể xóa bản ghi này.') {
  const messages = (inspection?.blockers || [])
    .map((item) => String(item?.message || '').trim())
    .filter(Boolean)

  return messages.length ? messages.join(' ') : fallback
}
