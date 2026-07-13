export const PANDA_ENGINE = 'hanyu_panda'
export const PANDA_ENGINE_VERSION = 'phase2a-2026-07-11'

export const PANDA_MODES = Object.freeze({
  LOOKUP: 'lookup',
  PRACTICE: 'practice',
})

export const PANDA_INTENTS_CANONICAL = Object.freeze({
  VOCABULARY: 'vocabulary',
  PHRASE: 'phrase',
  TRANSLATION: 'translation',
  GRAMMAR: 'grammar',
  REVIEW: 'review',
  PRACTICE: 'practice',
  OUT_OF_SCOPE: 'out_of_scope',
})

export const PANDA_SOURCES = Object.freeze({
  OFFICIAL_FIRESTORE: 'official_firestore',
  BUNDLED_KNOWLEDGE: 'bundled_knowledge',
  PENDING_DRAFT: 'pending_draft',
  CLOUDFLARE_WORKERS_AI: 'cloudflare_workers_ai',
  SAFE_FALLBACK: 'safe_fallback',
  NONE: 'none',
})

export const PANDA_STATUSES = Object.freeze({
  SUCCESS: 'success',
  PENDING_REVIEW: 'pending_review',
  FALLBACK: 'fallback',
  REJECTED: 'rejected',
  TIMEOUT: 'timeout',
  RATE_LIMITED: 'rate_limited',
  OFFLINE: 'offline',
  ERROR: 'error',
})

export const PANDA_VALIDATION_STATUSES = Object.freeze({
  VALID: 'valid',
  REJECTED: 'rejected',
  NOT_APPLICABLE: 'not_applicable',
  INVALID_SCHEMA: 'invalid_schema',
  INVALID_HANZI: 'invalid_hanzi',
  INVALID_PINYIN: 'invalid_pinyin',
  MEANING_MISMATCH: 'meaning_mismatch',
  DUPLICATE_EXAMPLES: 'duplicate_examples',
  EXAMPLE_MISMATCH: 'example_mismatch',
  LOW_CONFIDENCE: 'low_confidence',
  REQUIRES_REVIEW: 'requires_review',
})

const LEGACY_INTENT_MAP = Object.freeze({
  vocabulary_lookup: PANDA_INTENTS_CANONICAL.VOCABULARY,
  hanzi_lookup: PANDA_INTENTS_CANONICAL.VOCABULARY,
  basic_translation: PANDA_INTENTS_CANONICAL.TRANSLATION,
  mixed_language_translation: PANDA_INTENTS_CANONICAL.TRANSLATION,
  grammar_explanation: PANDA_INTENTS_CANONICAL.GRAMMAR,
  dialogue_generation: PANDA_INTENTS_CANONICAL.PRACTICE,
  review_suggestion: PANDA_INTENTS_CANONICAL.REVIEW,
  general_learning_help: PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE,
  small_talk: PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE,
  out_of_scope: PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE,
  unknown: PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE,
})

const LEGACY_SOURCE_MAP = Object.freeze({
  firestore: PANDA_SOURCES.OFFICIAL_FIRESTORE,
  official_firestore: PANDA_SOURCES.OFFICIAL_FIRESTORE,
  dataset: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  internal: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  manual_curated: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  template: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  review: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  system: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
  ai_draft: PANDA_SOURCES.PENDING_DRAFT,
  pending_draft: PANDA_SOURCES.PENDING_DRAFT,
  cloudflare_workers_ai: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  fallback: PANDA_SOURCES.SAFE_FALLBACK,
  safe_fallback: PANDA_SOURCES.SAFE_FALLBACK,
  none: PANDA_SOURCES.NONE,
})

const CONFIDENCE_SCORE_MAP = Object.freeze({
  high: 0.98,
  medium: 0.72,
  low: 0.25,
})

export function normalizePandaIntent(intent) {
  return LEGACY_INTENT_MAP[intent] || intent || PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE
}

export function getPandaModeForIntent(intent) {
  const canonicalIntent = normalizePandaIntent(intent)
  return [
    PANDA_INTENTS_CANONICAL.PRACTICE,
    PANDA_INTENTS_CANONICAL.REVIEW,
  ].includes(canonicalIntent)
    ? PANDA_MODES.PRACTICE
    : PANDA_MODES.LOOKUP
}

export function normalizePandaSource(source) {
  return LEGACY_SOURCE_MAP[source] || source || PANDA_SOURCES.NONE
}

export function normalizePandaConfidence(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(value, 1))
  }
  return CONFIDENCE_SCORE_MAP[value] ?? CONFIDENCE_SCORE_MAP.medium
}

export function normalizePandaConfidenceBand(value) {
  if (value === 'high' || value === 'medium' || value === 'low') return value
  if (typeof value === 'number') {
    if (value >= 0.85) return 'high'
    if (value >= 0.5) return 'medium'
  }
  return 'low'
}

export function derivePandaStatus({ ok = false, source, fallbackUsed = false, validationStatus = null } = {}) {
  const canonicalSource = normalizePandaSource(source)

  if (validationStatus && ![
    PANDA_VALIDATION_STATUSES.VALID,
    PANDA_VALIDATION_STATUSES.NOT_APPLICABLE,
  ].includes(validationStatus)) {
    return PANDA_STATUSES.REJECTED
  }

  if (canonicalSource === PANDA_SOURCES.PENDING_DRAFT && ok) return PANDA_STATUSES.PENDING_REVIEW
  if (fallbackUsed) return PANDA_STATUSES.FALLBACK
  if (ok) return PANDA_STATUSES.SUCCESS
  return PANDA_STATUSES.FALLBACK
}

export function createValidationResult({ status = PANDA_VALIDATION_STATUSES.NOT_APPLICABLE, errors = [], warnings = [] } = {}) {
  return {
    status,
    errors: Array.isArray(errors) ? errors.filter(Boolean) : [],
    warnings: Array.isArray(warnings) ? warnings.filter(Boolean) : [],
  }
}

export function getPandaRuntimeEnvironment() {
  const mode = import.meta.env?.MODE
  const host = typeof globalThis !== 'undefined' ? globalThis.location?.hostname || '' : ''

  if (mode === 'production' && (host === 'hanyustart-ai.web.app' || host === 'hanyustart-ai.firebaseapp.com')) {
    return 'production'
  }
  if (mode === 'production' && host.includes('--')) return 'preview'
  if (mode === 'development' || import.meta.env?.DEV) return 'development'
  return 'legacy_unknown'
}

export function createRequestId(prefix = 'panda') {
  const randomPart = Math.random().toString(36).slice(2, 10)
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`
}

