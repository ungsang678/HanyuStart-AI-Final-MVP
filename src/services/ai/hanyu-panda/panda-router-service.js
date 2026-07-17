import {
  classifyPandaIntent,
  PANDA_INTENTS,
} from './panda-intent-service.js'

import {
  extractPandaEntities,
  finalizeCanonicalPandaQuery,
} from './panda-entity-service.js'

import {
  answerHanziLookup,
  answerPublishedLessonContentLookup,
  answerVocabularyLookupWithAiFallback,
} from './panda-dictionary-service.js'

import {
  answerBasicTranslation,
} from './panda-translation-service.js'

import {
  answerGrammarExplanation,
} from './panda-grammar-service.js'

import {
  answerDialogueGeneration,
} from './panda-dialogue-service.js'

import {
  answerReviewSuggestion,
} from './panda-review-service.js'

import {
  answerSmallTalk,
} from './panda-conversation-service.js'

import {
  normalizePandaAnswer,
} from './panda-answer-normalizer.js'

import {
  buildSafeFallbackAnswer,
  buildOutOfScopeAnswer,
} from './panda-fallback-service.js'

import {
  logPandaUsage,
} from './logging/panda-usage-service.js'

import {
  logPandaKnowledgeGap,
} from './logging/panda-knowledge-gap-service.js'

import {
  PANDA_STATUSES,
  createRequestId,
} from './panda-contract.js'

const MAX_MESSAGE_LENGTH = 500
const DEFAULT_REQUEST_TIMEOUT_MS = 34_000

function sanitizeMessage(message = '') {
  return String(message || '')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH)
}

function createLifecycleError({
  code = 'aborted',
  message = 'Hanyu Panda request aborted',
} = {}) {
  const error = new Error(message)
  error.name = code === 'timeout'
    ? 'TimeoutError'
    : 'AbortError'
  error.code = code
  return error
}

function normalizeLifecycleReason(reason, fallbackCode = 'aborted') {
  if (reason instanceof Error) {
    if (!reason.code) {
      reason.code = reason.name === 'TimeoutError'
        ? 'timeout'
        : fallbackCode
    }
    return reason
  }

  return createLifecycleError({
    code: fallbackCode,
    message: String(reason || 'Hanyu Panda request aborted'),
  })
}

export function isPandaLifecycleError(error, signal = null) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'TimeoutError'
    || error?.code === 'aborted'
    || error?.code === 'timeout'
    || error?.code === 'superseded'
    || error?.code === 'component_unmounted'
    || error?.code === 'cancelled',
  )
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return

  throw normalizeLifecycleReason(
    signal.reason,
    signal.reason?.name === 'TimeoutError'
      ? 'timeout'
      : 'aborted',
  )
}

function resolveDeadlineAt({
  deadlineAt = null,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  now = Date.now(),
} = {}) {
  const parsedDeadline = Number(deadlineAt)
  const hasDeadline = deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(parsedDeadline)

  if (hasDeadline) {
    return parsedDeadline
  }

  const parsedTimeout = Number(timeoutMs)
  const safeTimeout = Number.isFinite(parsedTimeout) && parsedTimeout > 0
    ? parsedTimeout
    : DEFAULT_REQUEST_TIMEOUT_MS

  return now + safeTimeout
}

function createLifecycleScope({
  externalSignal = null,
  deadlineAt = null,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
} = {}) {
  const controller = new AbortController()
  const resolvedDeadlineAt = resolveDeadlineAt({
    deadlineAt,
    timeoutMs,
  })
  let timeoutTriggered = false

  const onExternalAbort = () => {
    controller.abort(
      externalSignal?.reason
      || createLifecycleError({
        code: 'aborted',
        message: 'Hanyu Panda request aborted by caller',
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

  const remainingMs = Math.floor(
    resolvedDeadlineAt - Date.now(),
  )

  let timeoutId = null

  if (!controller.signal.aborted && remainingMs <= 0) {
    timeoutTriggered = true
    controller.abort(
      createLifecycleError({
        code: 'timeout',
        message: 'Hanyu Panda request deadline exceeded',
      }),
    )
  } else if (!controller.signal.aborted) {
    timeoutId = setTimeout(() => {
      timeoutTriggered = true
      controller.abort(
        createLifecycleError({
          code: 'timeout',
          message: 'Hanyu Panda request timed out',
        }),
      )
    }, remainingMs)
  }

  return {
    signal: controller.signal,
    deadlineAt: resolvedDeadlineAt,
    wasTimeout: () => timeoutTriggered,
    cleanup() {
      if (timeoutId) clearTimeout(timeoutId)
      externalSignal?.removeEventListener?.(
        'abort',
        onExternalAbort,
      )
    },
  }
}

function raceWithLifecycle(promise, signal) {
  throwIfAborted(signal)

  return new Promise((resolve, reject) => {
    let settled = false

    const finishResolve = (value) => {
      if (settled) return
      settled = true
      signal?.removeEventListener?.('abort', onAbort)
      resolve(value)
    }

    const finishReject = (error) => {
      if (settled) return
      settled = true
      signal?.removeEventListener?.('abort', onAbort)
      reject(error)
    }

    const onAbort = () => {
      finishReject(
        normalizeLifecycleReason(
          signal?.reason,
          signal?.reason?.name === 'TimeoutError'
            ? 'timeout'
            : 'aborted',
        ),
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

function logSafeWarning(label, error) {
  if (!import.meta.env?.DEV) return

  console.warn(label, {
    code: error?.code,
    name: error?.name,
    message: error?.message,
  })
}

async function safeLogPandaUsage(payload) {
  try {
    return await logPandaUsage(payload)
  } catch (error) {
    logSafeWarning(
      '[Hanyu Panda] Usage logging skipped',
      error,
    )

    return {
      ok: false,
      skippedRemote: true,
    }
  }
}

async function safeLogPandaKnowledgeGap(payload) {
  try {
    return await logPandaKnowledgeGap(payload)
  } catch (error) {
    logSafeWarning(
      '[Hanyu Panda] Knowledge gap logging skipped',
      error,
    )

    return {
      ok: false,
      skippedRemote: true,
    }
  }
}

function notifyProgress(onProgress, signal, payload) {
  if (signal?.aborted || typeof onProgress !== 'function') return

  try {
    onProgress(payload)
  } catch {
    // UI progress observers cannot alter request execution.
  }
}

async function tryAnswerByIntent({
  intent,
  message,
  entities,
  canonicalQuery,
  userId,
  context,
  adapter,
  onProgress,
  signal,
  requestId,
  deadlineAt,
}) {
  throwIfAborted(signal)

  if ([
    PANDA_INTENTS.BASIC_TRANSLATION,
    PANDA_INTENTS.MIXED_LANGUAGE_TRANSLATION,
    PANDA_INTENTS.GRAMMAR_EXPLANATION,
  ].includes(intent)) {
    const lessonAnswer = await answerPublishedLessonContentLookup({
      message,
      canonicalQuery,
      context,
      adapter,
      onProgress,
      signal,
      requestId,
      deadlineAt,
    })

    if (lessonAnswer) return lessonAnswer
  }

  switch (intent) {
    case PANDA_INTENTS.SMALL_TALK:
      return answerSmallTalk({
        message,
        entities,
        canonicalQuery,
      })

    case PANDA_INTENTS.HANZI_LOOKUP:
      return answerHanziLookup({
        entities,
        canonicalQuery,
      })
        || await answerVocabularyLookupWithAiFallback({
          message,
          entities,
          canonicalQuery,
          userId,
          adapter,
          learningContext: context,
          onProgress,
          signal,
          requestId,
          deadlineAt,
        })
        || null

    case PANDA_INTENTS.VOCABULARY_LOOKUP:
      return answerVocabularyLookupWithAiFallback({
        message,
        entities,
        canonicalQuery,
        userId,
        adapter,
        learningContext: context,
        onProgress,
        signal,
        requestId,
        deadlineAt,
      })

    case PANDA_INTENTS.BASIC_TRANSLATION:
      notifyProgress(onProgress, signal, {
        state: 'searching_local',
        kind: 'translation',
        requestId,
      })

      return answerBasicTranslation({
        message,
        entities,
        canonicalQuery,
      })

    case PANDA_INTENTS.MIXED_LANGUAGE_TRANSLATION:
      return null

    case PANDA_INTENTS.GRAMMAR_EXPLANATION:
      return answerGrammarExplanation({
        message,
        entities,
        canonicalQuery,
      })

    case PANDA_INTENTS.DIALOGUE_GENERATION:
      return answerDialogueGeneration({
        message,
        entities,
        canonicalQuery,
      })

    case PANDA_INTENTS.REVIEW_SUGGESTION:
      return answerReviewSuggestion({
        userId,
        context,
        canonicalQuery,
      })

    case PANDA_INTENTS.OUT_OF_SCOPE:
      return buildOutOfScopeAnswer()

    case PANDA_INTENTS.GENERAL_LEARNING_HELP:
    default: {
      const translation = answerBasicTranslation({
        message,
        entities,
        canonicalQuery,
      })

      if (translation && !translation.fallbackUsed) {
        return translation
      }

      return null
    }
  }
}

async function persistKnowledgeGapIfNeeded({
  normalized,
  cleanMessage,
  intent,
  entities,
  canonicalQuery,
  userId,
  adapter,
}) {
  if (!normalized.shouldLogGap) {
    return {
      gapLogged: false,
      knowledgeGapId: null,
    }
  }

  const result = await safeLogPandaKnowledgeGap({
    message: cleanMessage,
    intent,
    entities,
    canonicalQuery,
    userId,
    reason: normalized.gapReason,
    adapter,
  })

  const remoteSuccess = Boolean(
    result?.ok
    && !result?.skippedRemote
    && !result?.skippedDuplicate,
  )

  return {
    gapLogged: remoteSuccess,
    knowledgeGapId: remoteSuccess
      ? (
        result.gapId
        || result.payload?.id
        || result.payload?.normalizedKey
        || null
      )
      : null,
  }
}

function buildUsagePayload({
  normalized,
  cleanMessage,
  canonicalQuery,
  userId,
  latencyMs,
  adapter,
  gapResult,
  requestId,
}) {
  return {
    userId,
    intent: normalized.intent,
    source: normalized.source,
    status: normalized.status,
    message: cleanMessage,
    canonicalQuery,
    answer: normalized,
    latencyMs,
    fallbackUsed: normalized.fallbackUsed,
    gapLogged: gapResult?.gapLogged || false,
    knowledgeGapId: gapResult?.knowledgeGapId || null,
    geminiUsed: Boolean(normalized.geminiUsed),
    externalAiUsed: Boolean(normalized.externalAiUsed),
    aiProvider: normalized.aiProvider || null,
    provider: normalized.provider || null,
    model: normalized.model || null,
    validationStatus: normalized.validation?.status,
    draftId: normalized.draftId || null,
    errorCode: normalized.error?.code || null,
    requestId,
    adapter,
  }
}

function scheduleTelemetry({
  normalized,
  cleanMessage,
  intent,
  entities,
  canonicalQuery,
  userId,
  latencyMs,
  adapter,
  requestId,
  signal,
}) {
  if (signal?.aborted) return

  void (async () => {
    const gapResult = await persistKnowledgeGapIfNeeded({
      normalized,
      cleanMessage,
      intent,
      entities,
      canonicalQuery,
      userId,
      adapter,
    })

    const usageResult = await safeLogPandaUsage(
      buildUsagePayload({
        normalized,
        cleanMessage,
        canonicalQuery,
        userId,
        latencyMs,
        adapter,
        gapResult,
        requestId,
      }),
    )

    if (import.meta.env?.DEV && usageResult?.skippedRemote) {
      console.warn('[Hanyu Panda] Remote telemetry was not written', {
        remoteDisabled: Boolean(usageResult.remoteDisabled),
        hasAdapter: Boolean(adapter?.db && adapter?.firestoreApi),
        hasUid: Boolean(userId),
      })
    }
  })().catch((error) => {
    logSafeWarning(
      '[Hanyu Panda] Background telemetry skipped',
      error,
    )
  })
}

/**
 * Prepare once, reuse in the store and router.
 * This keeps cache/dedupe identity aligned with runtime routing.
 */
export function prepareHanyuPandaRequest(message) {
  const cleanMessage = sanitizeMessage(message)
  const entities = extractPandaEntities(cleanMessage)
  const intentResult = classifyPandaIntent(cleanMessage, entities)
  const canonicalQuery = finalizeCanonicalPandaQuery({
    message: cleanMessage,
    entities,
    intentResult,
  })

  return {
    cleanMessage,
    entities: {
      ...entities,
      canonicalQuery,
    },
    intentResult,
    canonicalQuery,
  }
}

export async function askHanyuPanda({
  message,
  userId = null,
  context = {},
  adapter = null,
  onProgress = null,
  signal = null,
  requestId: suppliedRequestId = null,
  deadlineAt = null,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  preparedRequest = null,
} = {}) {
  const requestId = String(suppliedRequestId || '').trim()
    || createRequestId('panda_request')

  const lifecycle = createLifecycleScope({
    externalSignal: signal,
    deadlineAt,
    timeoutMs,
  })

  const startedAt = Date.now()

  try {
    throwIfAborted(lifecycle.signal)

    const prepared = preparedRequest
      || prepareHanyuPandaRequest(message)

    const {
      cleanMessage,
      entities,
      intentResult,
      canonicalQuery,
    } = prepared

    if (!cleanMessage) {
      const fallback = normalizePandaAnswer({
        ...buildSafeFallbackAnswer({
          message: cleanMessage,
          intentResult,
          entities,
        }),
        intent: PANDA_INTENTS.UNKNOWN,
        requestId,
        latencyMs: Date.now() - startedAt,
        meta: {
          requestId,
        },
      })

      scheduleTelemetry({
        normalized: fallback,
        cleanMessage,
        intent: fallback.intent,
        entities,
        canonicalQuery,
        userId,
        latencyMs: Date.now() - startedAt,
        adapter,
        requestId,
        signal: lifecycle.signal,
      })

      return fallback
    }

    notifyProgress(onProgress, lifecycle.signal, {
      state: 'validating',
      kind: intentResult.intent === PANDA_INTENTS.BASIC_TRANSLATION
        ? 'translation'
        : 'lookup',
      requestId,
    })

    let answer = null

    try {
      answer = await raceWithLifecycle(
        tryAnswerByIntent({
          intent: intentResult.intent,
          message: cleanMessage,
          entities,
          canonicalQuery,
          userId,
          context,
          adapter,
          onProgress,
          signal: lifecycle.signal,
          requestId,
          deadlineAt: lifecycle.deadlineAt,
        }),
        lifecycle.signal,
      )
    } catch (error) {
      if (isPandaLifecycleError(error, lifecycle.signal)) {
        throw normalizeLifecycleReason(
          lifecycle.signal.reason || error,
          lifecycle.wasTimeout() ? 'timeout' : 'aborted',
        )
      }

      logSafeWarning(
        '[Hanyu Panda] Internal answer failed',
        error,
      )

      answer = null
    }

    throwIfAborted(lifecycle.signal)

    if (
      !answer
      && intentResult.intent !== PANDA_INTENTS.OUT_OF_SCOPE
    ) {
      answer = buildSafeFallbackAnswer({
        message: cleanMessage,
        intentResult,
        entities,
      })
    }

    const latencyMs = Date.now() - startedAt

    const normalized = normalizePandaAnswer({
      ...answer,
      intent: answer?.intent || intentResult.intent,
      requestId,
      latencyMs,
      meta: {
        ...(answer?.meta || {}),
        requestId,
        latencyMs,
      },
    })

    throwIfAborted(lifecycle.signal)

    scheduleTelemetry({
      normalized,
      cleanMessage,
      intent: normalized.intent,
      entities,
      canonicalQuery,
      userId,
      latencyMs,
      adapter,
      requestId,
      signal: lifecycle.signal,
    })

    return normalized
  } catch (error) {
    if (isPandaLifecycleError(error, lifecycle.signal)) {
      throw normalizeLifecycleReason(
        lifecycle.signal.reason || error,
        lifecycle.wasTimeout() ? 'timeout' : 'aborted',
      )
    }

    throw error
  } finally {
    lifecycle.cleanup()
  }
}

export async function previewHanyuPanda(message, options = {}) {
  return askHanyuPanda({
    message,
    ...options,
  })
}

export const __test__ = Object.freeze({
  createLifecycleScope,
  raceWithLifecycle,
  resolveDeadlineAt,
  sanitizeMessage,
  throwIfAborted,
  DEFAULT_REQUEST_TIMEOUT_MS,
  timeoutStatus: PANDA_STATUSES.TIMEOUT,
})
