export const PANDA_ANALYTICS_TIME_ZONE = 'Asia/Ho_Chi_Minh'

const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_IN_MS = 24 * 60 * 60 * 1000

function toValidDate(value) {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function getVietnamDateParts(value) {
  const date = toValidDate(value)
  if (!date) return null

  const shifted = new Date(date.getTime() + VIETNAM_UTC_OFFSET_MS)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

export function getPandaAnalyticsDateKey(value = new Date()) {
  const parts = getVietnamDateParts(value)
  if (!parts) return ''

  return [
    String(parts.year).padStart(4, '0'),
    String(parts.month).padStart(2, '0'),
    String(parts.day).padStart(2, '0'),
  ].join('-')
}

export function getPandaAnalyticsDayStart(value = new Date()) {
  const parts = getVietnamDateParts(value)
  if (!parts) return null

  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day) - VIETNAM_UTC_OFFSET_MS,
  )
}

export function shiftPandaAnalyticsDays(dayStart, amount) {
  const date = toValidDate(dayStart)
  if (!date) return null

  return new Date(date.getTime() + Number(amount || 0) * DAY_IN_MS)
}

export function formatPandaAnalyticsDayLabel(value) {
  const dateKey = getPandaAnalyticsDateKey(value)
  if (!dateKey) return ''

  const [, month, day] = dateKey.split('-')
  return `${day}/${month}`
}

export const __test__ = {
  DAY_IN_MS,
  VIETNAM_UTC_OFFSET_MS,
}
