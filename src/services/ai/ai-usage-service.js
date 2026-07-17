import {
  Timestamp,
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  limit as limitQuery,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'

import { USER_ROLES } from '../../constants/roles.js'
import { firestoreDb } from '../firebase/firebase-app.js'
import { COLLECTIONS } from '../firestore/firestore-paths.js'
import { AI_TUTOR_ACTIONS } from './prompt-builder.js'
import {
  getPandaRuntimeEnvironment,
} from './hanyu-panda/panda-contract.js'
import {
  getPandaAnalyticsDateKey,
  getPandaAnalyticsDayStart,
  shiftPandaAnalyticsDays,
} from './hanyu-panda/panda-analytics-time.js'
import {
  getPandaDailyUsageDocumentId,
} from './hanyu-panda/logging/panda-usage-service.js'
import {
  PANDA_MONITORING_TIME_SCOPES,
  PANDA_MONITORING_ENVIRONMENTS,
  createAdminPandaMonitoringSummary,
  resolvePandaMonitoringTimeScope,
} from './hanyu-panda/admin-panda-monitoring-service.js'

export const DEFAULT_AI_DAILY_LIMIT = 4
export const ADMIN_AI_DAILY_LIMIT = 100

export function getPandaAnalyticsEnvironment() {
  return getPandaRuntimeEnvironment()
}

function getTodayDate() {
  return getPandaAnalyticsDayStart() || new Date()
}

export function getAiUsageDateKey(date = new Date()) {
  return getPandaAnalyticsDateKey(date)
}

function getTomorrowResetAt(date = new Date()) {
  const start = getPandaAnalyticsDayStart(date) || new Date(date)
  return shiftPandaAnalyticsDays(start, 1) || new Date(start.getTime() + 86400000)
}

function getUserAiDailyUsageRef(
  uid,
  dateKey = getAiUsageDateKey(),
  environment = getPandaAnalyticsEnvironment(),
) {
  return doc(
    firestoreDb,
    COLLECTIONS.USERS,
    uid,
    COLLECTIONS.AI_DAILY_USAGE,
    getPandaDailyUsageDocumentId(environment, dateKey),
  )
}

function getUserAiUsageLogsCollectionRef(uid) {
  return collection(firestoreDb, COLLECTIONS.USERS, uid, COLLECTIONS.AI_USAGE_LOGS)
}

function normalizeDate(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

function normalizeUsageSnapshot(snapshot, dateKey = getAiUsageDateKey(), limit = DEFAULT_AI_DAILY_LIMIT) {
  if (!snapshot?.exists?.()) {
    return {
      id: dateKey,
      uid: '',
      dateKey,
      usedCount: 0,
      limit,
      remaining: limit,
      resetAt: getTomorrowResetAt().toISOString(),
      createdAt: null,
      updatedAt: null,
    }
  }

  const data = snapshot.data()
  const usedCount = Number(data.usedCount || 0)
  const fallbackCount = Number(data.fallbackCount || 0)
  const externalAiCount = Number(data.externalAiCount || 0)
  const resolvedLimit = Number(data.limit || limit)

  return {
    ...data,
    id: snapshot.id,
    usedCount,
    fallbackCount,
    externalAiCount,
    limit: resolvedLimit,
    remaining: Math.max(resolvedLimit - usedCount, 0),
    resetAt: normalizeDate(data.resetAt),
    createdAt: normalizeDate(data.createdAt),
    updatedAt: normalizeDate(data.updatedAt),
  }
}

function normalizeLogSnapshot(snapshot) {
  const data = snapshot.data()
  return {
    ...data,
    id: data.id || snapshot.id,
    createdAt: normalizeDate(data.createdAt),
  }
}

function normalizeGenericDocSnapshot(snapshot) {
  const data = snapshot.data() || {}
  return {
    ...data,
    id: data.id || snapshot.id,
    createdAt: normalizeDate(data.createdAt),
    updatedAt: normalizeDate(data.updatedAt),
    firstSeenAt: normalizeDate(data.firstSeenAt),
    lastSeenAt: normalizeDate(data.lastSeenAt),
    resolvedAt: normalizeDate(data.resolvedAt),
    approvedAt: normalizeDate(data.approvedAt),
  }
}

function trimPreview(value, maxLength) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text
}

const ADMIN_AI_USAGE_QUERY_DESCRIPTIONS = {
  aiUsageLogs: 'collectionGroup(aiUsageLogs) lọc engine/environment/time scope',
  aiVocabularyDrafts: 'collection(aiVocabularyDrafts) orderBy(updatedAt desc)',
  knowledgeGaps: 'collection(knowledgeGaps) orderBy(lastSeenAt desc)',
}

function getAdminAiUsageQueryDescription(source) {
  return ADMIN_AI_USAGE_QUERY_DESCRIPTIONS[source] || source || 'AI usage'
}

function createAdminAiUsageQueryError(failures) {
  const normalizedFailures = Array.isArray(failures) ? failures.filter(Boolean) : [failures].filter(Boolean)
  const firstFailure = normalizedFailures[0] || {}
  const sourceList = normalizedFailures.map((failure) => failure.source).filter(Boolean)
  const queryDescriptions = sourceList.map(getAdminAiUsageQueryDescription)
  const messagePrefix = queryDescriptions.length
    ? `Không tải được ${queryDescriptions.join('; ')}.`
    : 'Không tải được AI usage.'
  const wrappedError = new Error(`${messagePrefix} ${firstFailure.error?.message || ''}`.trim())

  wrappedError.code = firstFailure.error?.code
  wrappedError.name = firstFailure.error?.name || 'AdminAiUsageQueryError'
  wrappedError.source = sourceList.join(', ')
  wrappedError.sources = sourceList
  wrappedError.queryDescriptions = queryDescriptions
  wrappedError.cause = firstFailure.error

  return wrappedError
}

function getAiUsageErrorQueryLabel(error) {
  if (Array.isArray(error?.queryDescriptions) && error.queryDescriptions.length) {
    return error.queryDescriptions.join('; ')
  }

  const sources = Array.isArray(error?.sources)
    ? error.sources
    : String(error?.source || '')
      .split(',')
      .map((source) => source.trim())
      .filter(Boolean)

  if (!sources.length) return 'AI usage'
  return sources.map(getAdminAiUsageQueryDescription).join('; ')
}

export function getAiDailyLimit(profile = null) {
  return profile?.role === USER_ROLES.ADMIN ? ADMIN_AI_DAILY_LIMIT : DEFAULT_AI_DAILY_LIMIT
}

export async function getTodayAiUsage(uid, options = {}) {
  if (!uid) return normalizeUsageSnapshot(null, getAiUsageDateKey(), options.limit)

  const dateKey = options.dateKey || getAiUsageDateKey()
  const limit = options.limit || DEFAULT_AI_DAILY_LIMIT
  const environment = options.environment || getPandaAnalyticsEnvironment()
  const snapshot = await getDoc(getUserAiDailyUsageRef(uid, dateKey, environment))
  const usage = normalizeUsageSnapshot(snapshot, dateKey, limit)

  return {
    ...usage,
    uid: usage.uid || uid,
  }
}

export async function canUseAiToday(uid, options = {}) {
  const usage = await getTodayAiUsage(uid, options)

  return {
    canUse: usage.usedCount < usage.limit,
    usage,
  }
}

export async function incrementAiUsage({ uid, action, limit = DEFAULT_AI_DAILY_LIMIT }) {
  if (!uid) throw Object.assign(new Error('Missing AI usage owner.'), { code: 'AI_USAGE_MISSING_UID' })

  const dateKey = getAiUsageDateKey()
  const environment = getPandaAnalyticsEnvironment()
  const usageRef = getUserAiDailyUsageRef(uid, dateKey, environment)
  const resetAt = Timestamp.fromDate(getTomorrowResetAt())
  const createdAtDate = getTodayDate()

  return runTransaction(firestoreDb, async (transaction) => {
    const snapshot = await transaction.get(usageRef)
    const existing = snapshot.exists() ? snapshot.data() : null
    const usedCount = Number(existing?.usedCount || 0)
    const resolvedLimit = Number(existing?.limit || limit)

    if (usedCount >= resolvedLimit) {
      throw Object.assign(new Error('Bạn đã dùng hết lượt hỏi hôm nay.'), {
        code: 'AI_QUOTA_EXHAUSTED',
      })
    }

    const nextData = {
      uid,
      dateKey,
      environment,
      engine: 'hanyu_panda',
      usedCount: usedCount + 1,
      limit: resolvedLimit,
      resetAt,
      updatedAt: serverTimestamp(),
    }

    if (snapshot.exists()) {
      transaction.update(usageRef, nextData)
    } else {
      transaction.set(usageRef, {
        ...nextData,
        createdAt: serverTimestamp(),
        resetAt: Timestamp.fromDate(getTomorrowResetAt(createdAtDate)),
      })
    }

    return {
      id: getPandaDailyUsageDocumentId(environment, dateKey),
      ...nextData,
      remaining: Math.max(resolvedLimit - usedCount - 1, 0),
      resetAt: getTomorrowResetAt().toISOString(),
      createdAt: existing?.createdAt || null,
      updatedAt: new Date().toISOString(),
    }
  })
}

export async function createAiUsageLog({
  uid,
  action,
  message,
  response,
  status,
  errorCode = null,
}) {
  if (!uid) return null

  const logRef = doc(getUserAiUsageLogsCollectionRef(uid))
  const dateKey = getAiUsageDateKey()
  const payload = {
    id: logRef.id,
    uid,
    dateKey,
    action: action || AI_TUTOR_ACTIONS.GENERAL_LEARNING_HELP,
    messagePreview: trimPreview(message, 240),
    responsePreview: trimPreview(response, 500),
    status: status === 'success' ? 'success' : 'error',
    errorCode: errorCode || null,
    createdAt: serverTimestamp(),
  }

  await setDoc(logRef, payload)
  return {
    ...payload,
    createdAt: new Date().toISOString(),
  }
}

export async function getRecentAiUsageLogs(uid, limitCount = 20) {
  if (!uid) return []

  const logsQuery = query(
    getUserAiUsageLogsCollectionRef(uid),
    orderBy('createdAt', 'desc'),
    limitQuery(limitCount),
  )
  const snapshot = await getDocs(logsQuery)
  return snapshot.docs.map(normalizeLogSnapshot)
}

export async function getAdminAiUsageSummary(options = {}) {
  const requestedLimit = Number(options.limitCount || 500)
  const limitCount = Math.min(Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 500, 1), 1000)
  const metricEnvironment = options.environment || getPandaAnalyticsEnvironment()
  const metricEngine = options.engine || 'hanyu_panda'
  const timeScope = options.timeScope || PANDA_MONITORING_TIME_SCOPES.TODAY
  const now = options.now || new Date()
  const resolvedScope = resolvePandaMonitoringTimeScope(timeScope, now)
  const logConstraints = [
    where('product', '==', 'hanyu_panda'),
  ]

  if (metricEnvironment !== PANDA_MONITORING_ENVIRONMENTS.ALL) {
    logConstraints.push(where('environment', '==', metricEnvironment))
  }
  if (resolvedScope.start) {
    logConstraints.push(where('createdAt', '>=', Timestamp.fromDate(resolvedScope.start)))
  }
  logConstraints.push(orderBy('createdAt', 'desc'), limitQuery(limitCount + 1))

  const logsQuery = query(
    collectionGroup(firestoreDb, COLLECTIONS.AI_USAGE_LOGS),
    ...logConstraints,
  )
  const draftsQuery = query(
    collection(firestoreDb, COLLECTIONS.AI_VOCABULARY_DRAFTS),
    orderBy('updatedAt', 'desc'),
    limitQuery(500),
  )
  const gapsQuery = query(
    collection(firestoreDb, 'knowledgeGaps'),
    orderBy('lastSeenAt', 'desc'),
    limitQuery(500),
  )

  const [logsResult, draftsResult, gapsResult] = await Promise.allSettled([
    getDocs(logsQuery),
    getDocs(draftsQuery),
    getDocs(gapsQuery),
  ])

  const failures = [
    logsResult.status === 'rejected' ? { source: 'aiUsageLogs', error: logsResult.reason } : null,
    draftsResult.status === 'rejected' ? { source: 'aiVocabularyDrafts', error: draftsResult.reason } : null,
    gapsResult.status === 'rejected' ? { source: 'knowledgeGaps', error: gapsResult.reason } : null,
  ].filter(Boolean)

  if (failures.length) {
    throw createAdminAiUsageQueryError(failures)
  }

  const logDocs = logsResult.value.docs
  const truncated = logDocs.length > limitCount
  const allLogs = logDocs.slice(0, limitCount).map(normalizeLogSnapshot)
  const drafts = draftsResult.value.docs.map(normalizeGenericDocSnapshot)
  const knowledgeGaps = gapsResult.value.docs.map(normalizeGenericDocSnapshot)

  const summary = createAdminPandaMonitoringSummary({
    logs: allLogs,
    dailyUsage: [],
    drafts,
    knowledgeGaps,
    environment: metricEnvironment,
    engine: metricEngine,
    timeScope,
    now,
  })

  return {
    ...summary,
    truncated,
    queryLimit: limitCount,
  }
}

export function getHanyuPandaTodaySummary(options = {}) {
  return getAdminAiUsageSummary({
    ...options,
    environment: options.environment || getPandaAnalyticsEnvironment(),
    engine: 'hanyu_panda',
    timeScope: PANDA_MONITORING_TIME_SCOPES.TODAY,
  })
}

export function getHanyuPandaSevenDaySummary(options = {}) {
  return getAdminAiUsageSummary({
    ...options,
    environment: options.environment || getPandaAnalyticsEnvironment(),
    engine: 'hanyu_panda',
    timeScope: PANDA_MONITORING_TIME_SCOPES.SEVEN_DAYS,
  })
}
export function normalizeAiUsageError(error) {
  const rawErrorText = `${error?.code || ''} ${error?.name || ''} ${error?.message || ''}`
  const queryLabel = getAiUsageErrorQueryLabel(error)

  if (/index|requires an index|failed-precondition/i.test(rawErrorText)) {
    return `Cần deploy Firestore index cho ${queryLabel}. Chạy "firebase deploy --only firestore:indexes" rồi tải lại trang.`
  }

  if (error?.code === 'AI_QUOTA_EXHAUSTED') {
    return 'Bạn đã dùng hết lượt hỏi hôm nay. Hãy quay lại vào ngày mai.'
  }

  if (/permission-denied/i.test(rawErrorText)) {
    return `Không có quyền đọc/ghi ${queryLabel}. Kiểm tra Firestore rules và tài khoản admin.`
  }

  if (/network|fetch|offline|unavailable|timeout|failed to fetch/i.test(rawErrorText)) {
    return 'Không kết nối được dịch vụ AI. Vui lòng kiểm tra mạng.'
  }

  return error?.message || 'Không thể xử lý lượt dùng AI lúc này.'
}
