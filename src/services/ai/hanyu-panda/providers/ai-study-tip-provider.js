import { resolvePandaWorkerEndpoint } from '../panda-worker-endpoint.js'
import { authenticatedWorkerFetch } from '../authenticated-worker-fetch.js'

const DEFAULT_TIMEOUT_MS = 8_000

function createRequestId() {
  return globalThis.crypto?.randomUUID?.()
    || 'study_tip_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9)
}

function safeFacts(facts = {}) {
  return {
    targetLessonId: facts.targetLessonId || null,
    targetLessonTitle: String(facts.targetLessonTitle || '').slice(0, 160),
    reasonCode: String(facts.reasonCode || '').slice(0, 80),
    weakQuestionCount: Math.max(0, Number(facts.weakQuestionCount || 0)),
    reviewDueCount: Math.max(0, Number(facts.reviewDueCount || 0)),
    recentIncorrectCount: Math.max(0, Number(facts.recentIncorrectCount || 0)),
    recentQuizScore: Math.max(0, Math.min(100, Number(facts.recentQuizScore || 0))),
    bestScore: Math.max(0, Math.min(100, Number(facts.bestScore || 0))),
  }
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function readHeader(response, name) {
  return cleanString(response?.headers?.get?.(name))
}

function retryAfterSeconds(response, payload) {
  const payloadValue = Number(payload?.retryAfterSeconds)
  if (Number.isFinite(payloadValue) && payloadValue > 0) {
    return Math.min(3_600, Math.ceil(payloadValue))
  }

  const headerValue = Number(readHeader(response, 'Retry-After'))
  return Number.isFinite(headerValue) && headerValue > 0
    ? Math.min(3_600, Math.ceil(headerValue))
    : null
}

function classifyResponseError(response, payload) {
  if (response?.status === 401) return 'authentication_required'
  if (response?.status === 403) {
    return cleanString(payload?.error) || 'request_forbidden'
  }
  if (response?.status === 429) return 'rate_limited'
  if (response?.status === 408 || response?.status === 504) return 'timeout'
  return cleanString(payload?.error)
    || `study_tip_http_${response?.status || 'unknown'}`
}

function createRequestLifecycle({
  signal = null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  deadlineAt = null,
} = {}) {
  const controller = new AbortController()
  const startedAt = Date.now()
  const parsedTimeout = Number(timeoutMs)
  const timeoutBudget = Number.isFinite(parsedTimeout) && parsedTimeout > 0
    ? Math.min(DEFAULT_TIMEOUT_MS, Math.floor(parsedTimeout))
    : DEFAULT_TIMEOUT_MS
  const suppliedDeadline = deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(Number(deadlineAt))
    ? Number(deadlineAt)
    : null
  const effectiveDeadlineAt = suppliedDeadline === null
    ? startedAt + timeoutBudget
    : Math.min(suppliedDeadline, startedAt + timeoutBudget)
  let timeoutTriggered = false

  const onAbort = () => {
    controller.abort(signal?.reason)
  }

  if (signal?.aborted) {
    onAbort()
  } else {
    signal?.addEventListener?.('abort', onAbort, { once: true })
  }

  const remaining = effectiveDeadlineAt - Date.now()
  const timeoutId = !controller.signal.aborted && remaining > 0
    ? setTimeout(() => {
      timeoutTriggered = true
      const error = new Error('Study tip request timed out')
      error.name = 'TimeoutError'
      error.code = 'timeout'
      controller.abort(error)
    }, remaining)
    : null

  if (!controller.signal.aborted && remaining <= 0) {
    timeoutTriggered = true
    const error = new Error('Study tip request deadline exceeded')
    error.name = 'TimeoutError'
    error.code = 'timeout'
    controller.abort(error)
  }

  return {
    signal: controller.signal,
    deadlineAt: effectiveDeadlineAt,
    wasTimeout: () => timeoutTriggered,
    cleanup() {
      if (timeoutId) clearTimeout(timeoutId)
      signal?.removeEventListener?.('abort', onAbort)
    },
  }
}

export async function requestDailyStudyTip(recommendation, {
  fetchImpl = globalThis.fetch,
  authenticatedFetchImpl = authenticatedWorkerFetch,
  getCurrentUser,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  deadlineAt = null,
  signal = null,
  requestId: suppliedRequestId = null,
  configuredUrl,
  isProduction = Boolean(import.meta.env?.PROD),
} = {}) {
  const endpoint = resolvePandaWorkerEndpoint('study-tip', configuredUrl, { isProduction })
  if (!endpoint.ok || typeof fetchImpl !== 'function') {
    return {
      ok: false,
      action: 'generate_daily_study_tip',
      error: endpoint.error || 'fetch_unavailable',
      validation: { status: 'rejected', errors: [endpoint.error || 'fetch_unavailable'] },
      meta: { requestId: null, provider: null, model: null, latencyMs: 0 },
    }
  }

  const lifecycle = createRequestLifecycle({
    signal,
    timeoutMs,
    deadlineAt,
  })
  const requestId = cleanString(suppliedRequestId) || createRequestId()
  const startedAt = Date.now()

  try {
    const response = await authenticatedFetchImpl(
      endpoint.url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: lifecycle.signal,
        body: JSON.stringify({
          action: 'generate_daily_study_tip',
          locale: 'vi',
          facts: safeFacts(recommendation.facts),
          allowedAction: {
            type: recommendation.allowedAction.type,
            targetId: recommendation.allowedAction.targetId,
          },
          requestId,
        }),
      },
      {
        fetchImpl,
        getCurrentUser,
        requestId,
        deadlineAt: lifecycle.deadlineAt,
      },
    )
    const text = await response.text()
    let payload = null
    try {
      payload = JSON.parse(text)
    } catch {
      payload = null
    }
    const responseRequestId = cleanString(payload?.meta?.requestId)
      || cleanString(payload?.requestId)
      || readHeader(response, 'X-Request-ID')
      || requestId
    const retryAfter = retryAfterSeconds(response, payload)

    if (!response.ok || !payload) {
      return {
        ok: false,
        action: 'generate_daily_study_tip',
        error: classifyResponseError(response, payload),
        validation: payload?.validation || { status: 'rejected', errors: ['invalid_response'] },
        meta: {
          requestId: responseRequestId,
          provider: payload?.meta?.provider || null,
          model: payload?.meta?.model || payload?.model?.name || null,
          latencyMs: Number(payload?.meta?.latencyMs || Date.now() - startedAt),
          timing: payload?.timing || null,
          cache: payload?.cache || null,
          retryAfterSeconds: retryAfter,
        },
      }
    }

    return {
      ...payload,
      meta: {
        ...(payload.meta || {}),
        requestId: responseRequestId,
        model: payload?.meta?.model || payload?.model?.name || null,
        latencyMs: Number(payload?.meta?.latencyMs || Date.now() - startedAt),
        timing: payload?.timing || null,
        cache: payload?.cache || null,
        retryAfterSeconds: retryAfter,
      },
    }
  } catch (error) {
    const timedOut = lifecycle.wasTimeout()
      || error?.name === 'TimeoutError'
      || error?.code === 'timeout'
    const authenticationError = [
      'authentication_required',
      'firebase_token_unavailable',
    ].includes(error?.code)

    return {
      ok: false,
      action: 'generate_daily_study_tip',
      error: timedOut
        ? 'timeout'
        : authenticationError
          ? error.code
          : lifecycle.signal.aborted
            ? 'aborted'
            : 'study_tip_network_error',
      validation: {
        status: 'rejected',
        errors: [
          timedOut
            ? 'timeout'
            : authenticationError
              ? error.code
              : lifecycle.signal.aborted
                ? 'aborted'
                : 'network_error',
        ],
      },
      meta: {
        requestId,
        provider: null,
        model: null,
        latencyMs: Math.max(0, Date.now() - startedAt),
      },
    }
  } finally {
    lifecycle.cleanup()
  }
}

export const __test__ = {
  classifyResponseError,
  createRequestLifecycle,
  retryAfterSeconds,
  safeFacts,
}
