import {
  formatPandaAnalyticsDayLabel,
  getPandaAnalyticsDateKey,
  getPandaAnalyticsDayStart,
  shiftPandaAnalyticsDays,
} from './panda-analytics-time.js'

function toDate(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value?.toDate === 'function') {
    const date = value.toDate()
    return Number.isNaN(date?.getTime?.()) ? null : date
  }

  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  if (typeof value === 'object' && typeof value.seconds === 'number') {
    const date = new Date(value.seconds * 1000)
    return Number.isNaN(date.getTime()) ? null : date
  }

  return null
}

function createTemplate(now = new Date()) {
  const today = getPandaAnalyticsDayStart(now)

  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftPandaAnalyticsDays(today, -(6 - index))

    return {
      key: getPandaAnalyticsDateKey(date),
      label: formatPandaAnalyticsDayLabel(date),
      ai: 0,
      quiz: 0,
      progress: 0,
    }
  })
}

function increment(pointsByKey, rawDate, field) {
  const date = toDate(rawDate)
  if (!date) return

  const point = pointsByKey.get(getPandaAnalyticsDateKey(date))
  if (point) point[field] += 1
}

function isAttemptedPandaLog(log = {}) {
  // Monitoring summaries already contain de-duplicated request logs. Keep
  // legacy rows that do not expose `attempted`, but exclude explicitly
  // non-request telemetry rows.
  return log.attempted !== false
}

export function createDashboardActivityTrend7Days({
  pandaLogs = [],
  quizAttempts = [],
  progressRows = [],
  now = new Date(),
} = {}) {
  const points = createTemplate(now)
  const pointsByKey = new Map(points.map((point) => [point.key, point]))

  for (const log of pandaLogs) {
    if (!isAttemptedPandaLog(log)) continue
    increment(pointsByKey, log.createdAt, 'ai')
  }

  for (const attempt of quizAttempts) {
    increment(
      pointsByKey,
      attempt.completedAt || attempt.createdAt,
      'quiz',
    )
  }

  for (const progress of progressRows) {
    increment(
      pointsByKey,
      progress.updatedAt
        || progress.lastStudiedAt
        || progress.lastQuizCompletedAt
        || progress.lastPracticedAt,
      'progress',
    )
  }

  return points
}

export function sumDashboardTrend(points = [], field = 'ai') {
  return points.reduce((total, point) => total + Number(point?.[field] || 0), 0)
}

export const __test__ = {
  createTemplate,
  isAttemptedPandaLog,
  toDate,
}

function isSuccessfulPandaLog(log = {}) {
  if (typeof log.successful === 'boolean') return log.successful
  return ['success', 'requires_review'].includes(String(log.status || '').trim())
}

export function createTodayPandaUsageSummary(sevenDaySummary = {}, now = new Date()) {
  const todayKey = getPandaAnalyticsDateKey(now)
  const logs = (sevenDaySummary.logs || []).filter((log) => (
    getPandaAnalyticsDateKey(toDate(log.createdAt)) === todayKey
    && isAttemptedPandaLog(log)
  ))
  const successfulLogs = logs.filter(isSuccessfulPandaLog)
  const byAction = Object.entries(logs.reduce((result, log) => {
    const action = log.intent || log.action || 'unknown'
    result[action] = Number(result[action] || 0) + 1
    return result
  }, {})).map(([action, count]) => ({ action, count }))

  return {
    ...sevenDaySummary,
    timeScope: 'today',
    dateKey: todayKey,
    logs,
    recentActivity: (sevenDaySummary.recentActivity || []).filter((item) => (
      getPandaAnalyticsDateKey(toDate(item.createdAt)) === todayKey
    )),
    byAction,
    totalToday: logs.length,
    attemptedToday: logs.length,
    successfulToday: successfulLogs.length,
    rejectedToday: logs.filter((log) => log.rejected || log.status === 'rejected').length,
    failedToday: logs.filter((log) => log.failed).length,
    activeUsersToday: new Set(logs.map((log) => log.uid).filter(Boolean)).size,
    productMetrics: {
      ...(sevenDaySummary.productMetrics || {}),
      requests: logs.length,
      attempted: logs.length,
      successful: successfulLogs.length,
      rejected: logs.filter((log) => log.rejected || log.status === 'rejected').length,
      failed: logs.filter((log) => log.failed).length,
    },
  }
}
