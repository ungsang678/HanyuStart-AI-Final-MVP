import { serverTimestamp } from 'firebase/firestore'

import { ASSETS } from '../../constants/assets'
import { LEARNING_STATUSES } from '../../constants/learning'

export const CONTENT_STATUS_VALUES = [
  LEARNING_STATUSES.DRAFT,
  LEARNING_STATUSES.PUBLISHED,
  LEARNING_STATUSES.ARCHIVED,
]

export function cleanString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function toNumber(value, fallback = 0) {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : fallback
}

export function sortBySortOrder(items) {
  return [...items].sort((left, right) => {
    const sortDiff = toNumber(left.sortOrder) - toNumber(right.sortOrder)
    if (sortDiff !== 0) return sortDiff
    return (left.titleVi || left.hanzi || left.patternHanzi || left.lineHanzi || '').localeCompare(
      right.titleVi || right.hanzi || right.patternHanzi || right.lineHanzi || '',
    )
  })
}

export function toIsoString(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

export function createSlug(value, fallback = 'item') {
  const base = cleanString(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return base || fallback
}

export function classifyAdminQueryError(
  error,
  fallbackMessage = 'Không thể xử lý dữ liệu quản trị lúc này.',
) {
  const code = String(error?.code || '').toLowerCase()
  const detail = `${code} ${error?.name || ''} ${error?.message || ''}`

  if (code === 'permission-denied' || /permission[-_ ]denied/i.test(detail)) {
    return {
      kind: 'permission_denied',
      message: 'Tài khoản hiện tại không có quyền đọc hoặc cập nhật dữ liệu quản trị này.',
    }
  }

  if (code === 'failed-precondition' || /requires an index|index.*required/i.test(detail)) {
    return {
      kind: 'index_required',
      message: 'Truy vấn này cần Firestore index. Hãy deploy index đã kiểm tra rồi thử lại.',
    }
  }

  if (code === 'not-found') {
    return {
      kind: 'not_found',
      message: 'Không tìm thấy bản ghi cần thao tác.',
    }
  }

  if (
    code === 'unavailable'
    || code === 'auth/network-request-failed'
    || /network|offline|failed to fetch|timeout/i.test(detail)
  ) {
    return {
      kind: 'network',
      message: 'Không thể kết nối Firebase. Vui lòng kiểm tra mạng rồi thử lại.',
    }
  }

  return {
    kind: 'unknown',
    message: error?.message || fallbackMessage,
  }
}

export function normalizeAdminError(error, fallbackMessage) {
  return classifyAdminQueryError(error, fallbackMessage).message
}

export function normalizeImageSourceForWrite(source, alt = '') {
  const fallbackPath = source?.fallbackPath || ASSETS.placeholders.image

  if (source?.type === 'rtdb' && source.imageId) {
    return {
      type: 'rtdb',
      imageId: source.imageId,
      variant: source.variant || 'card',
      fallbackPath,
      alt: source.alt || alt,
    }
  }

  if (source?.type === 'static' && (source.staticPath || source.path)) {
    return {
      type: 'static',
      path: source.path || source.staticPath,
      staticPath: source.staticPath || source.path,
      fallbackPath,
      alt: source.alt || alt,
    }
  }

  return {
    type: 'none',
    fallbackPath,
    alt: source?.alt || alt,
  }
}

export function createBrowserTtsAudioSource(text) {
  return {
    type: 'browser_tts',
    lang: 'zh-CN',
    text: cleanString(text) || null,
    audioId: null,
    provider: null,
    generatedAt: null,
    cached: false,
  }
}

export function createTimestamps() {
  return {
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
}

export function updateTimestamp() {
  return {
    updatedAt: serverTimestamp(),
  }
}

export function ensureRequiredFields(payload, fields) {
  const errors = []
  for (const field of fields) {
    if (!cleanString(payload?.[field])) errors.push(`${field} is required.`)
  }
  return errors
}

export function assertValidPayload(errors, message = 'Du lieu chua hop le.') {
  if (!errors.length) return
  const error = new Error(message)
  error.validationErrors = errors
  throw error
}
