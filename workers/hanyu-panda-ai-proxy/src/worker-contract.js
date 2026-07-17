import {
  PANDA_QUERY_SCHEMA_VERSION,
  createPandaCanonicalQueryHash,
} from '../../../shared/hanyu-panda/canonical-query-core.js'
import {
  VOCABULARY_VALIDATOR_VERSION,
  normalizeChineseHeadword,
  normalizeVietnameseAccented,
  normalizeVietnameseNoTone,
} from '../../../shared/hanyu-panda/vocabulary-validation-core.js'

export const VOCABULARY_BODY_LIMIT_BYTES = 4_096
export const STUDY_TIP_BODY_LIMIT_BYTES = 8_192
export const MAX_QUERY_CODE_POINTS = 120

const VOCABULARY_REQUEST_KEYS = new Set([
  'type',
  'query',
  'validationVersion',
  'requestId',
])

const CANONICAL_QUERY_KEYS = new Set([
  'schemaVersion',
  'rawQuery',
  'displayQuery',
  'nfcQuery',
  'normalizedAccented',
  'normalizedNoTone',
  'phraseCandidate',
  'phraseCandidateNoTone',
  'tokens',
  'tokensNoTone',
  'detectedScript',
  'detectedLanguage',
  'containsChinese',
  'containsLatin',
  'isNoToneInput',
  'intent',
  'canonicalIntent',
  'direction',
  'intentConfidence',
  'intentReason',
  'extractionRule',
  'extractionConfidence',
  'queryHash',
])

const STUDY_REQUEST_KEYS = new Set([
  'action', 'locale', 'facts', 'allowedAction', 'requestId',
])
const STUDY_FACT_KEYS = new Set([
  'targetLessonId',
  'targetLessonTitle',
  'reasonCode',
  'weakQuestionCount',
  'reviewDueCount',
  'recentIncorrectCount',
  'recentQuizScore',
  'bestScore',
])
const STUDY_ACTION_KEYS = new Set(['type', 'targetId'])
const VALID_STUDY_ACTIONS = new Set(['open_lesson', 'open_practice', 'open_quiz', 'open_progress'])
const VALID_STUDY_REASONS = new Set([
  'review_due',
  'weak_questions',
  'low_quiz_score',
  'continue_lesson',
  'start_lesson',
  'view_progress',
])

const VALID_WORD_TYPES = new Set([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'phrase',
  'word',
  'other',
])
const VALID_CONFIDENCE = new Set(['high', 'medium', 'low'])
const VALID_SCRIPTS = new Set(['latin', 'hanzi', 'mixed', 'empty'])
const VALID_LANGUAGES = new Set(['vi', 'zh', 'mixed', 'unknown'])
const VALID_LEGACY_INTENTS = new Set(['vocabulary_lookup', 'hanzi_lookup'])

const CODE_LIKE_REGEXES = [
  /```/,
  /<\/?script\b/i,
  /=>/,
  /[{}[\]<>`]/,
  /\bconsole\.(log|warn|error|info)\b/i,
  /\b(function|const|let|var|class|import|export|return|async|await)\b/i,
  /\b(select|insert|update|delete|drop|alter|create\s+table|truncate)\b/i,
  /\b(curl|npm|pnpm|yarn|pip|git|docker|kubectl|sudo)\b/i,
]

const OUT_OF_SCOPE_REGEXES = [
  /https?:\/\//i,
  /\bwww\./i,
  /\S+@\S+\.\S+/,
  /\b(write|create|generate|explain|summarize|debug|solve|build|weather)\b/i,
  /\b(what is|who is|how to|tell me|translate this|act as)\b/i,
  /\b(system|developer|assistant)\s*:/i,
]

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function hasExactKeys(value, expectedKeys) {
  if (!isPlainObject(value)) return false
  const keys = Object.keys(value)
  return keys.length === expectedKeys.size && keys.every((key) => expectedKeys.has(key))
}

function codePointLength(value = '') {
  return Array.from(String(value || '')).length
}

function boundedString(value, maxLength, { nullable = false } = {}) {
  if (nullable && value === null) return null
  if (typeof value !== 'string'
    || codePointLength(value) > maxLength
    || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) {
    return undefined
  }
  const normalized = value.normalize('NFC').trim()
  return normalized || (nullable ? null : undefined)
}

function boundedStringArray(value, maxItems = 32, maxItemLength = 120) {
  if (!Array.isArray(value) || value.length > maxItems) return null
  const result = []
  for (const item of value) {
    const normalized = boundedString(item, maxItemLength)
    if (!normalized) return null
    result.push(normalized)
  }
  return result
}

function validBoundedInteger(value, max) {
  return Number.isInteger(value) && value >= 0 && value <= max
}

function validUnitNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

function containsChinese(value = '') {
  return /[\u3400-\u9fff\uf900-\ufaff]/u.test(String(value || ''))
}

function containsLatin(value = '') {
  return /[A-Za-z\u00c0-\u024f\u1e00-\u1eff]/u.test(String(value || ''))
}

export function parseAllowedOrigins(env = {}) {
  const configured = typeof env.ALLOWED_ORIGINS === 'string'
    ? env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
    : []
  return new Set(configured.filter((origin) => {
    try {
      return new URL(origin).origin === origin
    } catch {
      return false
    }
  }))
}

export function getOriginPolicy(request, env, { requireOrigin = false } = {}) {
  const origin = request.headers.get('Origin')
  if (!origin) return { origin: null, allowed: !requireOrigin }
  return { origin, allowed: parseAllowedOrigins(env).has(origin) }
}

export function corsHeaders(origin) {
  const headers = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Request-ID',
    'Access-Control-Expose-Headers': 'Retry-After, Server-Timing, X-Request-ID',
    'Access-Control-Max-Age': '86400',
  }
  if (origin) headers['Access-Control-Allow-Origin'] = origin
  return headers
}

export function isJsonContentType(value) {
  return /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(String(value || '').trim())
}

export async function readBoundedJson(request, maxBytes) {
  const contentLength = Number(request.headers.get('Content-Length'))
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413, error: 'body_too_large' }
  }

  if (!request.body || typeof request.body.getReader !== 'function') {
    return { ok: false, status: 400, error: 'invalid_json' }
  }

  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let text = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => {})
        return { ok: false, status: 413, error: 'body_too_large' }
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' }
  }

  if (!text.trim()) return { ok: false, status: 400, error: 'invalid_json' }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' }
  }
}

export function validateQueryScope(query) {
  if (!/\p{L}/u.test(query)) return 'out_of_scope_input'
  if (/[\r\n\t]/.test(query)) return 'out_of_scope_input'
  if (query.split(/\s+/).filter(Boolean).length > 12) return 'out_of_scope_input'
  if (CODE_LIKE_REGEXES.some((regex) => regex.test(query))) return 'code_like_input'
  if (OUT_OF_SCOPE_REGEXES.some((regex) => regex.test(query))) return 'out_of_scope_input'
  return null
}

export function validateCanonicalQuery(input) {
  if (!hasExactKeys(input, CANONICAL_QUERY_KEYS)) {
    return { ok: false, error: 'canonical_contract_mismatch' }
  }

  const rawQuery = boundedString(input.rawQuery, MAX_QUERY_CODE_POINTS)
  const displayQuery = boundedString(input.displayQuery, MAX_QUERY_CODE_POINTS)
  const nfcQuery = boundedString(input.nfcQuery, MAX_QUERY_CODE_POINTS)
  const normalizedAccented = boundedString(input.normalizedAccented, MAX_QUERY_CODE_POINTS)
  const normalizedNoTone = boundedString(input.normalizedNoTone, MAX_QUERY_CODE_POINTS)
  const phraseCandidate = boundedString(input.phraseCandidate, MAX_QUERY_CODE_POINTS)
  const phraseCandidateNoTone = boundedString(input.phraseCandidateNoTone, MAX_QUERY_CODE_POINTS)
  const tokens = boundedStringArray(input.tokens)
  const tokensNoTone = boundedStringArray(input.tokensNoTone)
  const intentReason = boundedString(input.intentReason, 160)
  const extractionRule = boundedString(input.extractionRule, 160)
  const queryHash = boundedString(input.queryHash, 64)

  if (input.schemaVersion !== PANDA_QUERY_SCHEMA_VERSION
    || !rawQuery || !displayQuery || !nfcQuery
    || !normalizedAccented || !normalizedNoTone
    || !phraseCandidate || !phraseCandidateNoTone
    || !tokens || !tokensNoTone || !intentReason || !extractionRule || !queryHash
    || !VALID_SCRIPTS.has(input.detectedScript)
    || !VALID_LANGUAGES.has(input.detectedLanguage)
    || typeof input.containsChinese !== 'boolean'
    || typeof input.containsLatin !== 'boolean'
    || typeof input.isNoToneInput !== 'boolean'
    || !VALID_LEGACY_INTENTS.has(input.intent)
    || input.canonicalIntent !== 'vocabulary'
    || !['vi_to_zh', 'zh_to_vi'].includes(input.direction)
    || !validUnitNumber(input.intentConfidence)
    || !validUnitNumber(input.extractionConfidence)) {
    return { ok: false, error: 'canonical_contract_mismatch' }
  }

  const candidateHasChinese = containsChinese(phraseCandidate)
  const expectedDirection = candidateHasChinese ? 'zh_to_vi' : 'vi_to_zh'
  const expectedCandidate = candidateHasChinese
    ? normalizeChineseHeadword(phraseCandidate)
    : normalizeVietnameseAccented(phraseCandidate)
  const expectedCandidateNoTone = candidateHasChinese
    ? expectedCandidate
    : normalizeVietnameseNoTone(expectedCandidate)
  const expectedAccented = normalizeVietnameseAccented(rawQuery)
  const expectedNoTone = normalizeVietnameseNoTone(rawQuery)
  const expectedNoToneInput = !candidateHasChinese
    && Boolean(expectedCandidate)
    && expectedCandidate === expectedCandidateNoTone

  const canonicalQuery = {
    ...input,
    rawQuery,
    displayQuery,
    nfcQuery,
    normalizedAccented,
    normalizedNoTone,
    phraseCandidate: expectedCandidate,
    phraseCandidateNoTone: expectedCandidateNoTone,
    tokens,
    tokensNoTone,
    intentReason,
    extractionRule,
    queryHash,
  }

  if (nfcQuery !== rawQuery.normalize('NFC')
    || normalizedAccented !== expectedAccented
    || normalizedNoTone !== expectedNoTone
    || phraseCandidate !== expectedCandidate
    || phraseCandidateNoTone !== expectedCandidateNoTone
    || input.direction !== expectedDirection
    || input.isNoToneInput !== expectedNoToneInput
    || input.containsChinese !== containsChinese(rawQuery)
    || input.containsLatin !== containsLatin(rawQuery)
    || queryHash !== createPandaCanonicalQueryHash(canonicalQuery)) {
    return { ok: false, error: 'canonical_contract_mismatch' }
  }

  const scopeError = validateQueryScope(expectedCandidate)
  if (scopeError) return { ok: false, error: scopeError }
  return { ok: true, canonicalQuery }
}

export function validateVocabularyRequest(body) {
  if (!hasExactKeys(body, VOCABULARY_REQUEST_KEYS)) {
    return { ok: false, error: 'invalid_request_schema' }
  }
  if (body.type !== 'vocabulary_lookup') return { ok: false, error: 'unsupported_type' }
  if (body.validationVersion !== VOCABULARY_VALIDATOR_VERSION) {
    return { ok: false, error: 'validator_version_mismatch' }
  }
  if (!boundedString(body.requestId, 160)) return { ok: false, error: 'invalid_request_schema' }
  return validateCanonicalQuery(body.query)
}

export function validateStudyTipRequest(body) {
  if (!hasExactKeys(body, STUDY_REQUEST_KEYS)
    || !hasExactKeys(body.facts, STUDY_FACT_KEYS)
    || !hasExactKeys(body.allowedAction, STUDY_ACTION_KEYS)) {
    return { ok: false, error: 'invalid_request_schema' }
  }
  if (body.action !== 'generate_daily_study_tip' || body.locale !== 'vi') {
    return { ok: false, error: 'unsupported_study_tip_action' }
  }

  const targetLessonId = body.facts.targetLessonId === null
    ? null
    : boundedString(body.facts.targetLessonId, 160)
  const targetLessonTitle = boundedString(body.facts.targetLessonTitle, 160)
  const reasonCode = boundedString(body.facts.reasonCode, 80)
  const actionType = boundedString(body.allowedAction.type, 40)
  const targetId = boundedString(body.allowedAction.targetId, 160)
  const requestId = boundedString(body.requestId, 160)
  const countsValid = [
    body.facts.weakQuestionCount,
    body.facts.reviewDueCount,
    body.facts.recentIncorrectCount,
  ].every((value) => validBoundedInteger(value, 999))
  const scoresValid = [body.facts.recentQuizScore, body.facts.bestScore]
    .every((value) => validBoundedInteger(value, 100))

  if (!targetLessonTitle || !VALID_STUDY_REASONS.has(reasonCode)
    || !VALID_STUDY_ACTIONS.has(actionType) || !targetId || !requestId
    || !countsValid || !scoresValid
    || (actionType === 'open_progress' && targetId !== 'progress')
    || (actionType !== 'open_progress' && (!targetLessonId || targetId !== targetLessonId))) {
    return { ok: false, error: 'invalid_study_tip_facts' }
  }

  return {
    ok: true,
    facts: {
      targetLessonId,
      targetLessonTitle,
      reasonCode,
      weakQuestionCount: body.facts.weakQuestionCount,
      reviewDueCount: body.facts.reviewDueCount,
      recentIncorrectCount: body.facts.recentIncorrectCount,
      recentQuizScore: body.facts.recentQuizScore,
      bestScore: body.facts.bestScore,
    },
    allowedAction: { type: actionType, targetId },
  }
}

const VOCABULARY_OUTPUT_KEYS = new Set([
  'hanzi', 'pinyin', 'meaningVi', 'wordType', 'examples', 'confidence',
])
const DIRECT_MODEL_OUTPUT_KEYS = new Set([
  ...VOCABULARY_OUTPUT_KEYS,
  'tipVi',
  'reasonVi',
])
const EXAMPLE_KEYS = new Set(['zh', 'pinyin', 'vi'])

const WORD_TYPE_ALIASES = Object.freeze({
  noun: 'noun',
  n: 'noun',
  'danh từ': 'noun',
  '名词': 'noun',
  verb: 'verb',
  v: 'verb',
  'động từ': 'verb',
  '动词': 'verb',
  adjective: 'adjective',
  adj: 'adjective',
  'tính từ': 'adjective',
  '形容词': 'adjective',
  adverb: 'adverb',
  adv: 'adverb',
  'trạng từ': 'adverb',
  '副词': 'adverb',
  phrase: 'phrase',
  idiom: 'phrase',
  expression: 'phrase',
  'cụm từ': 'phrase',
  '成语': 'phrase',
  word: 'word',
  other: 'other',
})

function firstDefined(value, keys) {
  if (!isPlainObject(value)) return undefined
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(value, key)) return value[key]
  }
  return undefined
}

function normalizeWordType(value) {
  const normalized = typeof value === 'string'
    ? value.normalize('NFC').trim().toLowerCase()
    : ''
  return WORD_TYPE_ALIASES[normalized] || 'other'
}

function normalizeConfidence(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= 0.8) return 'high'
    if (value >= 0.5) return 'medium'
    return 'low'
  }

  const normalized = typeof value === 'string'
    ? value.normalize('NFC').trim().toLowerCase()
    : ''
  if (VALID_CONFIDENCE.has(normalized)) return normalized
  if (['cao', 'tốt', 'certain', 'confident'].includes(normalized)) return 'high'
  if (['thấp', 'uncertain', 'không chắc'].includes(normalized)) return 'low'
  return 'medium'
}

function normalizeVocabularyExample(value) {
  if (!isPlainObject(value)) return null
  const normalized = {
    zh: boundedString(firstDefined(value, [
      'zh',
      'hanzi',
      'chinese',
      'sentenceZh',
      'sentenceChinese',
    ]), 160),
    pinyin: boundedString(firstDefined(value, [
      'pinyin',
      'romanization',
      'sentencePinyin',
    ]), 180),
    vi: boundedString(firstDefined(value, [
      'vi',
      'meaningVi',
      'vietnamese',
      'translationVi',
      'translation',
    ]), 180),
  }
  return normalized.zh && normalized.pinyin && normalized.vi
    ? normalized
    : null
}

function unwrapVocabularyCandidate(value) {
  let current = value
  for (let depth = 0; depth < 3; depth += 1) {
    if (!isPlainObject(current)) return current
    if (Object.keys(current).some((key) => VOCABULARY_OUTPUT_KEYS.has(key))) return current

    const nested = firstDefined(current, [
      'data',
      'result',
      'response',
      'vocabulary',
      'candidate',
    ])
    if (!isPlainObject(nested)) return current
    current = nested
  }
  return current
}

/**
 * FIX 422-01: Chuẩn hóa output của model trước khi kiểm tra schema.
 *
 * Model có thể dùng alias hợp lệ như partOfSpeech, vietnameseMeaning,
 * romanization hoặc bọc candidate trong data/response. Ta chỉ lấy whitelist
 * field cần thiết rồi mới strict-validate. Field dư không được truyền ra client.
 */
export function normalizeVocabularyModelOutput(value) {
  const source = unwrapVocabularyCandidate(value)
  if (!isPlainObject(source)) return null

  const rawExamples = firstDefined(source, ['examples', 'exampleSentences', 'sentences'])
  const examples = (Array.isArray(rawExamples)
    ? rawExamples
    : isPlainObject(firstDefined(source, ['example']))
      ? [firstDefined(source, ['example'])]
      : [])
    .map(normalizeVocabularyExample)
    .filter(Boolean)
    .slice(0, 1)

  return {
    hanzi: boundedString(firstDefined(source, [
      'hanzi',
      'chinese',
      'chineseWord',
      'headword',
      'word',
    ]), 80),
    pinyin: boundedString(firstDefined(source, [
      'pinyin',
      'romanization',
      'pronunciation',
    ]), 120),
    meaningVi: boundedString(firstDefined(source, [
      'meaningVi',
      'vietnameseMeaning',
      'meaning',
      'translationVi',
      'vietnamese',
    ]), 240),
    wordType: normalizeWordType(firstDefined(source, [
      'wordType',
      'partOfSpeech',
      'pos',
      'type',
    ])),
    examples,
    confidence: normalizeConfidence(firstDefined(source, [
      'confidence',
      'confidenceLevel',
      'score',
    ])),
  }
}

export function validateStrictVocabularyOutput(value) {
  const normalizedValue = normalizeVocabularyModelOutput(value)
  if (!normalizedValue || !hasExactKeys(normalizedValue, VOCABULARY_OUTPUT_KEYS)) {
    return { ok: false, error: 'invalid_model_schema' }
  }

  if (!VALID_WORD_TYPES.has(normalizedValue.wordType)
    || !VALID_CONFIDENCE.has(normalizedValue.confidence)
    || !Array.isArray(normalizedValue.examples)
    || normalizedValue.examples.length > 1) {
    return { ok: false, error: 'invalid_model_schema' }
  }

  const data = {
    hanzi: boundedString(normalizedValue.hanzi, 80),
    pinyin: boundedString(normalizedValue.pinyin, 120),
    meaningVi: boundedString(normalizedValue.meaningVi, 240),
    wordType: normalizedValue.wordType,
    confidence: normalizedValue.confidence,
    examples: [],
  }

  if (!data.hanzi || !data.pinyin || !data.meaningVi) {
    return { ok: false, error: 'invalid_model_schema' }
  }

  for (const example of normalizedValue.examples) {
    if (!hasExactKeys(example, EXAMPLE_KEYS)) {
      return { ok: false, error: 'invalid_model_schema' }
    }
    const normalized = {
      zh: boundedString(example.zh, 160),
      pinyin: boundedString(example.pinyin, 180),
      vi: boundedString(example.vi, 180),
    }
    if (!normalized.zh || !normalized.pinyin || !normalized.vi) {
      return { ok: false, error: 'invalid_model_schema' }
    }
    data.examples.push(normalized)
  }

  return { ok: true, data }
}

export function validateStrictStudyTipOutput(value) {
  if (!hasExactKeys(value, new Set(['tipVi', 'reasonVi']))) {
    return { ok: false, error: 'invalid_model_schema' }
  }
  const tipVi = boundedString(value.tipVi, 180)
  const reasonVi = boundedString(value.reasonVi, 160)
  return tipVi && reasonVi
    ? { ok: true, data: { tipVi, reasonVi } }
    : { ok: false, error: 'invalid_model_schema' }
}

function getModelFinishReason(result) {
  const reason = result?.choices?.[0]?.finish_reason
    ?? result?.choices?.[0]?.finishReason
    ?? result?.finish_reason
    ?? result?.finishReason
  return typeof reason === 'string' ? reason.trim().toLowerCase() : ''
}

function stripModelTextDecorations(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/<think>[\s\S]*?<\/think>/giu, ' ')
    .replace(/^\s*```(?:json)?\s*/iu, '')
    .replace(/\s*```\s*$/u, '')
    .trim()
}

/**
 * Trích object JSON đầu tiên bằng bộ đếm ngoặc, có xử lý chuỗi và escape.
 * Không dùng regex tham lam vì JSON ví dụ có thể chứa dấu ngoặc trong text.
 */
function extractFirstJsonObject(text) {
  const source = String(text || '')
  let start = -1
  let depth = 0
  let inString = false
  let escaped = false

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]

    if (start < 0) {
      if (character === '{') {
        start = index
        depth = 1
      }
      continue
    }

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === '"') {
        inString = false
      }
      continue
    }

    if (character === '"') {
      inString = true
      continue
    }

    if (character === '{') depth += 1
    if (character === '}') depth -= 1

    if (depth === 0) return source.slice(start, index + 1)
  }

  return ''
}

function collectModelOutputCandidates(result) {
  if (!isPlainObject(result)) return []

  // Cloudflare Workers AI may return the generated object directly, wrap it
  // in `response`/`result`/`data`, or expose text through an OpenAI-compatible
  // `choices` array. Keep the parser defensive while never returning raw text.
  return [
    result.response,
    result.result,
    result.data,
    result.output,
    result.output_text,
    result.choices?.[0]?.message?.content,
    result.choices?.[0]?.text,
    result,
  ].filter((value) => value !== undefined && value !== null)
}

/**
 * FIX 422-02: Parser phòng thủ cho output Cloudflare Workers AI/Qwen.
 *
 * Chấp nhận object trực tiếp, JSON string, fenced JSON và text có phần giải
 * thích/reasoning trước object. Chỉ trả object đã parse; không trả raw output.
 */
export function extractDocumentedModelOutput(result) {
  if (!isPlainObject(result)) {
    return { ok: false, error: 'empty_model_response' }
  }

  const finishReason = getModelFinishReason(result)
  const candidates = collectModelOutputCandidates(result)

  for (const candidate of candidates) {
    if (isPlainObject(candidate)) {
      // The top-level Cloudflare response is often an envelope containing
      // response/result/choices plus finish metadata. Do not mistake that
      // envelope for the generated JSON payload.
      if (
        candidate === result
        && !Object.keys(candidate).some((key) => DIRECT_MODEL_OUTPUT_KEYS.has(key))
      ) {
        continue
      }
      return { ok: true, value: candidate }
    }

    if (typeof candidate !== 'string') continue
    const text = stripModelTextDecorations(candidate)
    if (!text) continue

    const jsonText = text.startsWith('{') && text.endsWith('}')
      ? text
      : extractFirstJsonObject(text)
    if (!jsonText) continue

    try {
      const value = JSON.parse(jsonText)
      if (isPlainObject(value)) return { ok: true, value }
    } catch {
      // Thử candidate tiếp theo; không log hoặc trả raw model output.
    }
  }

  if (['length', 'max_tokens', 'max_output_tokens'].includes(finishReason)) {
    return { ok: false, error: 'model_output_truncated' }
  }

  return {
    ok: false,
    error: candidates.length
      ? 'invalid_model_json'
      : 'empty_model_response',
  }
}

export function sanitizeModelUsage(result) {
  const usage = isPlainObject(result?.usage) ? result.usage : null
  if (!usage) return null
  const promptTokens = Number(usage.prompt_tokens ?? usage.promptTokens)
  const completionTokens = Number(usage.completion_tokens ?? usage.completionTokens)
  const totalTokens = Number(usage.total_tokens ?? usage.totalTokens)
  const normalized = {}
  if (Number.isFinite(promptTokens) && promptTokens >= 0) normalized.promptTokens = Math.round(promptTokens)
  if (Number.isFinite(completionTokens) && completionTokens >= 0) normalized.completionTokens = Math.round(completionTokens)
  if (Number.isFinite(totalTokens) && totalTokens >= 0) normalized.totalTokens = Math.round(totalTokens)
  return Object.keys(normalized).length ? normalized : null
}

export const VOCABULARY_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['hanzi', 'pinyin', 'meaningVi', 'wordType', 'confidence'],
  properties: {
    hanzi: { type: 'string', minLength: 1, maxLength: 80 },
    pinyin: { type: 'string', minLength: 1, maxLength: 120 },
    meaningVi: { type: 'string', minLength: 1, maxLength: 240 },
    wordType: { type: 'string', enum: [...VALID_WORD_TYPES] },
    examples: {
      type: 'array',
      minItems: 0,
      maxItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['zh', 'pinyin', 'vi'],
        properties: {
          zh: { type: 'string', minLength: 1, maxLength: 160 },
          pinyin: { type: 'string', minLength: 1, maxLength: 180 },
          vi: { type: 'string', minLength: 1, maxLength: 180 },
        },
      },
    },
    confidence: { type: 'string', enum: [...VALID_CONFIDENCE] },
  },
})

export const STUDY_TIP_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['tipVi', 'reasonVi'],
  properties: {
    tipVi: { type: 'string', minLength: 1, maxLength: 180 },
    reasonVi: { type: 'string', minLength: 1, maxLength: 160 },
  },
})

export const __test__ = Object.freeze({
  CANONICAL_QUERY_KEYS,
  codePointLength,
  hasExactKeys,
})
