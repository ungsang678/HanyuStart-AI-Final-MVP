import {
  PANDA_ENGINE,
  PANDA_ENGINE_VERSION,
  PANDA_INTENTS_CANONICAL,
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
  createRequestId,
  getPandaRuntimeEnvironment,
  normalizePandaIntent,
  normalizePandaSource,
} from '../panda-contract.js'

const SESSION_COUNTER_KEY = '__hanyu_panda_usage_counter__'
const MAX_MESSAGE_PREVIEW = 160
const MAX_ANSWER_PREVIEW = 240
const REMOTE_USAGE_LOGGING_ENV_KEY = 'VITE_HANYU_PANDA_REMOTE_USAGE_LOGGING'

const COLLECTIONS = Object.freeze({
  USERS: 'users',
  AI_DAILY_USAGE: 'aiDailyUsage',
  AI_USAGE_LOGS: 'aiUsageLogs',
})

const LEGACY_AI_ACTIONS = Object.freeze({
  EXPLAIN_VOCABULARY: 'explain_vocabulary',
  EXPLAIN_PATTERN: 'explain_pattern',
  CREATE_SHORT_DIALOGUE: 'create_short_dialogue',
  SUGGEST_REVIEW_PLAN: 'suggest_review_plan',
  GENERAL_LEARNING_HELP: 'general_learning_help',
})

const PANDA_INTENT_ACTION_MAP = Object.freeze({
  vocabulary: LEGACY_AI_ACTIONS.EXPLAIN_VOCABULARY,
  phrase: LEGACY_AI_ACTIONS.EXPLAIN_VOCABULARY,
  translation: LEGACY_AI_ACTIONS.GENERAL_LEARNING_HELP,
  grammar: LEGACY_AI_ACTIONS.EXPLAIN_PATTERN,
  practice: LEGACY_AI_ACTIONS.CREATE_SHORT_DIALOGUE,
  review: LEGACY_AI_ACTIONS.SUGGEST_REVIEW_PLAN,
  out_of_scope: LEGACY_AI_ACTIONS.GENERAL_LEARNING_HELP,
})

function getSessionStore() {
  if (typeof globalThis === 'undefined') return null
  return globalThis.sessionStorage || null
}

function getDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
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

function clip(value = '', length = MAX_MESSAGE_PREVIEW) {
  const text = String(value || '').trim()
  return text.length > length ? `${text.slice(0, length)}…` : text
}

function previewFromAnswer(answer) {
  if (!answer) return ''
  return clip([answer.intro, answer.answer, answer.title].filter(Boolean).join(' '), MAX_ANSWER_PREVIEW)
}

function normalizeProvider({ externalAiUsed, provider, aiProvider }) {
  if (!externalAiUsed) return null
  return provider === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI || aiProvider === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    ? PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
    : null
}

function normalizeLegacyAction(intent = PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE) {
  return PANDA_INTENT_ACTION_MAP[intent] || LEGACY_AI_ACTIONS.GENERAL_LEARNING_HELP
}

function normalizeLegacyStatus(status = PANDA_STATUSES.FALLBACK) {
  return status === PANDA_STATUSES.SUCCESS || status === PANDA_STATUSES.PENDING_REVIEW ? 'success' : 'error'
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
  const normalizedEnvironment = ['development', 'preview', 'production', 'legacy_unknown'].includes(environment)
    ? environment
    : 'legacy_unknown'
  return normalizedEnvironment + '_' + String(dateKey || '').trim()
}

function getDailyUsageDoc(adapter, uid, dateKey, environment) {
  const { doc } = getFirestoreApi(adapter)
  const usersCollection = adapter?.collections?.users || COLLECTIONS.USERS
  const dailyUsageCollection = adapter?.collections?.aiDailyUsage || COLLECTIONS.AI_DAILY_USAGE
  if (!adapter?.db || typeof doc !== 'function' || !uid || !dateKey) return null
  return doc(adapter.db, usersCollection, uid, dailyUsageCollection, getPandaDailyUsageDocumentId(environment, dateKey))
}

function normalizeCounter(value) {
  const numberValue = Number(value || 0)
  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : 0
}

async function createRemoteUsageLog(adapter, payload) {
  const { doc, setDoc, serverTimestamp } = getFirestoreApi(adapter)
  const logsRef = getUsageLogsCollection(adapter, payload.uid)
  if (!logsRef || typeof doc !== 'function' || typeof setDoc !== 'function') {
    return { ok: true, skippedRemote: true, payload }
  }

  const logRef = doc(logsRef)
  const createdAt = typeof serverTimestamp === 'function' ? serverTimestamp() : new Date().toISOString()
  const remotePayload = {
    id: logRef.id,
    requestId: payload.requestId,
    uid: payload.uid,
    engine: payload.engine,
    engineVersion: payload.engineVersion,
    environment: payload.environment,
    mode: payload.mode,
    intent: payload.intent,
    status: payload.status,
    source: payload.source,
    externalAiUsed: payload.externalAiUsed,
    provider: payload.provider,
    model: payload.model,
    validationStatus: payload.validationStatus,
    draftId: payload.draftId,
    knowledgeGapId: payload.knowledgeGapId,
    latencyMs: payload.latencyMs,
    errorCode: payload.errorCode,
    dateKey: payload.dateKey,
    createdAt,

    action: normalizeLegacyAction(payload.intent),
    messagePreview: clip(payload.messagePreview, 240),
    responsePreview: clip(payload.answerPreview, 500),
    legacyStatus: normalizeLegacyStatus(payload.status),
    pandaStatus: payload.status,
    fallbackUsed: payload.fallbackUsed,
    gapLogged: payload.gapLogged,
    geminiUsed: payload.geminiUsed,
    aiProvider: payload.provider,
  }

  await setDoc(logRef, remotePayload)
  return { ok: true, skippedRemote: false, payload: { ...remotePayload, createdAt: payload.createdAt } }
}

async function updateRemoteDailyUsage(adapter, payload) {
  const { runTransaction, serverTimestamp } = getFirestoreApi(adapter)
  const dailyUsageRef = getDailyUsageDoc(adapter, payload.uid, payload.dateKey, payload.environment)
  if (!dailyUsageRef || typeof runTransaction !== 'function' || typeof serverTimestamp !== 'function') {
    return { ok: true, skippedRemote: true, payload }
  }

  const fallbackIncrement = payload.status === PANDA_STATUSES.FALLBACK || payload.status === PANDA_STATUSES.REJECTED ? 1 : 0
  const externalAiIncrement = payload.externalAiUsed ? 1 : 0
  const rejectedExternalIncrement = payload.externalAiUsed && payload.status === PANDA_STATUSES.REJECTED ? 1 : 0

  await runTransaction(adapter.db, async (transaction) => {
    const snapshot = await transaction.get(dailyUsageRef)
    const updatedAt = serverTimestamp()
    if (snapshot.exists()) {
      const data = snapshot.data()
      transaction.update(dailyUsageRef, {
        uid: payload.uid,
        dateKey: payload.dateKey,
        environment: payload.environment,
        engine: payload.engine,
        usedCount: normalizeCounter(data.usedCount) + 1,
        fallbackCount: normalizeCounter(data.fallbackCount) + fallbackIncrement,
        externalAiCount: normalizeCounter(data.externalAiCount) + externalAiIncrement,
        rejectedExternalAiCount: normalizeCounter(data.rejectedExternalAiCount) + rejectedExternalIncrement,
        updatedAt,
      })
      return
    }

    transaction.set(dailyUsageRef, {
      uid: payload.uid,
      dateKey: payload.dateKey,
      environment: payload.environment,
      engine: payload.engine,
      usedCount: 1,
      fallbackCount: fallbackIncrement,
      externalAiCount: externalAiIncrement,
      rejectedExternalAiCount: rejectedExternalIncrement,
      createdAt: updatedAt,
      updatedAt,
    })
  })

  return { ok: true, skippedRemote: false, payload }
}

async function createRemoteUsageRecords(adapter, payload) {
  const [logResult, dailyUsageResult] = await Promise.all([
    createRemoteUsageLog(adapter, payload),
    updateRemoteDailyUsage(adapter, payload),
  ])

  return {
    ok: logResult.ok && dailyUsageResult.ok,
    skippedRemote: logResult.skippedRemote && dailyUsageResult.skippedRemote,
    payload: logResult.payload || payload,
    dailyUsage: dailyUsageResult,
  }
}

export function buildPandaUsagePayload({
  userId = null,
  intent = PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE,
  source = PANDA_SOURCES.NONE,
  status = PANDA_STATUSES.FALLBACK,
  message = '',
  answer = null,
  latencyMs = null,
  fallbackUsed = false,
  gapLogged = false,
  knowledgeGapId = null,
  draftId = null,
  geminiUsed = false,
  externalAiUsed = false,
  aiProvider = null,
  provider = null,
  model = null,
  validationStatus = null,
  errorCode = null,
} = {}) {
  const canonicalIntent = normalizePandaIntent(intent)
  const canonicalSource = normalizePandaSource(source)
  const canonicalProvider = normalizeProvider({ externalAiUsed, provider, aiProvider })
  const canonicalValidationStatus = validationStatus || answer?.validation?.status || PANDA_VALIDATION_STATUSES.NOT_APPLICABLE

  return {
    requestId: answer?.meta?.requestId || createRequestId('panda_req'),
    uid: userId || null,
    engine: PANDA_ENGINE,
    engineVersion: PANDA_ENGINE_VERSION,
    environment: getPandaRuntimeEnvironment(),
    mode: answer?.mode || 'lookup',
    intent: canonicalIntent,
    status,
    source: canonicalSource,
    externalAiUsed: Boolean(externalAiUsed),
    provider: canonicalProvider,
    model: canonicalProvider ? (model || answer?.model || null) : null,
    validationStatus: canonicalValidationStatus,
    draftId: draftId || answer?.draftId || null,
    knowledgeGapId: knowledgeGapId || null,
    latencyMs: typeof latencyMs === 'number' ? Math.max(0, Math.round(latencyMs)) : 0,
    errorCode: errorCode || null,
    dateKey: getDateKey(),
    messagePreview: clip(message, MAX_MESSAGE_PREVIEW),
    answerPreview: previewFromAnswer(answer),
    fallbackUsed: Boolean(fallbackUsed),
    gapLogged: Boolean(gapLogged),
    geminiUsed: Boolean(geminiUsed),
    createdAt: new Date().toISOString(),
  }
}

export function incrementLocalPandaUsage(intent = 'unknown') {
  const store = getSessionStore()
  if (!store) return 0
  const key = `${SESSION_COUNTER_KEY}:${getDateKey()}:${intent}`
  const current = Number.parseInt(store.getItem(key) || '0', 10) || 0
  const next = current + 1
  store.setItem(key, String(next))
  return next
}

export async function logPandaUsage({
  userId,
  intent,
  source,
  status,
  message = '',
  answer = null,
  latencyMs = null,
  fallbackUsed = false,
  gapLogged = false,
  knowledgeGapId = null,
  draftId = null,
  geminiUsed = false,
  externalAiUsed = false,
  aiProvider = null,
  provider = null,
  model = null,
  validationStatus = null,
  errorCode = null,
  adapter = null,
} = {}) {
  incrementLocalPandaUsage(intent)

  const payload = buildPandaUsagePayload({
    userId,
    intent,
    source,
    status,
    message,
    answer,
    latencyMs,
    fallbackUsed,
    gapLogged,
    knowledgeGapId,
    draftId,
    geminiUsed,
    externalAiUsed,
    aiProvider,
    provider,
    model,
    validationStatus,
    errorCode,
  })

  if (!adapter?.db || !adapter?.firestoreApi || !payload.uid) return { ok: true, skippedRemote: true, payload }
  if (!isRemoteUsageLoggingEnabled()) return { ok: true, skippedRemote: true, remoteDisabled: true, payload }
  return createRemoteUsageRecords(adapter, payload)
}
