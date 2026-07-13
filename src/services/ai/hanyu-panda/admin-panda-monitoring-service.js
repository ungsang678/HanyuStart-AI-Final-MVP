import {
  PANDA_ENGINE,
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
} from './panda-contract.js'

export const PANDA_MONITORING_TIME_SCOPES = Object.freeze({
  TODAY: 'today',
  SEVEN_DAYS: '7d',
  THIRTY_DAYS: '30d',
  ALL_TIME: 'all',
})

const CANONICAL_SOURCES = [
  PANDA_SOURCES.OFFICIAL_FIRESTORE,
  PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  PANDA_SOURCES.PENDING_DRAFT,
  PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  PANDA_SOURCES.SAFE_FALLBACK,
  PANDA_SOURCES.NONE,
  'error',
]

const SOURCE_LABELS = Object.freeze({
  [PANDA_SOURCES.OFFICIAL_FIRESTORE]: 'Official Firestore',
  [PANDA_SOURCES.BUNDLED_KNOWLEDGE]: 'Bundled knowledge',
  [PANDA_SOURCES.PENDING_DRAFT]: 'Pending draft',
  [PANDA_SOURCES.CLOUDFLARE_WORKERS_AI]: 'Cloudflare Workers AI',
  [PANDA_SOURCES.SAFE_FALLBACK]: 'Safe fallback',
  [PANDA_SOURCES.NONE]: 'None',
  error: 'Error',
})

const STATUS_LABELS = Object.freeze({
  [PANDA_STATUSES.SUCCESS]: 'Thành công',
  [PANDA_STATUSES.PENDING_REVIEW]: 'Chờ duyệt',
  [PANDA_STATUSES.FALLBACK]: 'Fallback',
  [PANDA_STATUSES.REJECTED]: 'Bị từ chối',
  [PANDA_STATUSES.TIMEOUT]: 'Timeout',
  [PANDA_STATUSES.RATE_LIMITED]: 'Rate limited',
  [PANDA_STATUSES.OFFLINE]: 'Offline',
  [PANDA_STATUSES.ERROR]: 'Lỗi',
})

const ENVIRONMENTS = new Set(['development', 'preview', 'production', 'legacy_unknown'])
const DEMO_NAME_PATTERN = /hanyustart\s+demo\s+(admin|learner)|demo\s+(admin|learner)/i
const DAY_IN_MS = 24 * 60 * 60 * 1000

function safeNumber(value, fallback = 0) {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : fallback
}

function toDate(value) {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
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

function dateKeyFromDate(date) {
  if (!date) return ''
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function resolvePandaMonitoringTimeScope(timeScope = PANDA_MONITORING_TIME_SCOPES.TODAY, now = new Date()) {
  const scope = Object.values(PANDA_MONITORING_TIME_SCOPES).includes(timeScope)
    ? timeScope
    : PANDA_MONITORING_TIME_SCOPES.TODAY
  const end = new Date(now)
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)

  if (scope === PANDA_MONITORING_TIME_SCOPES.SEVEN_DAYS) start.setTime(start.getTime() - 6 * DAY_IN_MS)
  if (scope === PANDA_MONITORING_TIME_SCOPES.THIRTY_DAYS) start.setTime(start.getTime() - 29 * DAY_IN_MS)
  if (scope === PANDA_MONITORING_TIME_SCOPES.ALL_TIME) return { scope, start: null, end, dateKey: dateKeyFromDate(end), label: 'Toàn thời gian' }

  const labels = {
    [PANDA_MONITORING_TIME_SCOPES.TODAY]: 'Hôm nay',
    [PANDA_MONITORING_TIME_SCOPES.SEVEN_DAYS]: '7 ngày',
    [PANDA_MONITORING_TIME_SCOPES.THIRTY_DAYS]: '30 ngày',
  }

  return { scope, start, end, dateKey: dateKeyFromDate(end), label: labels[scope] }
}

function normalizeEnvironment(value) {
  const environment = String(value || '').trim()
  return ENVIRONMENTS.has(environment) ? environment : 'legacy_unknown'
}

function normalizeEngine(value) {
  return String(value || '').trim() || 'legacy_unknown'
}

function normalizeStatus(value) {
  const status = String(value || '').trim()
  return Object.values(PANDA_STATUSES).includes(status) ? status : PANDA_STATUSES.ERROR
}

function normalizeSource(row = {}) {
  if (normalizeStatus(row.status) === PANDA_STATUSES.ERROR) return 'error'
  const source = String(row.source || '').trim()
  return CANONICAL_SOURCES.includes(source) ? source : PANDA_SOURCES.NONE
}

function normalizeValidationStatus(row = {}) {
  const validationStatus = String(row.validationStatus || row.validation?.status || '').trim()
  return Object.values(PANDA_VALIDATION_STATUSES).includes(validationStatus)
    ? validationStatus
    : PANDA_VALIDATION_STATUSES.NOT_APPLICABLE
}

function isDemoRow(row = {}) {
  const text = [row.userName, row.userEmail, row.displayName, row.email, row.uid]
    .filter(Boolean)
    .join(' ')
  return DEMO_NAME_PATTERN.test(text) || /(^|[^a-z])demo([^a-z]|$)/i.test(String(row.uid || ''))
}

function isInTimeScope(row, scope) {
  if (scope.scope === PANDA_MONITORING_TIME_SCOPES.ALL_TIME) return true
  const createdAt = toDate(row.createdAt)
  if (createdAt) return createdAt >= scope.start && createdAt <= scope.end
  if (row.dateKey) return row.dateKey >= dateKeyFromDate(scope.start) && row.dateKey <= dateKeyFromDate(scope.end)
  return false
}

export function normalizePandaMonitoringLog(row = {}) {
  const status = normalizeStatus(row.status)
  const source = normalizeSource(row)
  const validationStatus = normalizeValidationStatus(row)
  const provider = String(row.provider || row.aiProvider || '').trim() || null
  const model = String(row.model || row.aiModel || '').trim() || null
  const externalAiUsed = Boolean(
    row.externalAiUsed ||
    source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI ||
    (status === PANDA_STATUSES.REJECTED && provider)
  )

  return {
    ...row,
    id: row.id || '',
    uid: row.uid || row.userId || '',
    engine: normalizeEngine(row.engine),
    environment: normalizeEnvironment(row.environment),
    isDemo: Boolean(row.isDemo || isDemoRow(row)),
    mode: row.mode || (row.intent === 'practice' ? 'practice' : 'lookup'),
    intent: row.intent || row.action || 'unknown',
    status,
    statusLabel: STATUS_LABELS[status] || status,
    source,
    sourceLabel: SOURCE_LABELS[source] || source,
    externalAiUsed,
    provider: externalAiUsed ? provider : null,
    model: externalAiUsed ? model : null,
    validationStatus,
    latencyMs: Math.max(0, safeNumber(row.latencyMs, 0)),
    draftId: row.draftId || null,
    knowledgeGapId: row.knowledgeGapId || null,
    gapLogged: Boolean(row.gapLogged),
    createdAt: row.createdAt || null,
    dateKey: row.dateKey || '',
  }
}

function shouldIncludeMetricLog(log, { environment, engine, timeScope }) {
  if (log.engine !== engine) return false
  if (log.environment !== environment) return false
  if (log.isDemo) return false
  if (environment === 'production' && log.environment !== 'production') return false
  if (!isInTimeScope(log, timeScope)) return false
  return true
}

function countBySource(logs) {
  const counts = Object.fromEntries(CANONICAL_SOURCES.map((source) => [source, 0]))
  for (const log of logs) counts[log.source] = (counts[log.source] || 0) + 1
  return CANONICAL_SOURCES.map((source) => ({ source, label: SOURCE_LABELS[source] || source, count: counts[source] || 0 }))
}

function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((left, right) => left - right)
  if (!sorted.length) return 0
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[index]
}

function createProviderMetrics(logs) {
  const externalRows = logs.filter((log) => log.externalAiUsed)
  const latencies = externalRows.map((log) => log.latencyMs).filter((value) => value >= 0)
  const byProviderModelMap = new Map()

  for (const log of externalRows) {
    const key = `${log.provider || 'unknown'}|${log.model || 'unknown'}`
    const current = byProviderModelMap.get(key) || { provider: log.provider || 'unknown', model: log.model || 'unknown', count: 0 }
    current.count += 1
    byProviderModelMap.set(key, current)
  }

  return {
    externalCalls: externalRows.length,
    validOutputs: externalRows.filter((log) => log.validationStatus === PANDA_VALIDATION_STATUSES.VALID && log.status !== PANDA_STATUSES.REJECTED).length,
    rejectedOutputs: externalRows.filter((log) => log.status === PANDA_STATUSES.REJECTED || ![
      PANDA_VALIDATION_STATUSES.VALID,
      PANDA_VALIDATION_STATUSES.NOT_APPLICABLE,
    ].includes(log.validationStatus)).length,
    timeout: externalRows.filter((log) => log.status === PANDA_STATUSES.TIMEOUT).length,
    rateLimited: externalRows.filter((log) => log.status === PANDA_STATUSES.RATE_LIMITED).length,
    averageLatencyMs: latencies.length ? Math.round(latencies.reduce((total, value) => total + value, 0) / latencies.length) : 0,
    p95LatencyMs: percentile(latencies, 95),
    byProviderModel: Array.from(byProviderModelMap.values()),
  }
}

function createQualityFunnel(logs, drafts = []) {
  const externalRows = logs.filter((log) => log.externalAiUsed)
  const validExternalRows = externalRows.filter((log) => log.validationStatus === PANDA_VALIDATION_STATUSES.VALID && log.status !== PANDA_STATUSES.REJECTED)
  const draftIdsInScope = new Set(logs.map((log) => log.draftId).filter(Boolean))
  const scopedDrafts = drafts.filter((draft) => draftIdsInScope.has(draft.id))
  const pendingDrafts = scopedDrafts.filter((draft) => draft.reviewStatus === 'pending')
  const approvedDrafts = scopedDrafts.filter((draft) => draft.reviewStatus === 'approved')

  return [
    { key: 'external_request', label: 'External request', count: externalRows.length },
    { key: 'valid_output', label: 'Valid output', count: validExternalRows.length },
    { key: 'pending_draft', label: 'Pending draft', count: pendingDrafts.length },
    { key: 'approved', label: 'Approved', count: approvedDrafts.length },
    { key: 'published_official', label: 'Published official', count: approvedDrafts.filter((draft) => draft.publishedVocabularyId).length },
    { key: 'official_reuse', label: 'Official reuse', count: logs.filter((log) => log.source === PANDA_SOURCES.OFFICIAL_FIRESTORE).length },
  ]
}

function createRecentActivity(logs) {
  return logs.slice(0, 20).map((log) => {
    let label = 'Tra cứu · Không rõ nguồn'
    if (log.mode === 'practice') label = 'Luyện tập · Hoàn thành'
    else if (log.status === PANDA_STATUSES.ERROR) label = 'Hệ thống · Lỗi xử lý'
    else if (log.status === PANDA_STATUSES.REJECTED) label = 'AI bổ sung · Output bị từ chối'
    else if (log.source === PANDA_SOURCES.SAFE_FALLBACK || log.status === PANDA_STATUSES.FALLBACK) label = 'Tra cứu · Câu trả lời giới hạn'
    else if (log.knowledgeGapId || log.gapLogged) label = 'Knowledge gap · Chưa xử lý'
    else if (log.source === PANDA_SOURCES.OFFICIAL_FIRESTORE) label = 'Tra cứu · Dữ liệu chính thức'
    else if (log.source === PANDA_SOURCES.BUNDLED_KNOWLEDGE) label = 'Tra cứu · Dữ liệu đóng gói'
    else if (log.source === PANDA_SOURCES.PENDING_DRAFT) label = 'Tra cứu · AI gợi ý · Chờ duyệt'
    else if (log.source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI || log.draftId) label = 'Tra cứu · AI bổ sung · Tạo draft'

    return {
      id: log.id,
      label,
      user: log.userName || log.userEmail || log.uid || 'Người dùng',
      status: log.status,
      source: log.source,
      createdAt: log.createdAt,
    }
  })
}

function createKnowledgeGapSummary(logs, knowledgeGaps = []) {
  const logGapIds = new Set(logs.map((log) => log.knowledgeGapId).filter(Boolean))
  const scopedOpenGaps = knowledgeGaps.filter((gap) => logGapIds.has(gap.id) && (gap.status || 'open') === 'open')
  return {
    openCount: scopedOpenGaps.length,
    fromLogs: logGapIds.size,
    rows: scopedOpenGaps,
  }
}

function percent(part, total) {
  if (!total) return 0
  return Math.round((part / total) * 100)
}

export function createAdminPandaMonitoringSummary({
  logs = [],
  dailyUsage = [],
  drafts = [],
  knowledgeGaps = [],
  environment = 'production',
  engine = PANDA_ENGINE,
  timeScope = PANDA_MONITORING_TIME_SCOPES.TODAY,
  now = new Date(),
} = {}) {
  const scope = resolvePandaMonitoringTimeScope(timeScope, now)
  const normalizedLogs = logs.map(normalizePandaMonitoringLog)
  const metricLogs = normalizedLogs.filter((log) => shouldIncludeMetricLog(log, { environment, engine, timeScope: scope }))
  // Product metrics are derived from canonical request logs only. Daily usage is quota telemetry and must not inflate product totals.
  const totalRequests = metricLogs.length
  const successCount = metricLogs.filter((log) => log.status === PANDA_STATUSES.SUCCESS).length
  const fallbackCount = metricLogs.filter((log) => log.status === PANDA_STATUSES.FALLBACK || log.source === PANDA_SOURCES.SAFE_FALLBACK).length
  const knowledgeGapSummary = createKnowledgeGapSummary(metricLogs, knowledgeGaps)
  const draftIdsInScope = new Set(metricLogs.map((log) => log.draftId).filter(Boolean))
  const pendingDraftCount = drafts.filter((draft) => draftIdsInScope.has(draft.id) && draft.reviewStatus === 'pending').length

  return {
    environment,
    engine,
    timeScope: scope.scope,
    timeScopeLabel: scope.label,
    dateKey: scope.dateKey,
    totalToday: scope.scope === PANDA_MONITORING_TIME_SCOPES.TODAY ? totalRequests : 0,
    failedToday: metricLogs.filter((log) => [PANDA_STATUSES.ERROR, PANDA_STATUSES.REJECTED, PANDA_STATUSES.TIMEOUT, PANDA_STATUSES.RATE_LIMITED, PANDA_STATUSES.OFFLINE].includes(log.status)).length,
    activeUsersToday: new Set(metricLogs.map((log) => log.uid).filter(Boolean)).size,
    byAction: Object.entries(metricLogs.reduce((result, log) => {
      result[log.intent || log.action || 'unknown'] = (result[log.intent || log.action || 'unknown'] || 0) + 1
      return result
    }, {})).map(([action, count]) => ({ action, count })),
    logs: metricLogs,
    productMetrics: {
      requests: totalRequests,
      activeUsers: new Set(metricLogs.map((log) => log.uid).filter(Boolean)).size,
      successRate: percent(successCount, metricLogs.length),
      fallback: fallbackCount,
      openKnowledgeGaps: knowledgeGapSummary.openCount,
      pendingDrafts: pendingDraftCount,
    },
    sourceDistribution: countBySource(metricLogs),
    providerMetrics: createProviderMetrics(metricLogs),
    qualityFunnel: createQualityFunnel(metricLogs, drafts),
    recentActivity: createRecentActivity(metricLogs),
    knowledgeGaps: knowledgeGapSummary,
    state: metricLogs.length ? 'loaded' : 'empty',
  }
}

export const __test__ = {
  dateKeyFromDate,
  isDemoRow,
  isInTimeScope,
  normalizeEnvironment,
  normalizeStatus,
}