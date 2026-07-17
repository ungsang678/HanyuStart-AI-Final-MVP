import {
  validateVocabularyCandidate,
  VOCABULARY_VALIDATION_OUTCOMES,
  VOCABULARY_VALIDATOR_VERSION,
} from '../panda-vocabulary-validation.js'
import {
  PANDA_DIRECTIONS,
  PANDA_INTENTS_CANONICAL,
  PANDA_QUERY_SCHEMA_VERSION,
  PANDA_SOURCES,
  createPandaCanonicalQueryHash,
  createRequestId,
} from '../panda-contract.js'
import {
  normalizePandaAccentedText,
  normalizePandaNoToneText,
} from '../knowledge/panda-data-normalizer.js'
import { resolvePandaWorkerEndpoint } from '../panda-worker-endpoint.js'
import { authenticatedWorkerFetch } from '../authenticated-worker-fetch.js'

const DEFAULT_AI_PROVIDER = PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
const DEFAULT_TIMEOUT_MS = 34_000
const MIN_TIMEOUT_MS = 1

const WORKER_STATUSES = Object.freeze({
  SUCCESS: 'success',
  REQUIRES_REVIEW: 'requires_review',
  REJECTED: 'rejected',
  PROVIDER_ERROR: 'provider_error',
  OFFLINE: 'offline',
})

const SAFE_FALLBACK_SOURCE = 'safe_fallback'

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeAiProvider(provider, engine = '') {
  const normalized = cleanString(provider || engine)
  return normalized === DEFAULT_AI_PROVIDER
    ? normalized
    : DEFAULT_AI_PROVIDER
}

function normalizeAiEngine(engine, provider = '') {
  return normalizeAiProvider(engine, provider)
}

function normalizeWorkerSource(source, { ok = false } = {}) {
  const normalized = cleanString(source)
  if (normalized) return normalized
  return ok ? DEFAULT_AI_PROVIDER : SAFE_FALLBACK_SOURCE
}

function normalizeAiModel(model) {
  const normalized = cleanString(model)
  return normalized ? normalized.slice(0, 160) : null
}

function normalizeLatency(startedAt) {
  return Math.max(0, Math.round(Date.now() - startedAt))
}

function classifyHttpError(response, payload) {
  if (response?.status === 429) return 'rate_limited'
  if (response?.status === 408 || response?.status === 504) return 'timeout'
  if (response?.status === 401) return 'authentication_required'
  if (response?.status === 403) {
    const errorCode = cleanString(payload?.error)
    return errorCode === 'email_not_verified'
      ? errorCode
      : errorCode || 'request_forbidden'
  }

  // FIX FRONTEND-422-01:
  // Worker mới phân loại output model sai cấu trúc là HTTP 502.
  // Giữ đúng error code từ Worker để UI/telemetry không nhầm với semantic 422.
  if (response?.status === 502) {
    return cleanString(payload?.error) || 'provider_invalid_response'
  }

  return cleanString(payload?.error)
    || `proxy_http_${response?.status || 'unknown'}`
}

function readResponseHeader(response, name) {
  return cleanString(response?.headers?.get?.(name))
}

function parseRetryAfterSeconds(response, payload, now = Date.now()) {
  const payloadValue = Number(payload?.retryAfterSeconds)
  if (Number.isFinite(payloadValue) && payloadValue > 0) {
    return Math.min(3_600, Math.ceil(payloadValue))
  }

  const header = readResponseHeader(response, 'Retry-After')
  if (!header) return null

  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(3_600, Math.ceil(seconds))
  }

  const retryAt = Date.parse(header)
  if (!Number.isFinite(retryAt)) return null

  return Math.min(
    3_600,
    Math.max(1, Math.ceil((retryAt - now) / 1_000)),
  )
}

function normalizeTiming(timing = {}) {
  if (!timing || typeof timing !== 'object') return null

  const result = {}
  for (const key of [
    'totalMs',
    'authMs',
    'rateLimitMs',
    'parseMs',
    'cacheMs',
    'modelMs',
    'validationMs',
  ]) {
    const value = Number(timing[key])
    if (Number.isFinite(value) && value >= 0) {
      result[key] = Math.round(value)
    }
  }

  return Object.keys(result).length ? result : null
}

function normalizeCacheMeta(cache = {}) {
  if (!cache || typeof cache !== 'object') return null

  return {
    hit: Boolean(cache.hit),
    layer: cleanString(cache.layer) || 'none',
  }
}

function normalizeModelUsage(usage = {}) {
  if (!usage || typeof usage !== 'object') return null

  const result = {}
  for (const key of [
    'prompt_tokens',
    'completion_tokens',
    'total_tokens',
    'inputTokens',
    'outputTokens',
    'totalTokens',
  ]) {
    const value = Number(usage[key])
    if (Number.isFinite(value) && value >= 0) {
      result[key] = Math.round(value)
    }
  }

  return Object.keys(result).length ? result : null
}

function buildWorkerResponseMeta({
  response,
  payload,
  fallbackRequestId,
  latencyMs,
  now = Date.now(),
} = {}) {
  const modelPayload = payload?.model
  const provider = normalizeAiProvider(
    payload?.provider,
    payload?.engine,
  )
  const engine = normalizeAiEngine(
    payload?.engine,
    payload?.provider,
  )
  const model = normalizeAiModel(
    payload?.aiModel
    || modelPayload?.name
    || modelPayload,
  )

  // FIX FRONTEND-422-02:
  // Giữ nguyên metadata canonical/source/engine từ Worker. Trước đây provider
  // chỉ đọc payload.provider nên Monitoring có thể hiện "unknown · model".
  return {
    provider,
    engine,
    source: normalizeWorkerSource(payload?.source, {
      ok: payload?.ok === true,
    }),
    workerStatus: cleanString(payload?.status) || null,
    model,
    requestId: cleanString(payload?.requestId)
      || readResponseHeader(response, 'X-Request-ID')
      || fallbackRequestId,
    latencyMs,
    timing: normalizeTiming(payload?.timing),
    cache: normalizeCacheMeta(payload?.cache),
    promptVersion: cleanString(modelPayload?.promptVersion) || null,
    modelUsage: normalizeModelUsage(modelPayload?.usage),
    retryAfterSeconds: parseRetryAfterSeconds(response, payload, now),
    verificationLevel: cleanString(
      payload?.verificationLevel
      || payload?.validation?.verificationLevel,
    ) || null,
    externalAiUsed: Boolean(
      payload?.externalAiUsed
      || payload?.inferenceAttempted,
    ),
    canonicalQuery: payload?.canonicalQuery
      && typeof payload.canonicalQuery === 'object'
      && !Array.isArray(payload.canonicalQuery)
      ? payload.canonicalQuery
      : null,
    queryHash: cleanString(payload?.queryHash) || null,
    canonicalKey: cleanString(payload?.canonicalKey) || null,
    direction: cleanString(payload?.direction) || null,
    attemptCount: Math.max(0, Math.round(Number(payload?.attemptCount) || 0)),
    retryUsed: Boolean(payload?.retryUsed),
    firstAttemptError: cleanString(payload?.firstAttemptError) || null,
    firstAttemptModelMs: Math.max(0, Math.round(Number(payload?.firstAttemptModelMs) || 0)),
    retryAttemptModelMs: Math.max(0, Math.round(Number(payload?.retryAttemptModelMs) || 0)),
  }
}

function createAbortReason({
  name = 'AbortError',
  message = 'Request aborted',
  code = 'aborted',
} = {}) {
  const error = new Error(message)
  error.name = name
  error.code = code
  return error
}

function isAbortLike(error, signal = null) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'TimeoutError'
    || error?.code === 'aborted'
    || error?.code === 'timeout',
  )
}

async function readJsonResponse(response, signal = null) {
  try {
    return {
      ok: true,
      data: await response.json(),
    }
  } catch (error) {
    if (isAbortLike(error, signal)) {
      throw signal?.reason || error
    }

    return {
      ok: false,
      error: 'invalid_json',
    }
  }
}

function canonicalTokens(value, containsChinese) {
  const normalized = cleanString(value)
  if (!normalized) return []
  if (containsChinese) return [normalized]
  return normalized.split(/\s+/u).filter(Boolean)
}

function buildCanonicalQuery(input) {
  if (input && typeof input === 'object') {
    const phraseCandidate = cleanString(
      input.phraseCandidate
      || input.normalizedAccented
      || input.displayQuery
      || input.rawQuery,
    )

    const containsChinese = typeof input.containsChinese === 'boolean'
      ? input.containsChinese
      : /[\u3400-\u9fff\uf900-\ufaff]/u.test(phraseCandidate)
    const containsLatin = typeof input.containsLatin === 'boolean'
      ? input.containsLatin
      : /\p{Script=Latin}/u.test(phraseCandidate)

    const schemaVersion = Number.isFinite(Number(input.schemaVersion))
      ? Number(input.schemaVersion)
      : PANDA_QUERY_SCHEMA_VERSION

    const normalizedAccented = normalizePandaAccentedText(
      input.normalizedAccented || phraseCandidate,
    )

    const normalizedNoTone = normalizePandaNoToneText(
      input.normalizedNoTone
      || input.phraseCandidateNoTone
      || phraseCandidate,
    )

    const direction = input.direction
      || (
        containsChinese
          ? PANDA_DIRECTIONS.ZH_TO_VI
          : PANDA_DIRECTIONS.VI_TO_ZH
      )

    const rawQuery = cleanString(
      input.rawQuery
      || input.displayQuery
      || phraseCandidate,
    )
    const displayQuery = cleanString(
      input.displayQuery
      || input.rawQuery
      || phraseCandidate,
    )
    const phraseCandidateNoTone = containsChinese
      ? phraseCandidate
      : normalizedNoTone

    const canonicalQuery = {
      ...input,
      schemaVersion,
      rawQuery,
      displayQuery,
      nfcQuery: cleanString(input.nfcQuery)
        || rawQuery.normalize('NFC'),
      phraseCandidate,
      phraseCandidateNoTone,
      normalizedAccented,
      normalizedNoTone,
      tokens: Array.isArray(input.tokens)
        ? input.tokens
        : canonicalTokens(phraseCandidate, containsChinese),
      tokensNoTone: Array.isArray(input.tokensNoTone)
        ? input.tokensNoTone
        : canonicalTokens(phraseCandidateNoTone, containsChinese),
      detectedScript: cleanString(input.detectedScript)
        || (
          containsChinese && containsLatin
            ? 'mixed'
            : containsChinese
              ? 'hanzi'
              : containsLatin
                ? 'latin'
                : 'empty'
        ),
      detectedLanguage: cleanString(input.detectedLanguage)
        || (
          containsChinese && containsLatin
            ? 'mixed'
            : containsChinese
              ? 'zh'
              : containsLatin
                ? 'vi'
                : 'unknown'
        ),
      containsChinese,
      containsLatin,
      direction,
      intent: cleanString(input.intent)
        || 'vocabulary_lookup',
      canonicalIntent: cleanString(input.canonicalIntent)
        || PANDA_INTENTS_CANONICAL.VOCABULARY,
      isNoToneInput: typeof input.isNoToneInput === 'boolean'
        ? input.isNoToneInput
        : (
          !containsChinese
          && Boolean(phraseCandidate)
          && phraseCandidate === normalizedNoTone
        ),
      intentConfidence: Number.isFinite(Number(input.intentConfidence))
        ? Number(input.intentConfidence)
        : 0.72,
      intentReason: cleanString(input.intentReason)
        || 'short_vietnamese_vocabulary_candidate',
      extractionRule: cleanString(input.extractionRule)
        || 'direct_provider_input',
      extractionConfidence: Number.isFinite(Number(input.extractionConfidence))
        ? Number(input.extractionConfidence)
        : 0.96,
    }

    return {
      ...canonicalQuery,
      queryHash: cleanString(input.queryHash)
        || createPandaCanonicalQueryHash(canonicalQuery),
    }
  }

  const phraseCandidate = cleanString(input)
  const containsChinese = /[\u3400-\u9fff\uf900-\ufaff]/u
    .test(phraseCandidate)
  const containsLatin = /\p{Script=Latin}/u.test(phraseCandidate)
  const normalizedAccented = normalizePandaAccentedText(phraseCandidate)
  const normalizedNoTone = normalizePandaNoToneText(phraseCandidate)
  const direction = containsChinese
    ? PANDA_DIRECTIONS.ZH_TO_VI
    : PANDA_DIRECTIONS.VI_TO_ZH

  const canonicalQuery = {
    schemaVersion: PANDA_QUERY_SCHEMA_VERSION,
    rawQuery: phraseCandidate,
    displayQuery: phraseCandidate,
    nfcQuery: phraseCandidate.normalize('NFC'),
    phraseCandidate,
    phraseCandidateNoTone: containsChinese
      ? phraseCandidate
      : normalizedNoTone,
    normalizedAccented,
    normalizedNoTone,
    tokens: canonicalTokens(phraseCandidate, containsChinese),
    tokensNoTone: canonicalTokens(
      containsChinese ? phraseCandidate : normalizedNoTone,
      containsChinese,
    ),
    detectedScript: containsChinese && containsLatin
      ? 'mixed'
      : containsChinese
        ? 'hanzi'
        : containsLatin
          ? 'latin'
          : 'empty',
    detectedLanguage: containsChinese && containsLatin
      ? 'mixed'
      : containsChinese
        ? 'zh'
        : containsLatin
          ? 'vi'
          : 'unknown',
    containsChinese,
    containsLatin,
    direction,
    intent: 'vocabulary_lookup',
    canonicalIntent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    isNoToneInput: !containsChinese
      && Boolean(phraseCandidate)
      && phraseCandidate === normalizedNoTone,
    intentConfidence: 0.72,
    intentReason: 'short_vietnamese_vocabulary_candidate',
    extractionRule: 'direct_provider_input',
    extractionConfidence: 0.96,
  }

  return {
    ...canonicalQuery,
    queryHash: createPandaCanonicalQueryHash(canonicalQuery),
  }
}

function resolveTimeoutBudget({
  timeoutMs = DEFAULT_TIMEOUT_MS,
  deadlineAt = null,
  now = Date.now(),
} = {}) {
  const parsedTimeout = Number(timeoutMs)
  const requestedBudget = Number.isFinite(parsedTimeout) && parsedTimeout > 0
    ? parsedTimeout
    : DEFAULT_TIMEOUT_MS

  const hasDeadline = deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(Number(deadlineAt))

  if (!hasDeadline) {
    return Math.max(MIN_TIMEOUT_MS, Math.floor(requestedBudget))
  }

  const remaining = Math.floor(Number(deadlineAt) - now)
  if (remaining <= 0) return 0

  return Math.max(
    MIN_TIMEOUT_MS,
    Math.min(Math.floor(requestedBudget), remaining),
  )
}

function createAbortContext({
  externalSignal = null,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  deadlineAt = null,
} = {}) {
  const controller = new AbortController()
  const budgetMs = resolveTimeoutBudget({ timeoutMs, deadlineAt })
  let timeoutTriggered = false
  let externalAbortTriggered = false

  const onExternalAbort = () => {
    externalAbortTriggered = true
    controller.abort(
      externalSignal?.reason
      || createAbortReason({
        name: 'AbortError',
        message: 'Request aborted by caller',
        code: 'aborted',
      }),
    )
  }

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort()
    } else {
      externalSignal.addEventListener(
        'abort',
        onExternalAbort,
        { once: true },
      )
    }
  }

  let timeoutId = null

  if (!controller.signal.aborted && budgetMs > 0) {
    timeoutId = setTimeout(() => {
      timeoutTriggered = true
      controller.abort(
        createAbortReason({
          name: 'TimeoutError',
          message: 'AI vocabulary request timed out',
          code: 'timeout',
        }),
      )
    }, budgetMs)
  }

  if (!controller.signal.aborted && budgetMs <= 0) {
    timeoutTriggered = true
    controller.abort(
      createAbortReason({
        name: 'TimeoutError',
        message: 'AI vocabulary request deadline exceeded',
        code: 'timeout',
      }),
    )
  }

  return {
    signal: controller.signal,
    budgetMs,
    wasTimeout: () => timeoutTriggered,
    wasExternalAbort: () => externalAbortTriggered,
    cleanup() {
      if (timeoutId) clearTimeout(timeoutId)
      externalSignal?.removeEventListener?.(
        'abort',
        onExternalAbort,
      )
    },
  }
}

function createAbortedResult({
  requestId,
  startedAt,
  timedOut,
  requestAttempted,
} = {}) {
  return {
    ok: false,
    error: timedOut ? 'timeout' : 'aborted',
    aborted: true,
    timeout: Boolean(timedOut),
    provider: DEFAULT_AI_PROVIDER,
    model: null,
    requestId: requestId || null,
    latencyMs: normalizeLatency(startedAt || Date.now()),
    externalAiUsed: false,
    requestAttempted: Boolean(requestAttempted),
  }
}

export async function callAiVocabularyLookup(
  queryOrCanonical,
  {
    fetchImpl = globalThis.fetch,
    authenticatedFetchImpl = authenticatedWorkerFetch,
    getCurrentUser,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    deadlineAt = null,
    signal = null,
    requestId: suppliedRequestId = null,
  } = {},
) {
  const canonicalQuery = buildCanonicalQuery(queryOrCanonical)
  const candidate = cleanString(canonicalQuery.phraseCandidate)
  const requestId = cleanString(suppliedRequestId)
    || createRequestId('panda_vocab')
  const startedAt = Date.now()

  if (!candidate) {
    return {
      ok: false,
      error: 'empty_query',
      externalAiUsed: false,
      requestAttempted: false,
      requestId,
      latencyMs: 0,
    }
  }

  if (signal?.aborted) {
    const timedOut = signal.reason?.code === 'timeout'
      || signal.reason?.name === 'TimeoutError'

    return createAbortedResult({
      requestId,
      startedAt,
      timedOut,
      requestAttempted: false,
    })
  }

  const vocabularyEndpoint = resolvePandaWorkerEndpoint('vocabulary')

  if (!vocabularyEndpoint.ok) {
    return {
      ok: false,
      error: vocabularyEndpoint.error,
      externalAiUsed: false,
      requestAttempted: false,
      requestId,
      latencyMs: 0,
    }
  }

  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      error: 'network_error',
      externalAiUsed: false,
      requestAttempted: false,
      requestId,
      latencyMs: 0,
    }
  }

  const abortContext = createAbortContext({
    externalSignal: signal,
    timeoutMs,
    deadlineAt,
  })

  const hasDeadline = deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(Number(deadlineAt))

  const effectiveDeadlineAt = hasDeadline
    ? Number(deadlineAt)
    : startedAt + abortContext.budgetMs

  if (abortContext.signal.aborted) {
    const result = createAbortedResult({
      requestId,
      startedAt,
      timedOut: abortContext.wasTimeout(),
      requestAttempted: false,
    })
    abortContext.cleanup()
    return result
  }

  let requestAttempted = false

  try {
    requestAttempted = true

    const response = await authenticatedFetchImpl(
      vocabularyEndpoint.url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          type: 'vocabulary_lookup',
          query: canonicalQuery,
          validationVersion: VOCABULARY_VALIDATOR_VERSION,
          requestId,
        }),
        signal: abortContext.signal,
      },
      {
        fetchImpl,
        getCurrentUser,
        requestId,
        deadlineAt: effectiveDeadlineAt,
      },
    )

    const parsed = await readJsonResponse(
      response,
      abortContext.signal,
    )

    const latencyMs = normalizeLatency(startedAt)

    if (!parsed.ok) {
      const error = response?.ok
        ? parsed.error
        : classifyHttpError(response, null)

      return {
        ok: false,
        error,
        provider: DEFAULT_AI_PROVIDER,
        model: null,
        status: response?.status || null,
        requestId: readResponseHeader(response, 'X-Request-ID')
          || requestId,
        latencyMs,
        retryAfterSeconds: parseRetryAfterSeconds(response, null),
        externalAiUsed: false,
        requestAttempted: true,
      }
    }

    const workerMeta = buildWorkerResponseMeta({
      response,
      payload: parsed.data,
      fallbackRequestId: requestId,
      latencyMs,
    })

    const workerStatus = cleanString(parsed.data?.status)
    const workerError = cleanString(parsed.data?.error)
    const isReviewResponse = response.status === 202
      || workerStatus === WORKER_STATUSES.REQUIRES_REVIEW
    const isRejectedResponse = response.status === 422
      || workerStatus === WORKER_STATUSES.REJECTED
    const isProviderErrorResponse = response.status === 502
      || workerStatus === WORKER_STATUSES.PROVIDER_ERROR
      || (
        workerStatus === WORKER_STATUSES.OFFLINE
        && workerError === 'provider_invalid_response'
      )

    const validatorVersionMismatch = Number(
      parsed.data?.validation?.validatorVersion || 0,
    ) !== VOCABULARY_VALIDATOR_VERSION

    // FIX FRONTEND-422-03:
    // Xử lý semantic 422 trước khi kiểm tra data. Response rejected hợp lệ có
    // data=null; code cũ return ở nhánh "!data" nên làm mất mapping riêng 422.
    if (isRejectedResponse) {
      return {
        ok: false,
        error: workerError || 'invalid_response',
        data: null,
        status: response.status,
        eligibleForDraft: false,
        validation: parsed.data?.validation || null,
        workerValidation: parsed.data?.validation || null,
        validatorVersionMismatch,
        ...workerMeta,
        requestAttempted: true,
      }
    }

    // FIX FRONTEND-422-04:
    // HTTP 502 provider_invalid_response là lỗi output upstream, không phải
    // semantic rejection và không được chạy local validator với data=null.
    if (isProviderErrorResponse) {
      return {
        ok: false,
        error: workerError || 'provider_invalid_response',
        data: null,
        status: response.status,
        eligibleForDraft: false,
        validation: parsed.data?.validation || null,
        workerValidation: parsed.data?.validation || null,
        validatorVersionMismatch,
        ...workerMeta,
        requestAttempted: true,
      }
    }

    if (!response.ok && !isReviewResponse) {
      return {
        ok: false,
        error: classifyHttpError(response, parsed.data),
        data: parsed.data?.data || null,
        status: response.status,
        eligibleForDraft: Boolean(parsed.data?.eligibleForDraft),
        validation: parsed.data?.validation || null,
        workerValidation: parsed.data?.validation || null,
        validatorVersionMismatch,
        ...workerMeta,
        requestAttempted: true,
      }
    }

    if (!parsed.data?.data) {
      return {
        ok: false,
        error: workerError || 'proxy_failed',
        data: null,
        status: response.status,
        eligibleForDraft: Boolean(parsed.data?.eligibleForDraft),
        validation: parsed.data?.validation || null,
        workerValidation: parsed.data?.validation || null,
        validatorVersionMismatch,
        ...workerMeta,
        requestAttempted: true,
      }
    }

    // FIX FRONTEND-422-05:
    // Frontend chỉ revalidate bằng ai_runtime để bắt lỗi cấu trúc chắc chắn.
    // Không được dùng draft/publish mode và không chặn trusted_evidence_missing.
    const localValidation = validateVocabularyCandidate(
      parsed.data.data,
      {
        canonicalQuery: workerMeta.canonicalQuery || canonicalQuery,
        validationMode: 'ai_runtime',
      },
    )

    if (
      isReviewResponse
      || localValidation.validation.status
        === VOCABULARY_VALIDATION_OUTCOMES.REQUIRES_REVIEW
    ) {
      return {
        ok: false,
        error: 'requires_review',
        data: localValidation.data,
        status: response.status,
        eligibleForDraft: Boolean(
          parsed.data?.eligibleForDraft
          && localValidation.eligibleForDraft,
        ),
        validation: localValidation.validation,
        workerValidation: parsed.data?.validation || null,
        validatorVersionMismatch,
        ...workerMeta,
        requestAttempted: true,
      }
    }

    if (!localValidation.acceptedForLearner) {
      return {
        ok: false,
        error: 'invalid_response',
        data: localValidation.data,
        status: response.status,
        eligibleForDraft: false,
        validation: localValidation.validation,
        workerValidation: parsed.data?.validation || null,
        validatorVersionMismatch,
        ...workerMeta,
        requestAttempted: true,
      }
    }

    return {
      ok: true,
      data: localValidation.data,
      status: response.status,
      eligibleForDraft: Boolean(
        parsed.data?.eligibleForDraft
        && localValidation.eligibleForDraft,
      ),
      validation: localValidation.validation,
      workerValidation: parsed.data?.validation || null,
      validatorVersionMismatch,
      ...workerMeta,
      verificationLevel: localValidation.validation.verificationLevel
        || workerMeta.verificationLevel
        || null,
      requestAttempted: true,
    }
  } catch (error) {
    const aborted = isAbortLike(error, abortContext.signal)

    if (aborted) {
      return createAbortedResult({
        requestId,
        startedAt,
        timedOut: abortContext.wasTimeout()
          || error?.code === 'timeout'
          || error?.name === 'TimeoutError',
        requestAttempted,
      })
    }

    if (
      error?.code === 'authentication_required'
      || error?.code === 'firebase_token_unavailable'
    ) {
      return {
        ok: false,
        error: error.code,
        provider: DEFAULT_AI_PROVIDER,
        model: null,
        requestId,
        latencyMs: normalizeLatency(startedAt),
        externalAiUsed: false,
        requestAttempted: false,
      }
    }

    return {
      ok: false,
      error: 'network_error',
      provider: DEFAULT_AI_PROVIDER,
      model: null,
      requestId,
      latencyMs: normalizeLatency(startedAt),
      externalAiUsed: false,
      requestAttempted,
    }
  } finally {
    abortContext.cleanup()
  }
}

export const __test__ = Object.freeze({
  buildCanonicalQuery,
  buildWorkerResponseMeta,
  classifyHttpError,
  createAbortContext,
  normalizeWorkerSource,
  parseRetryAfterSeconds,
  resolveTimeoutBudget,
  DEFAULT_TIMEOUT_MS,
})
