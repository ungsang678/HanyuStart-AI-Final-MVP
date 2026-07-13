import { normalizePandaText } from './knowledge/panda-knowledge-index.js'
import { PANDA_VALIDATION_STATUSES, createValidationResult } from './panda-contract.js'

const VALID_WORD_TYPES = new Set(['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other', 'word'])
const PINYIN_RE = /^[A-Za-zĀāÁáǍǎÀàĒēÉéĚěÈèĪīÍíǏǐÌìŌōÓóǑǒÒòŪūÚúǓǔÙùǕǖǗǘǙǚǛǜÜüḾḿŃńŇňǸǹ\s'.’·-]+$/u
const PINYIN_VOWEL_RE = /[aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i
const HANZI_RE = /[\u4e00-\u9fff]/
const VIETNAMESE_SENTENCE_MARKERS = /\b(toi|ban|minh|nghia|sua|dau|tra|la|tieng|trung)\b/i
const AMBIGUOUS_VIETNAMESE_HEADS = new Set(['hoa', 'qua', 'bong', 'cai', 'con', 'do', 'thu', 'mon'])

function cleanString(value, maxLength = 240) {
  return typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : ''
}

function normalizeExample(example = {}) {
  if (!example || typeof example !== 'object' || Array.isArray(example)) return null
  const zh = cleanString(example.zh || example.hanzi, 160)
  const pinyin = cleanString(example.pinyin, 180)
  const vi = cleanString(example.vi || example.meaningVi, 180)
  if (!zh && !pinyin && !vi) return null
  return { zh, pinyin, vi }
}

function hasHanzi(value = '') {
  return HANZI_RE.test(String(value || ''))
}

function isPinyinLike(value = '') {
  const text = cleanString(value, 180)
  if (!text) return false
  if (hasHanzi(text)) return false
  if (/[0-9]/.test(text)) return false
  if (!PINYIN_RE.test(text)) return false
  if (!PINYIN_VOWEL_RE.test(text)) return false
  return !VIETNAMESE_SENTENCE_MARKERS.test(normalizePandaText(text))
}

function hasDuplicateExamples(examples = []) {
  const seen = new Set()
  for (const example of examples) {
    const key = `${example.zh}|${example.vi}`.toLowerCase()
    if (seen.has(key)) return true
    seen.add(key)
  }
  return false
}

function queryTokens(query = '') {
  return normalizePandaText(query)
    .split(/\s+/)
    .filter((token) => token.length >= 2)
}

function resultTokens(data = {}) {
  return normalizePandaText([
    data.hanzi,
    data.meaningVi,
    ...(data.examples || []).flatMap((example) => [example.zh, example.vi]),
  ].join(' '))
    .split(/\s+/)
    .filter((token) => token.length >= 2)
}

function requiresSemanticReview(query, data) {
  const normalized = normalizePandaText(query)
  if (!normalized || hasHanzi(query)) return false

  const tokens = queryTokens(normalized)
  // A standalone unknown word or a generic classifier phrase has too little
  // semantic evidence to publish automatically, even when its shape is valid.
  if (tokens.length === 1) return true
  if (tokens.length <= 2 && AMBIGUOUS_VIETNAMESE_HEADS.has(tokens[0])) return true

  return false
}

function hasQueryResultAlignment(query, data) {
  const normalizedQuery = normalizePandaText(query)
  if (!normalizedQuery) return true

  if (hasHanzi(query)) {
    return cleanString(data.hanzi).includes(cleanString(query))
      || (data.examples || []).some((example) => cleanString(example.zh).includes(cleanString(query)))
  }

  const qTokens = queryTokens(query)
  if (!qTokens.length) return true
  const rTokens = new Set(resultTokens(data))
  const overlap = qTokens.filter((token) => rTokens.has(token)).length
  return qTokens.length <= 1 ? overlap >= 1 : overlap / qTokens.length >= 0.6
}

export function validateVocabularyCandidate(raw, { query = '' } = {}) {
  const errors = []
  const warnings = []

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      accepted: false,
      data: null,
      validation: createValidationResult({
        status: PANDA_VALIDATION_STATUSES.INVALID_SCHEMA,
        errors: [PANDA_VALIDATION_STATUSES.INVALID_SCHEMA],
      }),
    }
  }

  const data = {
    hanzi: cleanString(raw.hanzi, 80),
    pinyin: cleanString(raw.pinyin, 120),
    meaningVi: cleanString(raw.meaningVi, 240),
    wordType: cleanString(raw.wordType || raw.partOfSpeech || 'other', 40),
    partOfSpeech: cleanString(raw.partOfSpeech || raw.wordType || 'other', 40),
    suggestedTopicId: cleanString(raw.suggestedTopicId || 'other', 80) || 'other',
    suggestedLessonId: cleanString(raw.suggestedLessonId || '', 120) || null,
    confidence: cleanString(raw.confidence || 'medium', 20) || 'medium',
    examples: Array.isArray(raw.examples)
      ? raw.examples.map(normalizeExample).filter(Boolean).slice(0, 2)
      : [],
  }

  if (!data.hanzi || !data.pinyin || !data.meaningVi) errors.push(PANDA_VALIDATION_STATUSES.INVALID_SCHEMA)
  if (!hasHanzi(data.hanzi) || VIETNAMESE_SENTENCE_MARKERS.test(normalizePandaText(data.hanzi))) {
    errors.push(PANDA_VALIDATION_STATUSES.INVALID_HANZI)
  }
  if (!isPinyinLike(data.pinyin)) errors.push(PANDA_VALIDATION_STATUSES.INVALID_PINYIN)
  if (!VALID_WORD_TYPES.has(data.wordType)) errors.push(PANDA_VALIDATION_STATUSES.INVALID_SCHEMA)
  if (data.confidence === 'low') errors.push(PANDA_VALIDATION_STATUSES.LOW_CONFIDENCE)

  for (const example of data.examples) {
    if (!hasHanzi(example.zh) || !isPinyinLike(example.pinyin) || !example.vi) {
      errors.push(PANDA_VALIDATION_STATUSES.EXAMPLE_MISMATCH)
      break
    }
  }

  if (hasDuplicateExamples(data.examples)) errors.push(PANDA_VALIDATION_STATUSES.DUPLICATE_EXAMPLES)
  if (!hasQueryResultAlignment(query, data)) errors.push(PANDA_VALIDATION_STATUSES.MEANING_MISMATCH)

  const uniqueErrors = [...new Set(errors)]
  const schemaValid = !uniqueErrors.includes(PANDA_VALIDATION_STATUSES.INVALID_SCHEMA)
  const autoChecksPassed = uniqueErrors.length === 0
  const semanticReviewRequired = autoChecksPassed && requiresSemanticReview(query, data)
  if (semanticReviewRequired) warnings.push(PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW)
  const accepted = autoChecksPassed && !semanticReviewRequired
  const status = accepted
    ? PANDA_VALIDATION_STATUSES.VALID
    : semanticReviewRequired
      ? PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW
      : uniqueErrors[0]

  return {
    accepted,
    data,
    validation: {
      ...createValidationResult({
        status,
        errors: uniqueErrors,
        warnings: [...new Set(warnings)],
      }),
      schemaValid,
      autoChecksPassed,
      semanticReviewRequired,
    },
  }
}

export const __test__ = {
  hasQueryResultAlignment,
  isPinyinLike,
  requiresSemanticReview,
}


