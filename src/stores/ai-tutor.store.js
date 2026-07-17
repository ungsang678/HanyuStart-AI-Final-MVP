import { defineStore } from 'pinia'
import {
  collection,
  collectionGroup,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore'

import { USER_STATUSES } from '../constants/roles'
import {
  askHanyuPanda,
  prepareHanyuPandaRequest,
} from '../services/ai/hanyu-panda/panda-router-service'
import { createPandaAnswer } from '../services/ai/hanyu-panda/panda-answer-normalizer'
import { logPandaUsage } from '../services/ai/hanyu-panda/logging/panda-usage-service'
import {
  PANDA_ENGINE_VERSION,
  PANDA_INTENTS_CANONICAL,
  PANDA_SOURCES,
  PANDA_STATUSES,
  createRequestId,
} from '../services/ai/hanyu-panda/panda-contract'
import { firestoreDb } from '../services/firebase/firebase-app'
import { COLLECTIONS } from '../services/firestore/firestore-paths'
import { useAuthStore } from './auth.store'
import { useLearningStore } from './learning.store'

const PANDA_REQUEST_TIMEOUT_MS = 34_000
const MIN_TESTABLE_TIMEOUT_MS = 25

const pandaFirestoreAdapter = Object.freeze({
  db: firestoreDb,
  collections: {
    users: COLLECTIONS.USERS,
    aiDailyUsage: COLLECTIONS.AI_DAILY_USAGE,
    aiUsageLogs: COLLECTIONS.AI_USAGE_LOGS,
    lessons: COLLECTIONS.LESSONS,
    vocabularies: COLLECTIONS.VOCABULARIES,
    sentencePatterns: COLLECTIONS.SENTENCE_PATTERNS,
    dialogues: COLLECTIONS.DIALOGUES,
    knowledgeGaps: 'knowledgeGaps',
  },
  firestoreApi: {
    collection,
    collectionGroup,
    doc,
    getDocs,
    limit,
    query,
    runTransaction,
    serverTimestamp,
    setDoc,
    where,
  },
})

function sanitizeMessage(message) {
  return String(message || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500)
}

function createLifecycleReason({
  code = 'cancelled',
  message = 'Hanyu Panda request cancelled',
} = {}) {
  const error = new Error(message)
  error.name = code === 'timeout'
    ? 'TimeoutError'
    : 'AbortError'
  error.code = code
  return error
}

function isLifecycleError(error, signal = null) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'TimeoutError'
    || error?.code === 'aborted'
    || error?.code === 'timeout'
    || error?.code === 'superseded'
    || error?.code === 'cancelled'
    || error?.code === 'component_unmounted',
  )
}

function lifecycleCode(error, signal = null) {
  const reason = signal?.reason || error

  if (
    reason?.code === 'timeout'
    || reason?.name === 'TimeoutError'
  ) {
    return 'timeout'
  }

  return reason?.code || 'aborted'
}

function resolveRequestTimeout(value) {
  const parsed = Number(value)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return PANDA_REQUEST_TIMEOUT_MS
  }

  return Math.max(
    MIN_TESTABLE_TIMEOUT_MS,
    Math.min(parsed, PANDA_REQUEST_TIMEOUT_MS),
  )
}

const PANDA_RESULT_CACHE_LIMIT = 32
const PANDA_RESULT_CACHE_TTL_MS = 2 * 60 * 1000
const pandaResultCache = new Map()
const lifecycleByStore = new WeakMap()

function getStoreLifecycle(store) {
  let lifecycle = lifecycleByStore.get(store)

  if (!lifecycle) {
    lifecycle = {
      id: null,
      key: null,
      controller: null,
      promise: null,
      timeoutId: null,
      startedAt: 0,
      deadlineAt: 0,
    }

    lifecycleByStore.set(store, lifecycle)
  }

  return lifecycle
}

function clearLifecycleTimer(lifecycle) {
  if (lifecycle?.timeoutId) {
    clearTimeout(lifecycle.timeoutId)
    lifecycle.timeoutId = null
  }
}

function resetStoreLifecycle(store, requestId = null) {
  const lifecycle = getStoreLifecycle(store)

  if (requestId && lifecycle.id !== requestId) {
    return false
  }

  clearLifecycleTimer(lifecycle)

  lifecycle.id = null
  lifecycle.key = null
  lifecycle.controller = null
  lifecycle.promise = null
  lifecycle.startedAt = 0
  lifecycle.deadlineAt = 0

  store.activeRequestId = null
  store.activeRequestKey = null
  store.activeDeadlineAt = 0

  return true
}

function abortStoreLifecycle(
  store,
  {
    code = 'cancelled',
    resetState = true,
  } = {},
) {
  const lifecycle = getStoreLifecycle(store)

  if (lifecycle.controller && !lifecycle.controller.signal.aborted) {
    lifecycle.controller.abort(
      createLifecycleReason({
        code,
        message: `Hanyu Panda request ${code}`,
      }),
    )
  }

  clearLifecycleTimer(lifecycle)

  if (resetState) {
    store.isSending = false
    store.requestState = 'idle'
    store.requestKind = 'lookup'
  }

  return Boolean(lifecycle.id)
}

function normalizedRequestKey(uid, preparedRequest) {
  const query = preparedRequest?.canonicalQuery || {}

  return [
    String(uid || ''),
    `engine:${PANDA_ENGINE_VERSION}`,
    `schema:${query.schemaVersion || 'unknown'}`,
    `direction:${query.direction || 'unknown'}`,
    `a:${query.normalizedAccented || ''}`,
    `nt:${query.normalizedNoTone || ''}`,
  ].join('|')
}

function readCachedPandaResult(key, now = Date.now()) {
  const cached = pandaResultCache.get(key)
  if (!cached) return null

  if (cached.expiresAt <= now) {
    pandaResultCache.delete(key)
    return null
  }

  pandaResultCache.delete(key)
  pandaResultCache.set(key, cached)
  return cached.answer
}

function cloneCachedPandaResult(answer, requestId) {
  const resetOperationTelemetry = {
    requestId,
    cacheHit: true,
    cacheLayer: 'client_memory',
    externalAiUsed: false,
    aiProvider: null,
    provider: null,
    model: null,
    modelAttempted: false,
    attemptCount: 0,
    retryUsed: false,
    draftCreated: false,
    draftPersistenceAttempted: false,
    draftPersistenceFailed: false,
    draftPersistenceSkipped: false,
    draftPersistenceSkippedReason: null,
    draftPersistenceOperation: null,
    draftPersistenceErrorCode: null,
    draftPersistenceErrorMessage: null,
  }
  const cachedMeta = answer?.meta && typeof answer.meta === 'object'
    ? answer.meta
    : {}
  const cachedData = answer?.data && typeof answer.data === 'object'
    ? answer.data
    : null

  return {
    ...answer,
    ...resetOperationTelemetry,
    meta: {
      ...cachedMeta,
      ...resetOperationTelemetry,
      cache: {
        ...(cachedMeta.cache && typeof cachedMeta.cache === 'object'
          ? cachedMeta.cache
          : {}),
        hit: true,
        layer: 'client_memory',
      },
    },
    ...(cachedData
      ? {
        data: {
          ...cachedData,
          ...resetOperationTelemetry,
        },
      }
      : {}),
  }
}

function logCachedPandaResult({
  answer,
  logUsage,
  message,
  preparedRequest,
  requestId,
  uid,
}) {
  try {
    const draftId = answer?.draftId
      || answer?.meta?.draftId
      || answer?.data?.draftId
      || null

    Promise.resolve(logUsage({
      userId: uid,
      intent: answer?.intent
        || preparedRequest?.canonicalQuery?.canonicalIntent,
      source: answer?.source,
      status: answer?.status,
      message,
      answer,
      canonicalQuery: preparedRequest?.canonicalQuery || null,
      requestId,
      cacheHit: true,
      cacheLayer: 'client_memory',
      externalAiUsed: false,
      aiProvider: null,
      provider: null,
      model: null,
      modelAttempted: false,
      attemptCount: 0,
      retryUsed: false,
      draftId,
      draftCreated: false,
      draftPersistenceAttempted: false,
      draftPersistenceFailed: false,
      draftPersistenceSkipped: false,
      draftPersistenceSkippedReason: null,
      draftPersistenceOperation: null,
      draftPersistenceErrorCode: null,
      draftPersistenceErrorMessage: null,
      adapter: pandaFirestoreAdapter,
    })).catch((error) => {
      console.warn('[Hanyu Panda] Cache telemetry failed', {
        code: error?.code || null,
        name: error?.name || null,
      })
    })
  } catch (error) {
    console.warn('[Hanyu Panda] Cache telemetry failed', {
      code: error?.code || null,
      name: error?.name || null,
    })
  }
}

/**
 * FIX POST-PUBLISH OFFICIAL REUSE:
 * Chỉ cache ở tầng UI khi kết quả đến từ nguồn dữ liệu đáng tin cậy.
 *
 * Kết quả External AI hoặc pending draft không được giữ trong client-memory
 * vì cache này được đọc trước toàn bộ trusted lookup pipeline. Nếu giữ lại,
 * vocabulary vừa được admin duyệt có thể tiếp tục bị che bởi kết quả AI cũ.
 *
 * Worker vẫn có cache riêng, nên việc bỏ client cache cho AI không làm tăng
 * model call không cần thiết.
 */
function isCacheablePandaAnswer(answer) {
  if (
    !answer?.ok
    || answer?.status !== PANDA_STATUSES.SUCCESS
  ) {
    return false
  }

  return [
    PANDA_SOURCES.OFFICIAL_FIRESTORE,
    PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  ].includes(answer?.source)
}

function writeCachedPandaResult(key, answer, now = Date.now()) {
  if (!key || !isCacheablePandaAnswer(answer)) return

  pandaResultCache.delete(key)
  pandaResultCache.set(key, {
    answer,
    expiresAt: now + PANDA_RESULT_CACHE_TTL_MS,
  })

  while (pandaResultCache.size > PANDA_RESULT_CACHE_LIMIT) {
    pandaResultCache.delete(
      pandaResultCache.keys().next().value,
    )
  }
}

function getLessonRows(learningStore) {
  const currentDetail = learningStore.currentLessonDetail || null
  const currentLesson = currentDetail?.lesson || currentDetail || null

  const currentRow = currentLesson
    ? {
      lesson: currentLesson,
      vocabularies: currentDetail?.vocabularies || currentLesson.vocabularies || [],
      sentencePatterns: currentDetail?.sentencePatterns || currentLesson.sentencePatterns || [],
      dialogues: currentDetail?.dialogues || currentLesson.dialogues || [],
    }
    : null

  return [
    currentRow,
    ...(learningStore.recommendedLessons || []),
  ]
    .filter(Boolean)
    .map((row) => {
      const lesson = row.lesson || row
      return {
        ...row,
        lesson: {
          ...lesson,
          id: lesson.id || lesson.lessonId,
          lessonId: lesson.lessonId || lesson.id,
          title: lesson.titleVi
            || lesson.titleHanzi
            || lesson.title
            || lesson.id,
          titleVi: lesson.titleVi,
        },
      }
    })
}

const REQUEST_STATES = new Set([
  'idle',
  'validating',
  'searching_official',
  'searching_local',
  'checking_pending_draft',
  'calling_external_ai',
  'validating_ai_result',
  'success',
  'clarify',
  'pending_review',
  'fallback',
  'rejected',
  'timeout',
  'rate_limited',
  'offline',
  'error',
])

function normalizeRequestProgress(progress = {}) {
  const state = typeof progress === 'string'
    ? progress
    : progress.state

  return {
    state: REQUEST_STATES.has(state)
      ? state
      : 'validating',
    kind: progress.kind === 'translation'
      ? 'translation'
      : 'lookup',
    requestId: progress.requestId || null,
  }
}

function completionState(answer) {
  if (!answer) return 'error'

  if (REQUEST_STATES.has(answer.status)) {
    return answer.status
  }

  return answer.ok ? 'success' : 'fallback'
}

function buildTimeoutAnswer({
  requestId,
  latencyMs,
} = {}) {
  return createPandaAnswer({
    ok: false,
    type: 'vocabulary',
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    source: PANDA_SOURCES.SAFE_FALLBACK,
    status: PANDA_STATUSES.TIMEOUT,
    confidence: 'low',
    title: 'Hanyu Panda phản hồi quá thời gian',
    intro: 'Yêu cầu đã được dừng để tránh trạng thái chờ vô hạn.',
    answer: 'Vui lòng thử lại với một từ hoặc cụm từ ngắn hơn.',
    fallbackUsed: true,
    shouldLogGap: false,
    error: {
      code: 'timeout',
    },
    requestId,
    latencyMs,
    meta: {
      requestId,
      latencyMs,
    },
  })
}

function raceWithSignal(promise, signal) {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason
      || createLifecycleReason({ code: 'aborted' }),
    )
  }

  return new Promise((resolve, reject) => {
    let settled = false

    const cleanup = () => {
      signal?.removeEventListener?.('abort', onAbort)
    }

    const finishResolve = (value) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }

    const finishReject = (error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }

    const onAbort = () => {
      finishReject(
        signal.reason
        || createLifecycleReason({ code: 'aborted' }),
      )
    }

    signal?.addEventListener?.(
      'abort',
      onAbort,
      { once: true },
    )

    Promise.resolve(promise)
      .then(finishResolve, finishReject)
  })
}

function requestKindFromPrepared(preparedRequest) {
  return preparedRequest?.canonicalQuery?.canonicalIntent
    === PANDA_INTENTS_CANONICAL.TRANSLATION
    || preparedRequest?.intentResult?.canonicalIntent
      === PANDA_INTENTS_CANONICAL.TRANSLATION
    ? 'translation'
    : 'lookup'
}

export const useAiTutorStore = defineStore('aiTutor', {
  state: () => ({
    result: null,
    isSending: false,
    requestState: 'idle',
    requestKind: 'lookup',
    activeRequestToken: 0,
    activeRequestId: null,
    activeRequestKey: null,
    activeDeadlineAt: 0,
    error: '',
  }),

  actions: {
    clearError() {
      this.error = ''
    },

    cancelPendingRequest(reason = 'cancelled') {
      const cancelled = abortStoreLifecycle(this, {
        code: reason,
        resetState: true,
      })

      if (cancelled) {
        this.activeRequestToken += 1
      }

      resetStoreLifecycle(this)
      return cancelled
    },

    buildContext() {
      const learningStore = useLearningStore()
      return {
        lessons: getLessonRows(learningStore),
      }
    },

    requestPanda(
      message,
      {
        askPanda = askHanyuPanda,
        logUsage = logPandaUsage,
        timeoutMs = PANDA_REQUEST_TIMEOUT_MS,
      } = {},
    ) {
      const authStore = useAuthStore()
      const uid = authStore.profile?.uid
        || authStore.firebaseUser?.uid
        || ''
      const safeMessage = sanitizeMessage(message)

      if (!safeMessage) return Promise.resolve(null)

      if (!uid || !authStore.isAuthenticated) {
        this.error = 'Bạn cần đăng nhập để dùng Hanyu Panda.'
        this.requestState = 'error'
        return Promise.reject(new Error(this.error))
      }

      if (authStore.profile?.status === USER_STATUSES.BLOCKED) {
        this.error = 'Tài khoản của bạn chưa thể dùng Hanyu Panda.'
        this.requestState = 'error'
        return Promise.reject(new Error(this.error))
      }

      const preparedRequest = prepareHanyuPandaRequest(safeMessage)
      const requestKey = normalizedRequestKey(uid, preparedRequest)
      const lifecycle = getStoreLifecycle(this)
      const requestId = createRequestId('panda_ui')

      const cachedResult = readCachedPandaResult(requestKey)

      if (cachedResult) {
        const cachedAnswer = cloneCachedPandaResult(
          cachedResult,
          requestId,
        )

        this.clearError()
        this.result = cachedAnswer
        this.requestState = completionState(cachedAnswer)
        this.requestKind = cachedAnswer.intent === PANDA_INTENTS_CANONICAL.TRANSLATION
          ? 'translation'
          : 'lookup'
        logCachedPandaResult({
          answer: cachedAnswer,
          logUsage,
          message: safeMessage,
          preparedRequest,
          requestId,
          uid,
        })
        return Promise.resolve(cachedAnswer)
      }

      if (
        lifecycle.promise
        && lifecycle.key === requestKey
        && !lifecycle.controller?.signal.aborted
      ) {
        return lifecycle.promise
      }

      if (lifecycle.id) {
        abortStoreLifecycle(this, {
          code: 'superseded',
          resetState: false,
        })
      }

      const controller = new AbortController()
      const resolvedTimeoutMs = resolveRequestTimeout(timeoutMs)
      const startedAt = Date.now()
      const deadlineAt = startedAt + resolvedTimeoutMs
      const requestToken = this.activeRequestToken + 1

      lifecycle.id = requestId
      lifecycle.key = requestKey
      lifecycle.controller = controller
      lifecycle.startedAt = startedAt
      lifecycle.deadlineAt = deadlineAt
      lifecycle.timeoutId = setTimeout(() => {
        if (!controller.signal.aborted) {
          controller.abort(
            createLifecycleReason({
              code: 'timeout',
              message: 'Hanyu Panda request timed out',
            }),
          )
        }
      }, resolvedTimeoutMs)

      this.activeRequestToken = requestToken
      this.activeRequestId = requestId
      this.activeRequestKey = requestKey
      this.activeDeadlineAt = deadlineAt
      this.clearError()
      this.result = null
      this.isSending = true
      this.requestState = 'validating'
      this.requestKind = requestKindFromPrepared(preparedRequest)

      const requestPromise = (async () => {
        try {
          const answer = await raceWithSignal(
            askPanda({
              message: safeMessage,
              userId: uid,
              context: this.buildContext(),
              adapter: pandaFirestoreAdapter,
              signal: controller.signal,
              requestId,
              deadlineAt,
              timeoutMs: resolvedTimeoutMs,
              preparedRequest,
              onProgress: (progress) => {
                const current = getStoreLifecycle(this)

                if (
                  current.id !== requestId
                  || controller.signal.aborted
                ) {
                  return
                }

                const normalized = normalizeRequestProgress(progress)

                if (
                  normalized.requestId
                  && normalized.requestId !== requestId
                ) {
                  return
                }

                this.requestState = normalized.state
                this.requestKind = normalized.kind
              },
            }),
            controller.signal,
          )

          const current = getStoreLifecycle(this)

          if (
            current.id !== requestId
            || controller.signal.aborted
          ) {
            return null
          }

          this.requestState = completionState(answer)
          this.result = answer || null
          writeCachedPandaResult(requestKey, answer)
          return answer
        } catch (error) {
          const current = getStoreLifecycle(this)

          if (isLifecycleError(error, controller.signal)) {
            const code = lifecycleCode(error, controller.signal)

            if (
              code === 'timeout'
              && current.id === requestId
            ) {
              const timeoutAnswer = buildTimeoutAnswer({
                requestId,
                latencyMs: Date.now() - startedAt,
              })

              this.result = timeoutAnswer
              this.requestState = PANDA_STATUSES.TIMEOUT
              this.error = ''
              return timeoutAnswer
            }

            return null
          }

          if (current.id === requestId) {
            console.error('[Hanyu Panda] Request failed', {
              code: error?.code,
              name: error?.name,
              message: error?.message,
            })

            this.error = 'Hanyu Panda chưa thể trả lời lúc này. Vui lòng thử lại.'
            this.requestState = 'error'
          }

          throw new Error(
            this.error
            || 'Hanyu Panda chưa thể trả lời lúc này.',
          )
        } finally {
          const current = getStoreLifecycle(this)

          if (current.id === requestId) {
            this.isSending = false
            resetStoreLifecycle(this, requestId)
          }
        }
      })()

      lifecycle.promise = requestPromise
      return requestPromise
    },
  },
})

export const __test__ = {
  normalizeRequestProgress,
  completionState,
  normalizedRequestKey,
  readCachedPandaResult,
  cloneCachedPandaResult,
  writeCachedPandaResult,
  isCacheablePandaAnswer,
  raceWithSignal,
  resolveRequestTimeout,
  getStoreLifecycle,
  abortStoreLifecycle,
  clearResultCache() {
    pandaResultCache.clear()
  },
  clearLifecycle(store) {
    abortStoreLifecycle(store, {
      code: 'cancelled',
      resetState: true,
    })
    resetStoreLifecycle(store)
  },
  PANDA_REQUEST_TIMEOUT_MS,
}
