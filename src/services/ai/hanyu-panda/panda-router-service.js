import { classifyPandaIntent, PANDA_INTENTS } from './panda-intent-service.js'
import { extractPandaEntities } from './panda-entity-service.js'
import {
  answerHanziLookup,
  answerVocabularyLookup,
  answerVocabularyLookupWithAiFallback,
} from './panda-dictionary-service.js'
import { answerBasicTranslation } from './panda-translation-service.js'
import { answerGrammarExplanation } from './panda-grammar-service.js'
import { answerDialogueGeneration } from './panda-dialogue-service.js'
import { answerReviewSuggestion } from './panda-review-service.js'
import { answerSmallTalk } from './panda-conversation-service.js'
import { normalizePandaAnswer } from './panda-answer-normalizer.js'
import { buildSafeFallbackAnswer, buildOutOfScopeAnswer } from './panda-fallback-service.js'
import { logPandaUsage } from './logging/panda-usage-service.js'
import { logPandaKnowledgeGap } from './logging/panda-knowledge-gap-service.js'

const MAX_MESSAGE_LENGTH = 500

function sanitizeMessage(message = '') {
  return String(message || '').trim().slice(0, MAX_MESSAGE_LENGTH)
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
    logSafeWarning('[Hanyu Panda] Usage logging skipped', error)
    return { ok: false, skippedRemote: true }
  }
}

async function safeLogPandaKnowledgeGap(payload) {
  try {
    return await logPandaKnowledgeGap(payload)
  } catch (error) {
    logSafeWarning('[Hanyu Panda] Knowledge gap logging skipped', error)
    return { ok: false, skippedRemote: true }
  }
}

async function tryAnswerByIntent({ intent, message, entities, userId, context, adapter, onProgress }) {
  switch (intent) {
    case PANDA_INTENTS.SMALL_TALK:
      return answerSmallTalk({ message, entities })

    case PANDA_INTENTS.HANZI_LOOKUP:
      return answerHanziLookup({ entities })
        || await answerVocabularyLookupWithAiFallback({ message, entities, userId, adapter, onProgress })
        || null

    case PANDA_INTENTS.VOCABULARY_LOOKUP:
      return await answerVocabularyLookupWithAiFallback({ message, entities, userId, adapter, onProgress })

    case PANDA_INTENTS.BASIC_TRANSLATION:
      onProgress?.({ state: 'searching_local', kind: 'translation' })
      return answerBasicTranslation({ message, entities })

    case PANDA_INTENTS.MIXED_LANGUAGE_TRANSLATION:
      return null

    case PANDA_INTENTS.GRAMMAR_EXPLANATION:
      return answerGrammarExplanation({ message, entities })

    case PANDA_INTENTS.DIALOGUE_GENERATION:
      return answerDialogueGeneration({ message, entities })

    case PANDA_INTENTS.REVIEW_SUGGESTION:
      return answerReviewSuggestion({ userId, context })

    case PANDA_INTENTS.OUT_OF_SCOPE:
      return buildOutOfScopeAnswer()

    case PANDA_INTENTS.GENERAL_LEARNING_HELP:
    default: {
      const translation = answerBasicTranslation({ message, entities })
      if (translation && !translation.fallbackUsed) return translation

      return null
    }
  }
}

async function persistKnowledgeGapIfNeeded({ normalized, cleanMessage, intent, entities, userId, adapter }) {
  if (!normalized.shouldLogGap) return { gapLogged: false, knowledgeGapId: null }

  const result = await safeLogPandaKnowledgeGap({
    message: cleanMessage,
    intent,
    entities,
    userId,
    reason: normalized.gapReason,
    adapter,
  })

  const remoteSuccess = Boolean(result?.ok && !result?.skippedRemote && !result?.skippedDuplicate)
  return {
    gapLogged: remoteSuccess,
    knowledgeGapId: remoteSuccess ? (result.gapId || result.payload?.id || result.payload?.normalizedKey || null) : null,
  }
}

export async function askHanyuPanda({
  message,
  userId = null,
  context = {},
  adapter = null,
  onProgress = null,
} = {}) {
  const cleanMessage = sanitizeMessage(message)
  const startedAt = Date.now()

  if (!cleanMessage) {
    const entities = extractPandaEntities(cleanMessage)
    const fallback = normalizePandaAnswer({
      ...buildSafeFallbackAnswer({
        message: cleanMessage,
        intentResult: { intent: PANDA_INTENTS.UNKNOWN },
        entities,
      }),
      intent: PANDA_INTENTS.UNKNOWN,
      latencyMs: Date.now() - startedAt,
    })

    await safeLogPandaUsage({
      userId,
      intent: fallback.intent,
      source: fallback.source,
      status: fallback.status,
      message: cleanMessage,
      answer: fallback,
      latencyMs: Date.now() - startedAt,
      fallbackUsed: fallback.fallbackUsed,
      gapLogged: false,
      knowledgeGapId: null,
      geminiUsed: Boolean(fallback.geminiUsed),
      externalAiUsed: Boolean(fallback.externalAiUsed),
      aiProvider: fallback.aiProvider || null,
      provider: fallback.provider || null,
      model: fallback.model || null,
      validationStatus: fallback.validation?.status,
      draftId: fallback.draftId || null,
      adapter,
    })

    return fallback
  }

  const entities = extractPandaEntities(cleanMessage)
  const intentResult = classifyPandaIntent(cleanMessage, entities)
  onProgress?.({ state: 'validating', kind: intentResult.intent === PANDA_INTENTS.BASIC_TRANSLATION ? 'translation' : 'lookup' })

  let answer = null

  try {
    answer = await tryAnswerByIntent({
      intent: intentResult.intent,
      message: cleanMessage,
      entities,
      userId,
      context,
      adapter,
      onProgress,
    })
  } catch (error) {
    logSafeWarning('[Hanyu Panda] Internal answer failed', error)
    answer = null
  }

  if (!answer && intentResult.intent !== PANDA_INTENTS.OUT_OF_SCOPE) {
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
    latencyMs,
  })

  const gapResult = await persistKnowledgeGapIfNeeded({
    normalized,
    cleanMessage,
    intent: normalized.intent,
    entities,
    userId,
    adapter,
  })

  await safeLogPandaUsage({
    userId,
    intent: normalized.intent,
    source: normalized.source,
    status: normalized.status,
    message: cleanMessage,
    answer: normalized,
    latencyMs,
    fallbackUsed: normalized.fallbackUsed,
    gapLogged: gapResult.gapLogged,
    knowledgeGapId: gapResult.knowledgeGapId,
    geminiUsed: Boolean(normalized.geminiUsed),
    externalAiUsed: Boolean(normalized.externalAiUsed),
    aiProvider: normalized.aiProvider || null,
    provider: normalized.provider || null,
    model: normalized.model || null,
    validationStatus: normalized.validation?.status,
    draftId: normalized.draftId || null,
    errorCode: normalized.error?.code || null,
    adapter,
  })

  return normalized
}

export async function previewHanyuPanda(message, options = {}) {
  return askHanyuPanda({ message, ...options })
}
