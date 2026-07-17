// src/constants/admin-labels.js

/**
 * Centralized Vietnamese labels/formatters for Admin UI.
 *
 * Keep this file dependency-free:
 * - no Firebase imports
 * - no Vue imports
 * - no runtime side effects
 *
 * Reason:
 * - can be reused by services, stores, views and components
 * - small and tree-shake friendly
 * - avoids repeating label mapping in multiple files
 */

export const AI_ACTION_LABELS = Object.freeze({
  explain_vocabulary: 'Giải thích từ vựng',
  create_short_dialogue: 'Tạo hội thoại ngắn',
  explain_pattern: 'Giải thích mẫu câu',
  correct_simple_sentence: 'Sửa câu đơn giản',
  explain_quiz_answer: 'Giải thích đáp án quiz',
  suggest_review_plan: 'Gợi ý ôn tập',
  general_learning_help: 'Hỗ trợ học tập',
})

export const AI_ACTION_ACTIVITY_TITLES = Object.freeze({
  explain_vocabulary: 'Hanyu Panda đã giải thích từ vựng',
  create_short_dialogue: 'Hanyu Panda đã tạo hội thoại ngắn',
  explain_pattern: 'Hanyu Panda đã giải thích mẫu câu',
  correct_simple_sentence: 'Hanyu Panda đã hỗ trợ sửa câu đơn giản',
  explain_quiz_answer: 'Hanyu Panda đã giải thích đáp án quiz',
  suggest_review_plan: 'Hanyu Panda đã gợi ý ôn tập',
  general_learning_help: 'Hanyu Panda đã hỗ trợ học tập',
})

export const LESSON_STATUS_LABELS = Object.freeze({
  published: 'Đã xuất bản',
  draft: 'Bản nháp',
  archived: 'Đã lưu trữ',
  active: 'Đang hoạt động',
  inactive: 'Ngừng hoạt động',
})

export const USER_ROLE_LABELS = Object.freeze({
  admin: 'Quản trị viên',
  user: 'Học viên',
  learner: 'Học viên',
})

export const USER_STATUS_LABELS = Object.freeze({
  active: 'Đang hoạt động',
  blocked: 'Bị chặn',
  inactive: 'Ngừng hoạt động',
  pending: 'Đang chờ',
})

export const EMAIL_STATUS_LABELS = Object.freeze({
  verified: 'Đã xác minh',
  unverified: 'Chưa xác minh',
})

export const DASHBOARD_ERROR_LABELS = Object.freeze({
  users: 'Người dùng',
  topics: 'Chủ đề',
  lessons: 'Bài học',
  lessonStatuses: 'Trạng thái bài học',
  publishedLessons: 'Bài học đã xuất bản',
  draftLessons: 'Bài học nháp',
  archivedLessons: 'Bài học đã lưu trữ',
  quizAttempts: 'Lượt làm quiz',
  quizAttemptRows: 'Phân bố điểm quiz',
  progress: 'Tiến độ học tập',
  aiUsage: 'Giám sát Hanyu Panda',
  aiDailyUsage: 'Yêu cầu Hanyu Panda hôm nay',
  aiUsageLogs: 'Nhật ký Hanyu Panda',
  runtimeImages: 'Ảnh runtime',
  notifications: 'Thông báo',
})

export const NOTIFICATION_TYPE_LABELS = Object.freeze({
  topic_published: 'Chủ đề đã xuất bản',
  topic_created: 'Chủ đề nháp đã được tạo',
  topic_updated: 'Chủ đề đã được cập nhật',
  topic_archived: 'Chủ đề đã được lưu trữ',

  lesson_published: 'Bài học đã xuất bản',
  lesson_created: 'Bài học nháp đã được tạo',
  lesson_updated: 'Bài học đã được cập nhật',
  lesson_archived: 'Bài học đã được lưu trữ',
  lesson_completed: 'Bài học đã hoàn thành',
  quiz_personal_best: 'Kỷ lục Quiz mới',
  panda_daily_recommendation: 'Gợi ý học hôm nay',

  ai_response: 'Hanyu Panda đã trả lời',
  ai_error: 'Hanyu Panda có cảnh báo',

  image_uploaded: 'Đã tải ảnh mới',
  image_updated: 'Ảnh đã được cập nhật',
  avatar_updated: 'Đã cập nhật ảnh đại diện',

  user_blocked: 'Tài khoản bị giới hạn',
  user_unblocked: 'Tài khoản đã được mở lại',
  user_activated: 'Tài khoản đã được mở lại',

  system: 'Thông báo hệ thống',
})

export const NOTIFICATION_ACTION_LABELS = Object.freeze({
  markRead: 'Đánh dấu đã đọc',
  markAllRead: 'Đánh dấu tất cả đã đọc',
  delete: 'Xóa thông báo',
  all: 'Tất cả',
  unread: 'Chưa đọc',
})

const DEFAULT_AI_ACTION_LABEL = 'Hỗ trợ học tập'
const DEFAULT_ACTIVITY_TITLE = 'Hanyu Panda đã hỗ trợ học tập'
const DEFAULT_LESSON_STATUS_LABEL = 'Không rõ trạng thái'
const DEFAULT_USER_ROLE_LABEL = 'Không rõ vai trò'
const DEFAULT_USER_STATUS_LABEL = 'Không rõ trạng thái'
const DEFAULT_DASHBOARD_SOURCE_LABEL = 'Nguồn dữ liệu'
const DEFAULT_NOTIFICATION_TITLE = 'Thông báo hệ thống'

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
})

const DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
})

const NUMBER_FORMATTER = new Intl.NumberFormat('vi-VN')

function normalizeKey(value) {
  return String(value || '').trim()
}

function hasOwn(map, key) {
  return Object.prototype.hasOwnProperty.call(map, key)
}

function toDate(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value?.toDate === 'function') {
    const date = value.toDate()
    return Number.isNaN(date?.getTime?.()) ? null : date
  }

  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  if (typeof value === 'string') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  if (typeof value === 'object' && typeof value.seconds === 'number') {
    const date = new Date(value.seconds * 1000)
    return Number.isNaN(date.getTime()) ? null : date
  }

  return null
}

export function getAiActionLabel(action) {
  const key = normalizeKey(action)
  return hasOwn(AI_ACTION_LABELS, key) ? AI_ACTION_LABELS[key] : DEFAULT_AI_ACTION_LABEL
}

export function getAiActivityTitle(action, status = 'success', source = '') {
  const normalizedStatus = normalizeKey(status)
  const normalizedSource = normalizeKey(source)

  if (normalizedStatus === 'error' || normalizedStatus === 'timeout' || normalizedStatus === 'rate_limited' || normalizedStatus === 'offline') {
    return 'Hanyu Panda có lỗi hệ thống'
  }

  if (normalizedStatus === 'rejected') {
    return 'AI bổ sung bị từ chối bởi kiểm định'
  }

  if (normalizedStatus === 'fallback' || normalizedSource === 'safe_fallback') {
    return 'Hanyu Panda đã trả câu trả lời giới hạn'
  }

  if (normalizedSource === 'official_firestore') return 'Tra cứu · Dữ liệu chính thức'
  if (normalizedSource === 'cloudflare_workers_ai') return 'Tra cứu · AI bổ sung'
  if (normalizedSource === 'pending_draft') return 'Tra cứu · Draft chờ duyệt'

  const key = normalizeKey(action)
  return hasOwn(AI_ACTION_ACTIVITY_TITLES, key)
    ? AI_ACTION_ACTIVITY_TITLES[key]
    : DEFAULT_ACTIVITY_TITLE
}

export function getLessonStatusLabel(status) {
  const key = normalizeKey(status)
  return hasOwn(LESSON_STATUS_LABELS, key)
    ? LESSON_STATUS_LABELS[key]
    : DEFAULT_LESSON_STATUS_LABEL
}

export function getUserRoleLabel(role) {
  const key = normalizeKey(role)
  return hasOwn(USER_ROLE_LABELS, key) ? USER_ROLE_LABELS[key] : DEFAULT_USER_ROLE_LABEL
}

export function getUserStatusLabel(status) {
  const key = normalizeKey(status)
  return hasOwn(USER_STATUS_LABELS, key)
    ? USER_STATUS_LABELS[key]
    : DEFAULT_USER_STATUS_LABEL
}

export function getEmailStatusLabel(isVerified) {
  return isVerified ? EMAIL_STATUS_LABELS.verified : EMAIL_STATUS_LABELS.unverified
}

export function getDashboardSourceLabel(source) {
  const key = normalizeKey(source)
  return hasOwn(DASHBOARD_ERROR_LABELS, key)
    ? DASHBOARD_ERROR_LABELS[key]
    : key || DEFAULT_DASHBOARD_SOURCE_LABEL
}

export function getNotificationTypeLabel(type) {
  const key = normalizeKey(type)
  return hasOwn(NOTIFICATION_TYPE_LABELS, key)
    ? NOTIFICATION_TYPE_LABELS[key]
    : DEFAULT_NOTIFICATION_TITLE
}

function getNotificationType(notification = {}) {
  return normalizeKey(notification.type || notification.eventType || notification.kind)
}

function getNotificationEntityTitle(notification = {}) {
  return String(
    notification.entityTitle ||
      notification.topicTitle ||
      notification.lessonTitle ||
      notification.imageTitle ||
      notification.titleVi ||
      ''
  ).trim()
}

function isShortEntityText(text) {
  const normalized = String(text || '').trim()

  if (!normalized) return false
  if (/[.!?。！？]$/.test(normalized)) return false
  if (normalized.length > 80) return false

  return true
}

function buildNotificationMessageByType(type, entityTitle = '') {
  if (type === 'topic_published') {
    return entityTitle
      ? `Chủ đề “${entityTitle}” đã được xuất bản.`
      : 'Một chủ đề đã được xuất bản.'
  }

  if (type === 'topic_created') {
    return entityTitle
      ? `Chủ đề “${entityTitle}” đã được tạo ở trạng thái bản nháp.`
      : 'Một chủ đề nháp đã được tạo.'
  }

  if (type === 'topic_updated') {
    return entityTitle
      ? `Chủ đề “${entityTitle}” đã được cập nhật.`
      : 'Một chủ đề đã được cập nhật.'
  }

  if (type === 'lesson_published') {
    return entityTitle
      ? `Bài học “${entityTitle}” đã được xuất bản.`
      : 'Một bài học đã được xuất bản.'
  }

  if (type === 'lesson_created') {
    return entityTitle
      ? `Bài học “${entityTitle}” đã được tạo ở trạng thái bản nháp.`
      : 'Một bài học nháp đã được tạo.'
  }

  if (type === 'lesson_updated') {
    return entityTitle
      ? `Bài học “${entityTitle}” đã được cập nhật.`
      : 'Một bài học đã được cập nhật.'
  }

  if (type === 'lesson_completed') {
    return entityTitle
      ? `Bạn đã hoàn thành bài học “${entityTitle}”.`
      : 'Bạn đã hoàn thành một bài học.'
  }

  if (type === 'quiz_personal_best') {
    return entityTitle
      ? `Bạn vừa đạt điểm Quiz tốt nhất cho “${entityTitle}”.`
      : 'Bạn vừa đạt điểm Quiz tốt nhất mới.'
  }

  if (type === 'panda_daily_recommendation') {
    return entityTitle
      ? `Hanyu Panda gợi ý bạn ôn “${entityTitle}” hôm nay.`
      : 'Hanyu Panda đã tạo gợi ý học hôm nay.'
  }

  return ''
}

export function getNotificationTitle(notification = {}) {
  const type = getNotificationType(notification)
  const explicitTitle = String(notification.title || '').trim()

  if (hasOwn(NOTIFICATION_TYPE_LABELS, type)) {
    return NOTIFICATION_TYPE_LABELS[type]
  }

  if (explicitTitle) {
    return normalizeNotificationText(explicitTitle)
  }

  return DEFAULT_NOTIFICATION_TITLE
}

export function getNotificationMessage(notification = {}) {
  const message = String(notification.message || notification.body || notification.description || '').trim()
  const type = getNotificationType(notification)
  const explicitEntityTitle = getNotificationEntityTitle(notification)
  const inferredEntityTitle = explicitEntityTitle || (isShortEntityText(message) ? message : '')
  const typedMessage = buildNotificationMessageByType(type, inferredEntityTitle)

  if (typedMessage) {
    return typedMessage
  }

  if (message) {
    return normalizeNotificationText(message)
  }

  return ''
}

export function normalizeNotificationText(text) {
  return String(text || '')
    .replace(/\bChu de\s+publish(?:ed)?\b/gi, 'Chủ đề đã xuất bản')
    .replace(/\bChủ đề\s+publish(?:ed)?\b/gi, 'Chủ đề đã xuất bản')
    .replace(/\bBai hoc\s+publish(?:ed)?\b/gi, 'Bài học đã xuất bản')
    .replace(/\bBài học\s+publish(?:ed)?\b/gi, 'Bài học đã xuất bản')
    .replace(/\bThong bao\b/gi, 'Thông báo')
    .replace(/\bDanh dau tat ca da doc\b/gi, 'Đánh dấu tất cả đã đọc')
    .replace(/\bChua doc\b/gi, 'Chưa đọc')
    .replace(/\bTat ca\b/gi, 'Tất cả')
    .replace(/\bpublished\b/gi, 'đã xuất bản')
    .replace(/\bpublish\b/gi, 'xuất bản')
    .replace(/\bdraft\b/gi, 'bản nháp')
    .trim()
}

export function formatAdminDateTime(value) {
  const date = toDate(value)
  return date ? DATE_TIME_FORMATTER.format(date) : ''
}

export function formatAdminDate(value) {
  const date = toDate(value)
  return date ? DATE_FORMATTER.format(date) : ''
}

export function formatAdminDateTimeMeta(value) {
  const date = toDate(value)
  if (!date) return ''

  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')

  return `${hours}:${minutes} · ${day}/${month}`
}

export function normalizeDashboardStatus(status, hasData = true) {
  const key = normalizeKey(status)

  if (key === 'permissionDenied' || key === 'permission-denied') return 'permissionDenied'
  if (key === 'indexRequired' || key === 'failed-precondition') return 'indexRequired'
  if (key === 'error') return 'error'
  if (!hasData) return 'empty'

  return 'success'
}

export function formatCount(value) {
  const numberValue = Number(value || 0)

  if (!Number.isFinite(numberValue)) {
    return '0'
  }

  return NUMBER_FORMATTER.format(numberValue)
}

export function getSafeCount(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : 0
}
