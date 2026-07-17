import {
  PANDA_ENGINE,
  PANDA_INTENTS_CANONICAL,
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
  createRequestId,
  getPandaRuntimeEnvironment,
  normalizePandaIntent,
  normalizePandaSource,
} from '../panda-contract.js'
import {
  getPandaAnalyticsDateKey,
} from '../panda-analytics-time.js'

const SESSION_COUNTER_KEY = '__hanyu_panda_usage_counter__'
const MAX_OPERATION_LENGTH = 120
const MAX_ERROR_CODE_LENGTH = 160
const MAX_ERROR_MESSAGE_LENGTH = 500
const REMOTE_USAGE_LOGGING_ENV_KEY = 'VITE_HANYU_PANDA_REMOTE_USAGE_LOGGING'
const CONTROL_CHARACTER_RE = /[\u0000-\u001f\u007f]/g

const COLLECTIONS = Object.freeze({
  USERS: 'users',
  AI_DAILY_USAGE: 'aiDailyUsage',
  AI_USAGE_LOGS: 'aiUsageLogs',
})

function getSessionStore() {
  if (typeof globalThis === 'undefined') return null
  return globalThis.sessionStorage || null
}

function readEnvValue(key) {
  const value = import.meta.env?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

function isRemoteUsageLoggingEnabled() {
  const value = readEnvValue(REMOTE_USAGE_LOGGING_ENV_KEY).toLowerCase()
  if (!value) return true
  return !['0', 'false', 'no', 'off'].includes(value)
}

function normalizeNullableString(value, maxLength) {
  const text = String(value ?? '')
    .normalize('NFC')
    .replace(CONTROL_CHARACTER_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return text ? text.slice(0, maxLength) : null
}

function normalizeProvider({ externalAiUsed, provider, aiProvider }) {
  if (!externalAiUsed) return null

  return [provider, aiProvider].includes(PANDA_SOURCES.CLOUDFLARE_WORKERS_AI)
    ? PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    : null
}

function getFirestoreApi(adapter) {
  return adapter?.firestoreApi || {}
}

function getUsageLogsCollection(adapter, uid) {
  const { collection } = getFirestoreApi(adapter)
  const usersCollection = adapter?.collections?.users || COLLECTIONS.USERS
  const logsCollection = adapter?.collections?.aiUsageLogs || COLLECTIONS.AI_USAGE_LOGS

  if (!adapter?.db || typeof collection !== 'function' || !uid) return null
  return collection(adapter.db, usersCollection, uid, logsCollection)
}

export function getPandaDailyUsageDocumentId(environment, dateKey) {
  const normalizedEnvironment = [
    'development',
    'preview',
    'production',
    'legacy_unknown',
  ].includes(environment)
    ? environment
    : 'legacy_unknown'

  return `${normalizedEnvironment}_${String(dateKey || '').trim()}`
}

function getDailyUsageDoc(adapter, uid, dateKey, environment) {
  const { doc } = getFirestoreApi(adapter)
  const usersCollection = adapter?.collections?.users || COLLECTIONS.USERS
  const dailyUsageCollection = adapter?.collections?.aiDailyUsage || COLLECTIONS.AI_DAILY_USAGE

  if (!adapter?.db || typeof doc !== 'function' || !uid || !dateKey) return null

  return doc(
    adapter.db,
    usersCollection,
    uid,
    dailyUsageCollection,
    getPandaDailyUsageDocumentId(environment, dateKey),
  )
}

function normalizeCounter(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : 0
}

function normalizeMilliseconds(value) {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) && numberValue >= 0
    ? Math.round(numberValue)
    : 0
}

function normalizeReasonCodes(value) {
  if (!Array.isArray(value)) return []

  return [...new Set(
    value
      .map((item) => String(item || '').trim())
      .filter(Boolean),
  )].slice(0, 20)
}

function canonicalUsageStatus({
  status,
  validationStatus,
  timeout,
  rateLimited,
  errorCode,
}) {
  const value = String(status || '').trim()
  const validation = String(validationStatus || '').trim()
  const code = String(errorCode || '').toLowerCase()

  if (timeout || value === PANDA_STATUSES.TIMEOUT) return 'timeout'
  if (rateLimited || value === PANDA_STATUSES.RATE_LIMITED) return 'rate_limited'
  if (value === PANDA_STATUSES.CLARIFY) return 'clarify'
  if (
    value === PANDA_STATUSES.PENDING_REVIEW
    || validation === PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW
  ) return 'requires_review'
  if (
    value === PANDA_STATUSES.REJECTED
    || validation === PANDA_VALIDATION_STATUSES.REJECTED
  ) return 'rejected'
  if (value === PANDA_STATUSES.OFFLINE || value === PANDA_STATUSES.FALLBACK) return 'offline'
  if (/unauth|auth_required/.test(code)) return 'unauthorized'
  if (/forbidden|permission/.test(code)) return 'forbidden'
  if (/config|missing_.*key/.test(code)) return 'configuration_error'
  if (value === PANDA_STATUSES.ERROR) return 'offline'
  return 'success'
}

function canonicalUsageSource({ source, status, externalAiUsed }) {
  if (status === 'clarify') return 'clarification'
  if (status === 'requires_review') return PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  if ([
    'rejected',
    'timeout',
    'rate_limited',
    'offline',
    'unauthorized',
    'forbidden',
    'configuration_error',
  ].includes(status)) return PANDA_SOURCES.SAFE_FALLBACK
  if (status === 'success' && externalAiUsed) return PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  if (source === PANDA_SOURCES.OFFICIAL_FIRESTORE) return 'firestore_official'
  return source
}

function buildRemoteUsageLogPayload(payload, timestamp) {
  return {
    requestId: payload.requestId,
    uid: payload.uid,
    product: 'hanyu_panda',
    // FIX P0: engine identifies the Hanyu Panda product, not the provider.
    engine: PANDA_ENGINE,
    environment: payload.environment,
    route: payload.route,
    intent: payload.intent,
    direction: payload.direction,
    queryHash: payload.queryHash,
    canonicalKey: payload.canonicalKey,
    source: payload.source,
    status: payload.status,
    validationStatus: payload.validationStatus,
    verificationLevel: payload.verificationLevel,
    attempted: payload.attempted,
    successful: payload.successful,
    rejected: payload.rejected,
    failed: payload.failed,
    externalAiUsed: payload.externalAiUsed,
    provider: payload.provider,
    model: payload.model,
    modelAttempted: payload.modelAttempted,
    attemptCount: payload.attemptCount,
    retryUsed: payload.retryUsed,
    cacheHit: payload.cacheHit,
    cacheLayer: payload.cacheLayer,
    timeout: payload.timeout,
    rateLimited: payload.rateLimited,
    reasonCodes: payload.reasonCodes,
    warnings: payload.warnings,
    totalMs: payload.totalMs,
    modelMs: payload.modelMs,
    validationMs: payload.validationMs,
    draftId: payload.draftId,
    draftCreated: payload.draftCreated,
    draftPersistenceAttempted: payload.draftPersistenceAttempted,
    draftPersistenceFailed: payload.draftPersistenceFailed,
    draftPersistenceSkipped: payload.draftPersistenceSkipped,
    draftPersistenceSkippedReason: payload.draftPersistenceSkippedReason,
    draftPersistenceOperation: payload.draftPersistenceOperation,
    draftPersistenceErrorCode: payload.draftPersistenceErrorCode,
    draftPersistenceErrorMessage: payload.draftPersistenceErrorMessage,
    knowledgeGapId: payload.knowledgeGapId,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}

function getDraftDiagnosticUpdate(payload, timestamp) {
  return {
    draftId: payload.draftId,
    draftCreated: payload.draftCreated,
    draftPersistenceAttempted: payload.draftPersistenceAttempted,
    draftPersistenceFailed: payload.draftPersistenceFailed,
    draftPersistenceSkipped: payload.draftPersistenceSkipped,
    draftPersistenceSkippedReason: payload.draftPersistenceSkippedReason,
    draftPersistenceOperation: payload.draftPersistenceOperation,
    draftPersistenceErrorCode: payload.draftPersistenceErrorCode,
    draftPersistenceErrorMessage: payload.draftPersistenceErrorMessage,
    updatedAt: timestamp,
  }
}

function getDailyCounterIncrements(payload) {
  return {
    // usedCount remains a quota/submit counter, not the dashboard success KPI.
    usedCount: 1,
    fallbackCount: payload.source === PANDA_SOURCES.SAFE_FALLBACK ? 1 : 0,
    externalAiCount: payload.externalAiUsed ? 1 : 0,
    rejectedExternalAiCount: payload.externalAiUsed && payload.rejected ? 1 : 0,
  }
}

/**
 * FIX P0 - telemetry atomicity/idempotency:
 * - Usage log and daily quota are committed in one transaction.
 * - requestId is the idempotency key.
 * - A later persistence diagnostic update does not increment quota again.
 */
async function createRemoteUsageRecords(adapter, payload) {
  const { doc, runTransaction, serverTimestamp } = getFirestoreApi(adapter)
  const logsRef = getUsageLogsCollection(adapter, payload.uid)
  const dailyUsageRef = getDailyUsageDoc(
    adapter,
    payload.uid,
    payload.dateKey,
    payload.environment,
  )

  if (
    !logsRef
    || !dailyUsageRef
    || typeof doc !== 'function'
    || typeof runTransaction !== 'function'
    || typeof serverTimestamp !== 'function'
  ) {
    return { ok: true, skippedRemote: true, payload }
  }

  const logRef = doc(logsRef, payload.requestId)
  let created = false

  await runTransaction(adapter.db, async (transaction) => {
    const logSnapshot = await transaction.get(logRef)
    const timestamp = serverTimestamp()

    if (logSnapshot.exists()) {
      transaction.update(
        logRef,
        getDraftDiagnosticUpdate(payload, timestamp),
      )
      return
    }

    const dailyUsageSnapshot = await transaction.get(dailyUsageRef)
    const increments = getDailyCounterIncrements(payload)

    transaction.set(
      logRef,
      buildRemoteUsageLogPayload(payload, timestamp),
    )

    if (dailyUsageSnapshot.exists()) {
      const data = dailyUsageSnapshot.data()
      transaction.update(dailyUsageRef, {
        uid: payload.uid,
        dateKey: payload.dateKey,
        environment: payload.environment,
        engine: PANDA_ENGINE,
        usedCount: normalizeCounter(data.usedCount) + increments.usedCount,
        fallbackCount: normalizeCounter(data.fallbackCount) + increments.fallbackCount,
        externalAiCount: normalizeCounter(data.externalAiCount) + increments.externalAiCount,
        rejectedExternalAiCount:
          normalizeCounter(data.rejectedExternalAiCount)
          + increments.rejectedExternalAiCount,
        updatedAt: timestamp,
      })
    } else {
      transaction.set(dailyUsageRef, {
        uid: payload.uid,
        dateKey: payload.dateKey,
        environment: payload.environment,
        engine: PANDA_ENGINE,
        usedCount: increments.usedCount,
        fallbackCount: increments.fallbackCount,
        externalAiCount: increments.externalAiCount,
        rejectedExternalAiCount: increments.rejectedExternalAiCount,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    }

    created = true
  })

  return {
    ok: true,
    skippedRemote: false,
    created,
    payload,
  }
}

export function buildPandaUsagePayload({
  userId = null,
  intent = PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE,
  source = PANDA_SOURCES.NONE,
  status = PANDA_STATUSES.FALLBACK,
  answer = null,
  latencyMs = null,
  knowledgeGapId = null,
  draftId = null,
  draftCreated = null,
  draftPersistenceAttempted = null,
  draftPersistenceFailed = null,
  draftPersistenceSkipped = null,
  draftPersistenceSkippedReason = null,
  draftPersistenceOperation = null,
  draftPersistenceErrorCode = null,
  draftPersistenceErrorMessage = null,
  externalAiUsed = false,
  aiProvider = null,
  provider = null,
  model = null,
  validationStatus = null,
  errorCode = null,
  canonicalQuery = null,
  requestId = null,
  route = null,
  cacheHit = null,
  cacheLayer = null,
  modelAttempted = null,
  attemptCount = null,
  retryUsed = null,
  successful = null,
  rejected = null,
  failed = null,
  totalMs = null,
  modelMs = null,
  validationMs = null,
  rateLimited = null,
  timeout = null,
  rejectionReasons = null,
} = {}) {
  const canonicalIntent = normalizePandaIntent(intent)
  const canonicalSource = normalizePandaSource(source)
  const canonicalValidationStatus = validationStatus
    || answer?.validation?.status
    || PANDA_VALIDATION_STATUSES.NOT_APPLICABLE

  const timing = answer?.meta?.timing || answer?.timing || {}
  const cache = answer?.meta?.cache || answer?.cache || {}
  const resolvedTotalMs = normalizeMilliseconds(
    totalMs ?? timing.totalMs ?? latencyMs,
  )
  const resolvedStatus = canonicalUsageStatus({
    status,
    validationStatus: canonicalValidationStatus,
    timeout,
    rateLimited,
    errorCode,
  })
  const resolvedSource = canonicalUsageSource({
    source: canonicalSource,
    status: resolvedStatus,
    externalAiUsed,
  })
  const trustedSource = [
    'official',
    'firestore_official',
    PANDA_SOURCES.OFFICIAL_FIRESTORE,
    PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  ].includes(resolvedSource)

  const answerMeta = answer?.meta || {}
  const answerData = answer?.data || {}
  const resolvedDraftId = normalizeNullableString(
    draftId
      ?? answer?.draftId
      ?? answerMeta.draftId
      ?? answerData.draftId,
    160,
  )
  const resolvedDraftPersistenceAttempted = Boolean(
    draftPersistenceAttempted
      ?? answerMeta.draftPersistenceAttempted
      ?? answerData.draftPersistenceAttempted
      ?? false,
  )
  const resolvedDraftPersistenceFailed = Boolean(
    draftPersistenceFailed
      ?? answerMeta.draftPersistenceFailed
      ?? answerData.draftPersistenceFailed
      ?? false,
  )
  const resolvedDraftPersistenceSkipped = Boolean(
    draftPersistenceSkipped
      ?? answerMeta.draftPersistenceSkipped
      ?? answerData.draftPersistenceSkipped
      ?? false,
  )
  const resolvedDraftPersistenceSkippedReason = normalizeNullableString(
    draftPersistenceSkippedReason
      ?? answerMeta.draftPersistenceSkippedReason
      ?? answerData.draftPersistenceSkippedReason,
    MAX_ERROR_CODE_LENGTH,
  )
  const resolvedDraftPersistenceOperation = normalizeNullableString(
    draftPersistenceOperation
      ?? answerMeta.draftPersistenceOperation
      ?? answerData.draftPersistenceOperation
      ?? answerMeta.draftPersistenceContext?.operation
      ?? answerData.draftPersistenceContext?.operation,
    MAX_OPERATION_LENGTH,
  )
  const resolvedDraftPersistenceErrorCode = normalizeNullableString(
    draftPersistenceErrorCode
      ?? answerMeta.draftPersistenceErrorCode
      ?? answerData.draftPersistenceErrorCode,
    MAX_ERROR_CODE_LENGTH,
  )
  const resolvedDraftPersistenceErrorMessage = normalizeNullableString(
    draftPersistenceErrorMessage
      ?? answerMeta.draftPersistenceErrorMessage
      ?? answerData.draftPersistenceErrorMessage,
    MAX_ERROR_MESSAGE_LENGTH,
  )
  const resolvedDraftCreated = Boolean(
    resolvedDraftId
      && (
        draftCreated
        ?? answerMeta.draftCreated
        ?? answerData.draftCreated
        ?? false
      ),
  )

  const resolvedCacheHit = Boolean(
    cacheHit ?? cache.hit ?? answerMeta.cacheHit ?? false,
  )
  const resolvedExternalAiUsed = Boolean(
    externalAiUsed
      || resolvedSource === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  )
  const canonicalProvider = normalizeProvider({
    externalAiUsed: resolvedExternalAiUsed,
    provider,
    aiProvider,
  })
  const resolvedModelAttempted = Boolean(
    modelAttempted
      ?? answerMeta.modelAttempted
      ?? answerData.modelAttempted
      ?? (resolvedExternalAiUsed && !resolvedCacheHit),
  )
  const rawAttemptCount = Number(
    attemptCount
      ?? answerMeta.attemptCount
      ?? answerData.attemptCount
      ?? (resolvedModelAttempted ? 1 : 0),
  )
  const resolvedAttemptCount = resolvedModelAttempted
    ? Math.max(
      1,
      Math.min(
        2,
        Number.isFinite(rawAttemptCount) ? Math.floor(rawAttemptCount) : 1,
      ),
    )
    : 0
  const resolvedRetryUsed = Boolean(
    retryUsed
      ?? answerMeta.retryUsed
      ?? answerData.retryUsed
      ?? resolvedAttemptCount > 1,
  )
  const resolvedSuccessful = Boolean(
    successful ?? ['success', 'requires_review'].includes(resolvedStatus),
  )
  const resolvedRejected = Boolean(
    rejected ?? resolvedStatus === 'rejected',
  )
  const resolvedFailed = Boolean(
    failed ?? [
      'timeout',
      'rate_limited',
      'offline',
      'unauthorized',
      'forbidden',
      'configuration_error',
    ].includes(resolvedStatus),
  )

  return {
    requestId: requestId || answerMeta.requestId || createRequestId('panda_req'),
    uid: userId || null,
    engine: PANDA_ENGINE,
    environment: getPandaRuntimeEnvironment(),
    intent: canonicalIntent,
    direction: String(canonicalQuery?.direction || answer?.direction || '').trim() || null,
    queryHash: String(canonicalQuery?.queryHash || answerMeta.queryHash || '').trim().slice(0, 120) || null,
    canonicalKey: String(
      canonicalQuery?.phraseCandidateNoTone
      || canonicalQuery?.phraseCandidate
      || '',
    ).trim().slice(0, 240) || null,
    status: resolvedStatus,
    source: resolvedSource,
    attempted: true,
    successful: resolvedSuccessful,
    rejected: resolvedRejected,
    failed: resolvedFailed,
    externalAiUsed: resolvedExternalAiUsed,
    provider: canonicalProvider,
    model: resolvedModelAttempted && canonicalProvider
      ? (model || answer?.model || null)
      : null,
    modelAttempted: resolvedModelAttempted,
    attemptCount: resolvedAttemptCount,
    retryUsed: resolvedRetryUsed,
    validationStatus: canonicalValidationStatus,
    verificationLevel: trustedSource
      ? 'trusted'
      : (resolvedSource === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI ? 'ai_generated' : null),
    draftId: resolvedDraftId,
    draftCreated: resolvedDraftCreated,
    draftPersistenceAttempted: resolvedDraftPersistenceAttempted,
    draftPersistenceFailed: resolvedDraftPersistenceFailed,
    draftPersistenceSkipped: resolvedDraftPersistenceSkipped,
    draftPersistenceSkippedReason: resolvedDraftPersistenceSkippedReason,
    draftPersistenceOperation: resolvedDraftPersistenceOperation,
    draftPersistenceErrorCode: resolvedDraftPersistenceErrorCode,
    draftPersistenceErrorMessage: resolvedDraftPersistenceErrorMessage,
    knowledgeGapId: normalizeNullableString(knowledgeGapId, 140),
    route: normalizeNullableString(route || globalThis?.location?.pathname, 120),
    cacheHit: resolvedCacheHit,
    cacheLayer: normalizeNullableString(
      cacheLayer ?? cache.layer ?? answerMeta.cacheLayer,
      80,
    ),
    timeout: Boolean(timeout || resolvedStatus === 'timeout'),
    rateLimited: Boolean(rateLimited || resolvedStatus === 'rate_limited'),
    dateKey: getPandaAnalyticsDateKey(),
    totalMs: resolvedTotalMs,
    modelMs: normalizeMilliseconds(modelMs ?? timing.modelMs),
    validationMs: normalizeMilliseconds(validationMs ?? timing.validationMs),
    reasonCodes: normalizeReasonCodes(
      rejectionReasons
      || answer?.validation?.reasonCodes
      || answer?.validation?.errors,
    ),
    warnings: normalizeReasonCodes(answer?.validation?.warnings),
    createdAt: new Date().toISOString(),
  }
}

export function incrementLocalPandaUsage(intent = 'unknown') {
  const store = getSessionStore()
  if (!store) return 0

  const key = `${SESSION_COUNTER_KEY}:${getPandaAnalyticsDateKey()}:${intent}`
  const current = Number.parseInt(store.getItem(key) || '0', 10) || 0
  const next = current + 1
  store.setItem(key, String(next))
  return next
}

export async function logPandaUsage(options = {}) {
  incrementLocalPandaUsage(options.intent)

  const payload = buildPandaUsagePayload(options)
  const adapter = options.adapter

  if (!adapter?.db || !adapter?.firestoreApi || !payload.uid) {
    return { ok: true, skippedRemote: true, payload }
  }

  if (!isRemoteUsageLoggingEnabled()) {
    return {
      ok: true,
      skippedRemote: true,
      remoteDisabled: true,
      payload,
    }
  }

  return createRemoteUsageRecords(adapter, payload)
}
