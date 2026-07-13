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

export function normalizeAdminError(error, fallbackMessage = 'Khong the xu ly du lieu quan tri luc nay.') {
  if (error?.code === 'permission-denied') {
    return 'Tai khoan hien tai khong co quyen quan tri noi dung nay.'
  }

  if (error?.code === 'not-found') {
    return 'Khong tim thay ban ghi can thao tac.'
  }

  if (error?.code === 'unavailable' || error?.code === 'auth/network-request-failed') {
    return 'Khong the ket noi Firebase. Vui long thu lai.'
  }

  return error?.message || fallbackMessage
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
