import {
  findUnifiedVocabularyByHanzi,
  resolveTrustedVietnameseVocabularyMatch,
} from './knowledge/panda-knowledge-index.js'

import {
  DEFAULT_TRUSTED_VOCABULARY,
  VOCABULARY_VALIDATION_MODES,
  VOCABULARY_VALIDATION_OUTCOMES,
  VOCABULARY_VALIDATION_REASONS,
  VOCABULARY_VALIDATOR_VERSION,
  __test__ as coreTest,
  normalizePinyin,
  normalizeVietnameseAccented,
  normalizeVietnameseNoTone,
  sanitizeVocabularyCandidate,
  validateVocabularyCandidateCore,
} from '../../../../shared/hanyu-panda/vocabulary-validation-core.js'

const VALID_VALIDATION_MODES = new Set(
  Object.values(VOCABULARY_VALIDATION_MODES),
)

function toTrustedRecord(entry = {}) {
  if (!entry || typeof entry !== 'object') return null

  const meaningVi = normalizeVietnameseAccented(entry.meaningVi || '')
  const aliasesVi = [...new Set([
    meaningVi,
    ...(entry.aliasesVi || []),
    ...(entry.keywordsVi || []),
    ...(entry.viAccentedKeys || []),
  ].map(normalizeVietnameseAccented).filter(Boolean))]

  const aliasesNoTone = [...new Set([
    ...(entry.aliasesNoTone || []),
    ...(entry.viNoToneKeys || []),
    ...aliasesVi,
  ].map(normalizeVietnameseNoTone).filter(Boolean))]

  return {
    hanzi: String(entry.hanzi || '').trim(),
    traditional: String(entry.traditional || '').trim(),
    pinyin: String(entry.pinyin || '').trim(),
    pinyinKey: normalizePinyin(entry.pinyin || ''),
    meaningVi,
    aliasesVi,
    aliasesNoTone,
  }
}

function normalizeCanonicalQuery({ canonicalQuery = null, query = '' } = {}) {
  if (canonicalQuery && typeof canonicalQuery === 'object') return canonicalQuery
  return query
}

function normalizeValidationMode(value = VOCABULARY_VALIDATION_MODES.LEARNER) {
  return VALID_VALIDATION_MODES.has(value)
    ? value
    : VOCABULARY_VALIDATION_MODES.LEARNER
}

function trustedQueryCandidatesFor(canonicalQuery) {
  if (!canonicalQuery || typeof canonicalQuery !== 'object') return []

  if (canonicalQuery.direction === 'zh_to_vi') {
    const entry = findUnifiedVocabularyByHanzi(canonicalQuery.phraseCandidate)
    return entry ? [toTrustedRecord(entry)].filter(Boolean) : []
  }

  const resolution = resolveTrustedVietnameseVocabularyMatch(canonicalQuery)
  if (resolution?.status === 'matched' && resolution.match?.entry) {
    return [toTrustedRecord(resolution.match.entry)].filter(Boolean)
  }

  if (resolution?.status === 'clarify') {
    return (resolution.candidates || [])
      .map((candidate) => toTrustedRecord(candidate.entry || candidate))
      .filter(Boolean)
  }

  return []
}

function trustedReturnedHanziFor(raw) {
  const sanitized = sanitizeVocabularyCandidate(raw)
  if (!sanitized?.hanzi) return null
  return toTrustedRecord(findUnifiedVocabularyByHanzi(sanitized.hanzi))
}

export function validateVocabularyCandidate(raw, {
  query = '',
  canonicalQuery = null,
  validationMode = VOCABULARY_VALIDATION_MODES.LEARNER,
  trustedRecords = DEFAULT_TRUSTED_VOCABULARY,
} = {}) {
  const resolvedQuery = normalizeCanonicalQuery({ canonicalQuery, query })
  const resolvedValidationMode = normalizeValidationMode(validationMode)
  const queryCandidates = trustedQueryCandidatesFor(
    typeof resolvedQuery === 'object' ? resolvedQuery : null,
  )
  const returnedRecord = trustedReturnedHanziFor(raw)

  return validateVocabularyCandidateCore(raw, {
    canonicalQuery: typeof resolvedQuery === 'object' ? resolvedQuery : null,
    query: typeof resolvedQuery === 'string' ? resolvedQuery : query,
    // FIX DRAFT-EXAMPLE-02:
    // Truyền nguyên validation mode hợp lệ xuống core. Điều này bảo đảm
    // ai_runtime, draft và publish áp dụng đúng policy examples riêng biệt.
    validationMode: resolvedValidationMode,
    trustedRecords,
    trustedQueryCandidates: queryCandidates,
    trustedReturnedHanzi: returnedRecord,
  })
}

export {
  VOCABULARY_VALIDATION_MODES,
  VOCABULARY_VALIDATION_OUTCOMES,
  VOCABULARY_VALIDATION_REASONS,
  VOCABULARY_VALIDATOR_VERSION,
}

export const __test__ = Object.freeze({
  ...coreTest,
  toTrustedRecord,
  trustedQueryCandidatesFor,
  trustedReturnedHanziFor,
  normalizeValidationMode,
})
