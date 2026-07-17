import {
  PANDA_QUERY_SCHEMA_VERSION,
} from '../../../../shared/hanyu-panda/canonical-query-core.js'

export {
  PANDA_QUERY_SCHEMA_VERSION,
  createPandaCanonicalHashSource,
  createPandaCanonicalQueryHash,
  createPandaQueryHash,
} from '../../../../shared/hanyu-panda/canonical-query-core.js'

export const PANDA_ENGINE = 'hanyu_panda'
export const PANDA_ENGINE_VERSION = 'phase2a-2026-07-11'
export const PANDA_VALIDATOR_VERSION = 3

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

export const PANDA_DIRECTIONS = Object.freeze({
  VI_TO_ZH: 'vi_to_zh',
  ZH_TO_VI: 'zh_to_vi',
  MIXED: 'mixed',
  UNKNOWN: 'unknown',
})

export const PANDA_SCRIPTS = Object.freeze({
  LATIN: 'latin',
  HANZI: 'hanzi',
  MIXED: 'mixed',
  EMPTY: 'empty',
})

export const PANDA_LANGUAGES = Object.freeze({
  VI: 'vi',
  ZH: 'zh',
  MIXED: 'mixed',
  UNKNOWN: 'unknown',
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
  CLARIFY: 'clarify',
  PENDING_REVIEW: 'pending_review',
  FALLBACK: 'fallback',
  REJECTED: 'rejected',
  TIMEOUT: 'timeout',
  RATE_LIMITED: 'rate_limited',
  OFFLINE: 'offline',
  ERROR: 'error',
})

// Keep legacy detailed values for compatibility, while new validation code
// uses VALID / REQUIRES_REVIEW / REJECTED as the top-level outcome.
export const PANDA_VALIDATION_STATUSES = Object.freeze({
  VALID: 'valid',
  REQUIRES_REVIEW: 'requires_review',
  REJECTED: 'rejected',
  NOT_APPLICABLE: 'not_applicable',

  INVALID_SCHEMA: 'invalid_schema',
  INVALID_HANZI: 'invalid_hanzi',
  INVALID_PINYIN: 'invalid_pinyin',
  MEANING_MISMATCH: 'meaning_mismatch',
  DUPLICATE_EXAMPLES: 'duplicate_examples',
  EXAMPLE_MISMATCH: 'example_mismatch',
  LOW_CONFIDENCE: 'low_confidence',
})

export const PANDA_VALIDATION_REASON_CODES = Object.freeze({
  INVALID_SCHEMA: 'invalid_schema',
  INVALID_HANZI: 'invalid_hanzi',
  INVALID_PINYIN: 'invalid_pinyin',
  INVALID_DIRECTION: 'invalid_direction',
  AMBIGUOUS_ALIAS: 'ambiguous_alias',
  QUERY_MISMATCH: 'query_mismatch',
  HEADWORD_MISMATCH: 'headword_mismatch',
  REVERSE_LOOKUP_MISMATCH: 'reverse_lookup_mismatch',
  PINYIN_ALIGNMENT_MISMATCH: 'pinyin_alignment_mismatch',
  EXAMPLE_TARGET_MISSING: 'example_target_missing',
  EXAMPLE_PINYIN_MISMATCH: 'example_pinyin_mismatch',
  EXAMPLE_MEANING_MISMATCH: 'example_meaning_mismatch',
  DUPLICATE_EXAMPLES: 'duplicate_examples',
  LOW_CONFIDENCE: 'low_confidence',
  TRUSTED_EVIDENCE_MISSING: 'trusted_evidence_missing',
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

const CANONICAL_INTENT_VALUES = new Set(Object.values(PANDA_INTENTS_CANONICAL))
const CANONICAL_SOURCE_VALUES = new Set(Object.values(PANDA_SOURCES))
const VALIDATION_OUTCOME_VALUES = new Set([
  PANDA_VALIDATION_STATUSES.VALID,
  PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW,
  PANDA_VALIDATION_STATUSES.REJECTED,
  PANDA_VALIDATION_STATUSES.NOT_APPLICABLE,
])

export function normalizePandaIntent(intent) {
  const value = String(intent || '').trim()
  if (!value) return PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE
  if (LEGACY_INTENT_MAP[value]) return LEGACY_INTENT_MAP[value]
  if (CANONICAL_INTENT_VALUES.has(value)) return value
  return PANDA_INTENTS_CANONICAL.OUT_OF_SCOPE
}

export function getPandaModeForIntent(intent) {
  const canonicalIntent = normalizePandaIntent(intent)
  return [PANDA_INTENTS_CANONICAL.PRACTICE, PANDA_INTENTS_CANONICAL.REVIEW]
    .includes(canonicalIntent)
    ? PANDA_MODES.PRACTICE
    : PANDA_MODES.LOOKUP
}

export function normalizePandaSource(source) {
  const value = String(source || '').trim()
  if (!value) return PANDA_SOURCES.NONE
  if (LEGACY_SOURCE_MAP[value]) return LEGACY_SOURCE_MAP[value]
  if (CANONICAL_SOURCE_VALUES.has(value)) return value
  return value
}

export function normalizePandaConfidence(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.min(value, 1))
  }
  return CONFIDENCE_SCORE_MAP[value] ?? CONFIDENCE_SCORE_MAP.medium
}

export function normalizePandaConfidenceBand(value) {
  if (['high', 'medium', 'low'].includes(value)) return value
  if (typeof value === 'number') {
    if (value >= 0.85) return 'high'
    if (value >= 0.5) return 'medium'
  }
  return 'low'
}

export function isAcceptedValidationStatus(status) {
  return [
    PANDA_VALIDATION_STATUSES.VALID,
    PANDA_VALIDATION_STATUSES.NOT_APPLICABLE,
  ].includes(status)
}

export function derivePandaStatus({
  ok = false,
  source,
  fallbackUsed = false,
  validationStatus = null,
  clarificationRequired = false,
} = {}) {
  const canonicalSource = normalizePandaSource(source)

  if (clarificationRequired) return PANDA_STATUSES.CLARIFY

  if (validationStatus && !isAcceptedValidationStatus(validationStatus)) {
    if (validationStatus === PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW) {
      return PANDA_STATUSES.PENDING_REVIEW
    }
    return PANDA_STATUSES.REJECTED
  }

  if (canonicalSource === PANDA_SOURCES.PENDING_DRAFT && ok) {
    return PANDA_STATUSES.PENDING_REVIEW
  }

  if (fallbackUsed) return PANDA_STATUSES.FALLBACK
  if (ok) return PANDA_STATUSES.SUCCESS
  return PANDA_STATUSES.FALLBACK
}

export function createValidationResult({
  status = PANDA_VALIDATION_STATUSES.NOT_APPLICABLE,
  errors = [],
  warnings = [],
  reasonCodes = [],
  validatorVersion = PANDA_VALIDATOR_VERSION,
  evidence = null,
  ...flags
} = {}) {
  const normalizedStatus = VALIDATION_OUTCOME_VALUES.has(status)
    ? status
    : (status ? PANDA_VALIDATION_STATUSES.REJECTED : PANDA_VALIDATION_STATUSES.NOT_APPLICABLE)

  const normalizedErrors = Array.isArray(errors) ? [...new Set(errors.filter(Boolean))] : []
  const normalizedWarnings = Array.isArray(warnings) ? [...new Set(warnings.filter(Boolean))] : []
  const normalizedReasons = Array.isArray(reasonCodes)
    ? [...new Set(reasonCodes.filter(Boolean))]
    : [...new Set([...normalizedErrors, ...normalizedWarnings])]

  return {
    validatorVersion,
    status: normalizedStatus,
    errors: normalizedErrors,
    warnings: normalizedWarnings,
    reasonCodes: normalizedReasons,
    evidence: evidence && typeof evidence === 'object' ? evidence : null,
    ...flags,
  }
}

export function getPandaRuntimeEnvironment() {
  const mode = import.meta.env?.MODE
  const host = typeof globalThis !== 'undefined' ? globalThis.location?.hostname || '' : ''

  if (mode === 'production' && [
    'hanyustart-ai.web.app',
    'hanyustart-ai.firebaseapp.com',
  ].includes(host)) {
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
