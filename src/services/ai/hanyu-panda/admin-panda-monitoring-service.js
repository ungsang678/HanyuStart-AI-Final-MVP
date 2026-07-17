import {
  PANDA_ENGINE,
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
} from './panda-contract.js'
import {
  getPandaAnalyticsDateKey,
  getPandaAnalyticsDayStart,
  shiftPandaAnalyticsDays,
} from './panda-analytics-time.js'

export const PANDA_MONITORING_TIME_SCOPES = Object.freeze({
  TODAY: 'today',
  SEVEN_DAYS: '7d',
  THIRTY_DAYS: '30d',
  ALL_TIME: 'all',
})

export const PANDA_MONITORING_ENVIRONMENTS = Object.freeze({
  PRODUCTION: 'production',
  PREVIEW: 'preview',
  DEVELOPMENT: 'development',
  LEGACY_UNKNOWN: 'legacy_unknown',
  ALL: 'all',
})

const CANONICAL_SOURCES = [
  'official',
  'firestore_official',
  PANDA_SOURCES.OFFICIAL_FIRESTORE,
  PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  PANDA_SOURCES.PENDING_DRAFT,
  PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  PANDA_SOURCES.SAFE_FALLBACK,
  PANDA_SOURCES.NONE,
  'error',
]

const SOURCE_LABELS = Object.freeze({
  [PANDA_SOURCES.OFFICIAL_FIRESTORE]: 'Firestore chính thức',
  [PANDA_SOURCES.BUNDLED_KNOWLEDGE]: 'Dữ liệu tin cậy đóng gói',
  [PANDA_SOURCES.PENDING_DRAFT]: 'Bản nháp chờ duyệt',
  [PANDA_SOURCES.CLOUDFLARE_WORKERS_AI]: 'Cloudflare Workers AI',
  [PANDA_SOURCES.SAFE_FALLBACK]: 'Fallback an toàn',
  [PANDA_SOURCES.NONE]: 'Không xác định',
  clarification: 'Yêu cầu làm rõ',
  error: 'Lỗi',
})

const STATUS_LABELS = Object.freeze({
  [PANDA_STATUSES.SUCCESS]: 'Thành công',
  [PANDA_STATUSES.CLARIFY]: 'Cần làm rõ',
  requires_review: 'Cần kiểm duyệt',
  [PANDA_STATUSES.REJECTED]: 'Bị từ chối',
  [PANDA_STATUSES.TIMEOUT]: 'Timeout',
  [PANDA_STATUSES.RATE_LIMITED]: 'Rate limited',
  [PANDA_STATUSES.OFFLINE]: 'Offline',
  unauthorized: 'Không được xác thực',
  forbidden: 'Bị từ chối quyền',
  configuration_error: 'Lỗi cấu hình',
})

const LOG_ENVIRONMENTS = new Set([
  PANDA_MONITORING_ENVIRONMENTS.DEVELOPMENT,
  PANDA_MONITORING_ENVIRONMENTS.PREVIEW,
  PANDA_MONITORING_ENVIRONMENTS.PRODUCTION,
  PANDA_MONITORING_ENVIRONMENTS.LEGACY_UNKNOWN,
])
const METRIC_ENVIRONMENTS = new Set(Object.values(PANDA_MONITORING_ENVIRONMENTS))
const DEMO_NAME_PATTERN = /hanyustart\s+demo\s+(admin|learner)|demo\s+(admin|learner)/i
const CURRENT_QWEN_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8'
const SUCCESSFUL_LOOKUP_STATUSES = new Set(['success', 'requires_review'])
const HARD_FAILURE_STATUSES = new Set([
  'timeout',
  'rate_limited',
  'offline',
  'unauthorized',
  'forbidden',
  'configuration_error',
  'unknown',
])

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
  return getPandaAnalyticsDateKey(date)
}

export function resolvePandaMonitoringTimeScope(timeScope = PANDA_MONITORING_TIME_SCOPES.TODAY, now = new Date()) {
  const scope = Object.values(PANDA_MONITORING_TIME_SCOPES).includes(timeScope)
    ? timeScope
    : PANDA_MONITORING_TIME_SCOPES.TODAY
  const end = new Date(now)
  let start = getPandaAnalyticsDayStart(end)

  if (scope === PANDA_MONITORING_TIME_SCOPES.SEVEN_DAYS) start = shiftPandaAnalyticsDays(start, -6)
  if (scope === PANDA_MONITORING_TIME_SCOPES.THIRTY_DAYS) start = shiftPandaAnalyticsDays(start, -29)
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
  return LOG_ENVIRONMENTS.has(environment) ? environment : 'legacy_unknown'
}

function normalizeMetricEnvironment(value) {
  const environment = String(value || '').trim()
  return METRIC_ENVIRONMENTS.has(environment)
    ? environment
    : PANDA_MONITORING_ENVIRONMENTS.PRODUCTION
}

function normalizeEngine(value, row = {}) {
  const explicit = String(value || '').trim()
  if (explicit) return explicit

  // FIX: Log cũ hoặc log bị thiếu engine vẫn có thể xác định chắc chắn
  // Cloudflare Workers AI từ provider/source/model hiện hành.
  const provider = String(row.provider || row.aiProvider || '').trim()
  const source = String(row.source || '').trim()
  const model = String(row.model || row.aiModel || '').trim()

  if (
    provider === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    || source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    || model === CURRENT_QWEN_MODEL
  ) {
    return PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  }

  return 'legacy_unknown'
}

function normalizeStatus(value, row = {}) {
  const status = String(value || '').trim()
  const canonicalStatuses = [
    'success',
    'requires_review',
    'clarify',
    'rejected',
    'timeout',
    'rate_limited',
    'offline',
    'unauthorized',
    'forbidden',
    'configuration_error',
  ]

  // FIX: Trạng thái canonical luôn có độ ưu tiên cao hơn cờ legacy
  // accepted/success để requires_review không bị đếm nhầm thành success.
  if (status === PANDA_STATUSES.PENDING_REVIEW) return 'requires_review'
  if (canonicalStatuses.includes(status)) return status
  if (row.timeout) return 'timeout'
  if (row.rateLimited) return 'rate_limited'
  if (row.accepted === true || row.success === true) return 'success'
  if (status === PANDA_STATUSES.FALLBACK || status === PANDA_STATUSES.ERROR) return 'unknown'
  return 'unknown'
}

function normalizeSource(row = {}, status = normalizeStatus(row.status, row)) {
  if (status === 'clarify') return 'clarification'
  if ([
    'rejected',
    'timeout',
    'rate_limited',
    'offline',
    'unauthorized',
    'forbidden',
    'configuration_error',
  ].includes(status)) return PANDA_SOURCES.SAFE_FALLBACK

  const source = String(row.source || '').trim()
  if (source === PANDA_SOURCES.OFFICIAL_FIRESTORE) return 'firestore_official'
  if (CANONICAL_SOURCES.includes(source)) return source

  const engine = normalizeEngine(row.engine, row)
  const provider = String(row.provider || row.aiProvider || '').trim()
  if (
    status === 'success'
    && (
      engine === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
      || provider === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    )
  ) {
    return PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  }

  return PANDA_SOURCES.NONE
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
  const status = normalizeStatus(row.status, row)
  const model = String(row.model || row.aiModel || '').trim() || null
  const engine = normalizeEngine(row.engine, row)
  const source = normalizeSource(row, status)
  const validationStatus = normalizeValidationStatus(row)
  const cacheHit = Boolean(row.cacheHit)
  const inferredProvider = (
    engine === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    || source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  )
    ? PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    : null
  const provider = String(
    row.provider
    || row.aiProvider
    || inferredProvider
    || '',
  ).trim() || null
  const inferredExternalAiUsed = Boolean(
    source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    || engine === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    || (status === 'rejected' && provider)
  )
  const externalAiUsed = typeof row.externalAiUsed === 'boolean'
    ? row.externalAiUsed
    : inferredExternalAiUsed
  const inferredModelAttempted = externalAiUsed && !cacheHit
  const modelAttempted = typeof row.modelAttempted === 'boolean'
    ? row.modelAttempted
    : inferredModelAttempted
  const rawAttemptCount = Number(row.attemptCount)
  const attemptCount = modelAttempted
    ? (
      Number.isFinite(rawAttemptCount) && rawAttemptCount >= 0
        ? Math.floor(rawAttemptCount)
        : (row.retryUsed ? 2 : 1)
    )
    : 0
  const attempted = typeof row.attempted === 'boolean' ? row.attempted : true
  const successful = typeof row.successful === 'boolean'
    ? row.successful
    : SUCCESSFUL_LOOKUP_STATUSES.has(status)
  const rejected = typeof row.rejected === 'boolean'
    ? row.rejected
    : status === 'rejected'
  const failed = typeof row.failed === 'boolean'
    ? row.failed
    : HARD_FAILURE_STATUSES.has(status)
  const queryHash = String(row.queryHash || '').trim() || null
  const canonicalKey = String(
    row.canonicalKey
    || row.canonicalQuery?.canonicalKey
    || row.canonicalQuery?.normalizedKey
    || '',
  ).trim() || null
  const direction = String(
    row.direction
    || row.canonicalQuery?.direction
    || '',
  ).trim() || null
  const isCurrentQwenRecord = Boolean(
    modelAttempted
    && provider === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    && model === CURRENT_QWEN_MODEL
    && queryHash
  )

  return {
    ...row,
    id: row.id || '',
    uid: row.uid || row.userId || '',
    engine,
    environment: normalizeEnvironment(row.environment),
    isDemo: Boolean(row.isDemo || isDemoRow(row)),
    mode: row.mode || (row.intent === 'practice' ? 'practice' : 'lookup'),
    intent: row.intent || row.action || 'unknown',
    status,
    statusLabel: STATUS_LABELS[status] || status,
    source,
    sourceLabel: SOURCE_LABELS[source] || source,
    attempted,
    successful,
    rejected,
    failed,
    externalAiUsed,
    modelAttempted,
    provider: modelAttempted ? provider : null,
    model: modelAttempted ? model : null,
    validationStatus,
    latencyMs: Math.max(0, safeNumber(row.totalMs ?? row.latencyMs, 0)),
    totalMs: Math.max(0, safeNumber(row.totalMs ?? row.latencyMs, 0)),
    modelMs: Math.max(0, safeNumber(row.modelMs, 0)),
    validationMs: Math.max(0, safeNumber(row.validationMs, 0)),
    attemptCount,
    retryUsed: typeof row.retryUsed === 'boolean' ? row.retryUsed : attemptCount > 1,
    firstAttemptError: String(row.firstAttemptError || '').trim() || null,
    firstAttemptModelMs: Math.max(0, safeNumber(row.firstAttemptModelMs, 0)),
    retryAttemptModelMs: Math.max(0, safeNumber(row.retryAttemptModelMs, 0)),
    cacheHit,
    cacheLayer: String(row.cacheLayer || '').trim() || null,
    route: String(row.route || '').trim() || null,
    queryHash,
    canonicalKey,
    direction,
    timeout: Boolean(row.timeout || status === PANDA_STATUSES.TIMEOUT),
    rateLimited: Boolean(row.rateLimited || status === PANDA_STATUSES.RATE_LIMITED),
    reasonCodes: Array.isArray(row.reasonCodes || row.rejectionReasons)
      ? (row.reasonCodes || row.rejectionReasons)
        .map((value) => String(value || '').trim())
        .filter(Boolean)
        .slice(0, 20)
      : [],
    warnings: Array.isArray(row.warnings)
      ? row.warnings.map((value) => String(value || '').trim()).filter(Boolean).slice(0, 20)
      : [],
    draftId: String(row.draftId || '').trim() || null,
    draftCreated: Boolean(row.draftCreated),
    draftPersistenceAttempted: Boolean(row.draftPersistenceAttempted),
    draftPersistenceFailed: Boolean(row.draftPersistenceFailed),
    draftPersistenceSkipped: Boolean(row.draftPersistenceSkipped),
    draftPersistenceSkippedReason: String(row.draftPersistenceSkippedReason || '').trim() || null,
    draftPersistenceOperation: String(row.draftPersistenceOperation || '').trim() || null,
    draftPersistenceErrorCode: String(row.draftPersistenceErrorCode || '').trim() || null,
    draftPersistenceErrorMessage: String(row.draftPersistenceErrorMessage || '').trim() || null,
    isCurrentQwenRecord,
    isLegacyRecord: Boolean(modelAttempted && !isCurrentQwenRecord),
    knowledgeGapId: row.knowledgeGapId || null,
    gapLogged: Boolean(row.gapLogged),
    createdAt: row.createdAt || null,
    dateKey: row.dateKey || '',
  }
}

function shouldIncludeMetricLog(log, { environment, engine, timeScope }) {
  if (engine === PANDA_ENGINE && ![PANDA_ENGINE, PANDA_SOURCES.CLOUDFLARE_WORKERS_AI].includes(log.engine)) return false
  if (engine !== PANDA_ENGINE && log.engine !== engine) return false
  if (
    environment !== PANDA_MONITORING_ENVIRONMENTS.ALL
    && log.environment !== environment
  ) return false
  if (log.isDemo) return false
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
  const externalRows = logs.filter((log) => log.modelAttempted)
  const currentRows = externalRows.filter((log) => log.isCurrentQwenRecord)
  const latencies = currentRows.map((log) => log.totalMs).filter((value) => value >= 0)
  const modelLatencies = currentRows.map((log) => log.modelMs).filter((value) => value >= 0)
  const validationLatencies = currentRows.map((log) => log.validationMs).filter((value) => value >= 0)
  const byProviderModelMap = new Map()

  for (const log of externalRows) {
    const provider = log.provider || (log.isLegacyRecord ? 'legacy_unknown' : 'unknown')
    const model = log.model || 'unknown'
    const key = `${provider}|${model}`
    const current = byProviderModelMap.get(key) || {
      provider,
      model,
      count: 0,
      legacy: Boolean(log.isLegacyRecord),
    }
    current.count += 1
    byProviderModelMap.set(key, current)
  }

  return {
    externalCalls: currentRows.length,
    logicalRequests: currentRows.length,
    legacyExternalRecords: externalRows.length - currentRows.length,
    modelAttempts: currentRows.reduce((total, log) => total + log.attemptCount, 0),
    retries: currentRows.reduce(
      (total, log) => total + Math.max(log.attemptCount - 1, 0),
      0,
    ),
    validOutputs: currentRows.filter((log) => log.status === 'success' && log.source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI).length,
    reviewRequiredOutputs: currentRows.filter((log) => log.status === 'requires_review').length,
    clarificationCount: currentRows.filter((log) => log.status === 'clarify').length,
    rejectedOutputs: currentRows.filter((log) => log.status === 'rejected').length,
    timeout: currentRows.filter((log) => log.status === 'timeout').length,
    rateLimited: currentRows.filter((log) => log.status === 'rate_limited').length,
    draftCreated: currentRows.filter((log) => log.draftCreated && log.draftId).length,
    draftPersistenceFailed: currentRows.filter((log) => log.draftPersistenceFailed).length,
    draftPersistenceSkipped: currentRows.filter((log) => log.draftPersistenceSkipped).length,
    truncatedAfterRetry: currentRows.filter((log) => (
      log.status !== 'success'
      && log.firstAttemptError === 'model_output_truncated'
      && log.attemptCount > 1
    )).length,
    averageLatencyMs: latencies.length ? Math.round(latencies.reduce((total, value) => total + value, 0) / latencies.length) : 0,
    p50LatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
    modelP50Ms: percentile(modelLatencies, 50),
    modelP95Ms: percentile(modelLatencies, 95),
    validationP50Ms: percentile(validationLatencies, 50),
    validationP95Ms: percentile(validationLatencies, 95),
    byProviderModel: Array.from(byProviderModelMap.values()),
  }
}

function createQualityFunnel(logs, drafts = []) {
  const externalRows = logs.filter((log) => log.isCurrentQwenRecord)
  const validExternalRows = externalRows.filter((log) => (
    log.status === 'success'
    && log.source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  ))
  const reviewRows = externalRows.filter((log) => log.status === 'requires_review')
  const draftIdsInScope = new Set(externalRows.map((log) => log.draftId).filter(Boolean))
  const scopedDrafts = drafts.filter((draft) => draftIdsInScope.has(draft.id))
  const pendingDrafts = scopedDrafts.filter((draft) => ['pending', 'requires_review'].includes(draft.reviewStatus))
  const approvedDrafts = scopedDrafts.filter((draft) => draft.reviewStatus === 'approved')
  const publishedDrafts = approvedDrafts.filter((draft) => draft.publishedVocabularyId)

  const publishedDraftIds = new Set(publishedDrafts.map((draft) => draft.id).filter(Boolean))
  const publishedQueryHashes = new Set(publishedDrafts.map((draft) => draft.queryHash).filter(Boolean))
  const publishedCanonicalKeys = new Set(publishedDrafts.map((draft) => draft.canonicalKey).filter(Boolean))

  // FIX: Official reuse chỉ được tính khi official hit nối được về draft đã publish.
  // Không cộng toàn bộ official Firestore hit vốn có từ seed hoặc admin nhập tay.
  const officialReuseCount = logs.filter((log) => (
    [PANDA_SOURCES.OFFICIAL_FIRESTORE, 'firestore_official', 'official'].includes(log.source)
    && (
      (log.originDraftId && publishedDraftIds.has(log.originDraftId))
      || (log.queryHash && publishedQueryHashes.has(log.queryHash))
      || (log.canonicalKey && publishedCanonicalKeys.has(log.canonicalKey))
    )
  )).length

  return [
    { key: 'external_request', label: 'External request', count: externalRows.length },
    { key: 'valid_output', label: 'Valid output', count: validExternalRows.length },
    { key: 'review_required', label: 'Review required', count: reviewRows.length },
    { key: 'pending_draft', label: 'Pending draft', count: pendingDrafts.length },
    { key: 'approved', label: 'Approved', count: approvedDrafts.length },
    { key: 'published_official', label: 'Published official', count: publishedDrafts.length },
    { key: 'official_reuse', label: 'Official reuse', count: officialReuseCount },
  ]
}

function createRecentActivity(logs) {
  return logs.slice(0, 20).map((log) => {
    let label = 'Tra cứu · Không rõ nguồn'
    if (log.mode === 'practice') label = 'Luyện tập · Hoàn thành'
    else if (log.status === 'requires_review') label = 'Cần kiểm duyệt'
    else if (log.status === 'clarify') label = 'Cần làm rõ'
    else if (log.status === 'rejected') label = 'Output bị từ chối'
    else if (log.status === 'timeout') label = 'Quá thời gian'
    else if (log.status === 'rate_limited') label = 'Bị giới hạn tốc độ'
    else if (log.knowledgeGapId || log.gapLogged) label = 'Knowledge gap · Chưa xử lý'
    else if (log.source === PANDA_SOURCES.OFFICIAL_FIRESTORE) label = 'Tra cứu · Dữ liệu chính thức'
    else if (log.source === PANDA_SOURCES.BUNDLED_KNOWLEDGE) label = 'Tra cứu · Dữ liệu đóng gói'
    else if (log.source === PANDA_SOURCES.PENDING_DRAFT) label = 'Tra cứu · AI gợi ý · Chờ duyệt'
    else if (log.draftCreated && log.draftId) label = 'Tra cứu · AI bổ sung · Đã tạo draft'
    else if (log.draftId) label = 'Tra cứu · AI bổ sung · Dùng lại draft'
    else if (log.draftPersistenceFailed) label = 'Tra cứu · AI bổ sung · Lưu draft thất bại'
    else if (log.draftPersistenceSkipped) label = 'Tra cứu · AI bổ sung · Chưa lưu draft'
    else if (log.source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI) label = 'Tra cứu · AI bổ sung'

    return {
      id: log.id,
      requestId: String(log.requestId || log.id || '').slice(0, 24),
      label,
      user: log.uid ? `UID ${String(log.uid).slice(0, 12)}` : 'Người dùng',
      status: log.status,
      attempted: log.attempted,
      successful: log.successful,
      rejected: log.rejected,
      failed: log.failed,
      source: log.source,
      sourceLabel: log.sourceLabel,
      environment: log.environment,
      route: log.route,
      queryHash: log.queryHash,
      canonicalKey: log.canonicalKey,
      direction: log.direction,
      cacheHit: log.cacheHit,
      cacheLayer: log.cacheLayer,
      totalMs: log.totalMs,
      modelMs: log.modelMs,
      validationMs: log.validationMs,
      attemptCount: log.attemptCount,
      modelAttempted: log.modelAttempted,
      retryUsed: log.retryUsed,
      firstAttemptError: log.firstAttemptError,
      provider: log.provider,
      model: log.model,
      draftId: log.draftId,
      draftCreated: log.draftCreated,
      draftPersistenceAttempted: log.draftPersistenceAttempted,
      draftPersistenceFailed: log.draftPersistenceFailed,
      draftPersistenceSkipped: log.draftPersistenceSkipped,
      draftPersistenceSkippedReason: log.draftPersistenceSkippedReason,
      draftPersistenceOperation: log.draftPersistenceOperation,
      draftPersistenceErrorCode: log.draftPersistenceErrorCode,
      draftPersistenceErrorMessage: log.draftPersistenceErrorMessage,
      isLegacyRecord: log.isLegacyRecord,
      rejectionReasons: log.reasonCodes,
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

function deduplicateMonitoringLogs(logs = []) {
  const byRequestId = new Map()

  for (const log of logs) {
    const key = log.requestId || log.id
    const current = byRequestId.get(key)
    if (!current) {
      byRequestId.set(key, log)
      continue
    }

    byRequestId.set(key, {
      ...current,
      ...log,
      provider: log.provider || current.provider,
      model: log.model || current.model,
      queryHash: log.queryHash || current.queryHash,
      canonicalKey: log.canonicalKey || current.canonicalKey,
      direction: log.direction || current.direction,
      draftId: log.draftId || current.draftId,
      draftCreated: Boolean(log.draftCreated || current.draftCreated),
      draftPersistenceAttempted: Boolean(
        log.draftPersistenceAttempted || current.draftPersistenceAttempted
      ),
      draftPersistenceFailed: Boolean(
        log.draftPersistenceFailed || current.draftPersistenceFailed
      ),
      draftPersistenceSkipped: Boolean(
        log.draftPersistenceSkipped || current.draftPersistenceSkipped
      ),
      draftPersistenceSkippedReason: log.draftPersistenceSkippedReason
        || current.draftPersistenceSkippedReason,
      draftPersistenceOperation: log.draftPersistenceOperation
        || current.draftPersistenceOperation,
      draftPersistenceErrorCode: log.draftPersistenceErrorCode
        || current.draftPersistenceErrorCode,
      draftPersistenceErrorMessage: log.draftPersistenceErrorMessage
        || current.draftPersistenceErrorMessage,
      reasonCodes: [...new Set([...(current.reasonCodes || []), ...(log.reasonCodes || [])])],
      warnings: [...new Set([...(current.warnings || []), ...(log.warnings || [])])],
      isCurrentQwenRecord: Boolean(log.isCurrentQwenRecord || current.isCurrentQwenRecord),
      isLegacyRecord: Boolean(log.isLegacyRecord && current.isLegacyRecord),
    })
  }

  return Array.from(byRequestId.values())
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
  const metricEnvironment = normalizeMetricEnvironment(environment)
  const scope = resolvePandaMonitoringTimeScope(timeScope, now)
  const normalizedLogs = logs.map(normalizePandaMonitoringLog)
  const metricLogs = normalizedLogs.filter((log) => shouldIncludeMetricLog(log, {
    environment: metricEnvironment,
    engine,
    timeScope: scope,
  }))
  // Product metrics are derived from canonical request logs only. Daily usage is quota telemetry and must not inflate product totals.
  const deduplicatedLogs = deduplicateMonitoringLogs(metricLogs)
    .filter((log) => log.attempted)
  const attemptedCount = deduplicatedLogs.length
  const successfulCount = deduplicatedLogs.filter((log) => log.successful).length
  const rejectedCount = deduplicatedLogs.filter((log) => log.rejected).length
  const failedCount = deduplicatedLogs.filter((log) => log.failed).length
  const fallbackCount = deduplicatedLogs.filter((log) => log.source === PANDA_SOURCES.SAFE_FALLBACK).length
  const trustedCount = deduplicatedLogs.filter((log) => [
    'official', 'firestore_official', PANDA_SOURCES.OFFICIAL_FIRESTORE,
    PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  ].includes(log.source)).length
  const externalCount = deduplicatedLogs.filter((log) => log.externalAiUsed).length
  const clarificationCount = deduplicatedLogs.filter((log) => log.status === 'clarify').length
  const reviewRequiredCount = deduplicatedLogs.filter((log) => log.status === 'requires_review').length
  const rejectedSemanticCount = deduplicatedLogs.filter((log) => log.status === 'rejected').length
  const cacheHitCount = deduplicatedLogs.filter((log) => log.cacheHit).length
  const timeoutCount = deduplicatedLogs.filter((log) => log.status === 'timeout').length
  const rateLimitedCount = deduplicatedLogs.filter((log) => log.status === 'rate_limited').length
  const statusDistribution = Object.entries(deduplicatedLogs.reduce((result, log) => {
    result[log.status] = (result[log.status] || 0) + 1
    return result
  }, {})).map(([status, count]) => ({
    status,
    label: STATUS_LABELS[status] || status,
    count,
  }))
  const rejectionReasonDistribution = Object.entries(deduplicatedLogs.filter((log) => log.status === 'rejected').reduce((result, log) => {
    for (const reason of log.reasonCodes) {
      result[reason] = (result[reason] || 0) + 1
    }
    return result
  }, {})).map(([reason, count]) => ({ reason, count }))
  const reviewWarningDistribution = Object.entries(deduplicatedLogs.filter((log) => log.status === 'requires_review').reduce((result, log) => {
    for (const reason of [...log.reasonCodes, ...log.warnings]) result[reason] = (result[reason] || 0) + 1
    return result
  }, {})).map(([reason, count]) => ({ reason, count }))
  const knowledgeGapSummary = createKnowledgeGapSummary(deduplicatedLogs, knowledgeGaps)
  const draftIdsInScope = new Set(deduplicatedLogs.map((log) => log.draftId).filter(Boolean))
  const pendingDraftCount = drafts.filter((draft) => (
    draftIdsInScope.has(draft.id)
    && ['pending', 'requires_review'].includes(draft.reviewStatus)
  )).length
  const currentQwenLogs = deduplicatedLogs.filter((log) => log.isCurrentQwenRecord)
  const validAiOutputs = currentQwenLogs.filter((log) => (
    log.status === 'success'
    && log.source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  )).length
  const draftCreatedCount = currentQwenLogs.filter((log) => log.draftCreated && log.draftId).length
  const draftPersistenceFailedCount = currentQwenLogs.filter((log) => log.draftPersistenceFailed).length
  const draftPersistenceSkippedCount = currentQwenLogs.filter((log) => log.draftPersistenceSkipped).length
  const legacyRecordCount = deduplicatedLogs.filter((log) => log.isLegacyRecord).length

  return {
    environment: metricEnvironment,
    engine,
    timeScope: scope.scope,
    timeScopeLabel: scope.label,
    dateKey: scope.dateKey,
    totalToday: scope.scope === PANDA_MONITORING_TIME_SCOPES.TODAY ? successfulCount : 0,
    attemptedToday: scope.scope === PANDA_MONITORING_TIME_SCOPES.TODAY ? attemptedCount : 0,
    successfulToday: scope.scope === PANDA_MONITORING_TIME_SCOPES.TODAY ? successfulCount : 0,
    rejectedToday: scope.scope === PANDA_MONITORING_TIME_SCOPES.TODAY ? rejectedCount : 0,
    failedToday: scope.scope === PANDA_MONITORING_TIME_SCOPES.TODAY ? failedCount : 0,
    activeUsersToday: new Set(deduplicatedLogs.map((log) => log.uid).filter(Boolean)).size,
    byAction: Object.entries(deduplicatedLogs.reduce((result, log) => {
      result[log.intent || log.action || 'unknown'] = (result[log.intent || log.action || 'unknown'] || 0) + 1
      return result
    }, {})).map(([action, count]) => ({ action, count })),
    logs: deduplicatedLogs,
    productMetrics: {
      requests: attemptedCount,
      attempted: attemptedCount,
      successful: successfulCount,
      rejected: rejectedCount,
      failed: failedCount,
      activeUsers: new Set(deduplicatedLogs.map((log) => log.uid).filter(Boolean)).size,
      successRate: percent(successfulCount, attemptedCount),
      fallback: fallbackCount,
      openKnowledgeGaps: knowledgeGapSummary.openCount,
      pendingDrafts: pendingDraftCount,
      trusted: trustedCount,
      external: externalCount,
      clarification: clarificationCount,
      reviewRequired: reviewRequiredCount,
      validAiOutputs,
      draftCreated: draftCreatedCount,
      draftPersistenceFailed: draftPersistenceFailedCount,
      draftPersistenceSkipped: draftPersistenceSkippedCount,
      legacyRecords: legacyRecordCount,
      hardRejected: rejectedSemanticCount,
      rejectedSemantic: rejectedSemanticCount,
      cacheHits: cacheHitCount,
      cacheHitRate: percent(cacheHitCount, attemptedCount),
      timeout: timeoutCount,
      rateLimited: rateLimitedCount,
    },
    sourceDistribution: countBySource(deduplicatedLogs),
    statusDistribution,
    rejectionReasonDistribution,
    reviewWarningDistribution,
    providerMetrics: createProviderMetrics(deduplicatedLogs),
    qualityFunnel: createQualityFunnel(deduplicatedLogs, drafts),
    recentActivity: createRecentActivity(deduplicatedLogs),
    knowledgeGaps: knowledgeGapSummary,
    state: metricLogs.length ? 'loaded' : 'empty',
  }
}

export const __test__ = {
  dateKeyFromDate,
  isDemoRow,
  isInTimeScope,
  normalizeEnvironment,
  normalizeMetricEnvironment,
  normalizeStatus,
  deduplicateMonitoringLogs,
}
