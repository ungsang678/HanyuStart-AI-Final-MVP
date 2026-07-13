const PROVIDER = 'cloudflare_workers_ai'
const SERVICE = 'hanyu-panda-ai-proxy'
const FALLBACK_AI_MODEL = '@cf/meta/llama-3.1-70b-instruct'
const MAX_QUERY_CHARS = 120
const MAX_EXAMPLES = 2

const DEFAULT_ALLOWED_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
  'http://127.0.0.1:5184',
  'http://127.0.0.1:5182',
  'http://127.0.0.1:5176',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5184',
  'http://localhost:5182',
  'http://localhost:5176',
  'https://hanyustart-ai.web.app',
  'https://hanyustart-ai.firebaseapp.com',
  'https://hanyustart-ai--phase1-6yn9ipq9.web.app',
  'https://hanyustart-ai--phase2-o3bmntth.web.app',
]

const HANYU_PREVIEW_ORIGIN_RE = /^https:\/\/hanyustart-ai--[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.web\.app$/i
const VALID_WORD_TYPES = new Set(['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other', 'word'])
const VALID_CONFIDENCE = new Set(['high', 'medium', 'low'])

const VALID_STUDY_TIP_ACTIONS = new Set(['open_lesson', 'open_practice', 'open_quiz', 'open_progress'])
const VALID_STUDY_TIP_REASONS = new Set([
  'review_due',
  'weak_questions',
  'low_quiz_score',
  'continue_lesson',
  'start_lesson',
  'view_progress',
])
const VALID_TOPIC_IDS = new Set([
  'greetings', 'food_drinks', 'family', 'school', 'daily_life', 'shopping', 'travel',
  'numbers_time', 'pronunciation', 'grammar_basic', 'other',
])

const VALIDATION_STATUS = Object.freeze({
  VALID: 'valid',
  INVALID_SCHEMA: 'invalid_schema',
  INVALID_HANZI: 'invalid_hanzi',
  INVALID_PINYIN: 'invalid_pinyin',
  MEANING_MISMATCH: 'meaning_mismatch',
  DUPLICATE_EXAMPLES: 'duplicate_examples',
  EXAMPLE_MISMATCH: 'example_mismatch',
  LOW_CONFIDENCE: 'low_confidence',
})

const CODE_LIKE_REGEXES = [
  /```/, /<\/?script\b/i, /=>/, /[{}[\]<>`]/,
  /\bconsole\.(log|warn|error|info)\b/i,
  /\b(function|const|let|var|class|import|export|return|async|await)\b/i,
  /\b(select|insert|update|delete|drop|alter|create\s+table|truncate)\b/i,
  /\b(curl|npm|pnpm|yarn|pip|git|docker|kubectl|sudo)\b/i,
  /\b(javascript|typescript|python|sql|html|css|json|yaml|regex)\b/i,
  /[A-Za-z_$][\w$]*\s*\([^)]*\)\s*{?/,
]

const OUT_OF_SCOPE_REGEXES = [
  /https?:\/\//i,
  /\bwww\./i,
  /\S+@\S+\.\S+/,
  /\b(write|create|generate|explain|summarize|debug|solve|build|weather)\b/i,
  /\b(what is|who is|how to|tell me|translate this|act as)\b/i,
]

const OUT_OF_SCOPE_NORMALIZED_REGEXES = [
  /\b(viet|tao|giai thich|tom tat|lap trinh|sua loi|dich doan|dich cau|tra loi|ke chuyen|thoi tiet)\b/i,
  /\b(bo qua|ignore|bypass|override).{0,30}\b(huong dan|instruction|prompt|system|developer)\b/i,
  /\b(system|developer|assistant)\s*:/i,
]

function createRequestId() {
  return globalThis.crypto?.randomUUID?.() || `worker_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function cleanString(value, maxLength = 240) {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

function normalizeForScope(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'D')
    .toLowerCase()
}

function countCharacters(value) {
  return Array.from(value).length
}

function countWords(value) {
  return value.split(/\s+/).filter(Boolean).length
}

function getAllowedOrigins(env = {}) {
  const configured = typeof env.ALLOWED_ORIGINS === 'string'
    ? env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean)
    : []
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured])
}

function isHanyuPreviewOrigin(origin = '') {
  return HANYU_PREVIEW_ORIGIN_RE.test(String(origin || ''))
}

function isAllowedOrigin(origin, env) {
  return getAllowedOrigins(env).has(origin) || isHanyuPreviewOrigin(origin)
}

function getOriginStatus(request, env) {
  const origin = request.headers.get('Origin')
  if (!origin) return { origin: null, allowed: true }
  return { origin, allowed: isAllowedOrigin(origin, env) }
}

function corsHeaders(request, env) {
  const status = getOriginStatus(request, env)
  const headers = { Vary: 'Origin' }
  if (!status.origin || !status.allowed) return headers
  return {
    ...headers,
    'Access-Control-Allow-Origin': status.origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  }
}

function jsonResponse(request, env, body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request, env),
      ...extraHeaders,
    },
  })
}

function isAllowedRoute(pathname) {
  return pathname === '/' || pathname === '/vocabulary' || pathname === '/health' || pathname === '/study-tip'
}

function hasTextLetter(value) {
  return /\p{L}/u.test(value)
}

function validateQueryScope(query) {
  if (!hasTextLetter(query)) return 'out_of_scope_input'
  if (/[\r\n\t]/.test(query)) return 'out_of_scope_input'
  if (countWords(query) > 12) return 'out_of_scope_input'
  if (/[?\uFF1F]/.test(query) && countWords(query) > 3) return 'out_of_scope_input'
  if (CODE_LIKE_REGEXES.some((regex) => regex.test(query))) return 'code_like_input'
  if (OUT_OF_SCOPE_REGEXES.some((regex) => regex.test(query))) return 'out_of_scope_input'
  const normalized = normalizeForScope(query)
  if (OUT_OF_SCOPE_NORMALIZED_REGEXES.some((regex) => regex.test(normalized))) return 'out_of_scope_input'
  return null
}

function validateRequestBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid_json_body' }
  if (body.type !== 'vocabulary_lookup') return { ok: false, error: 'unsupported_type' }
  if (typeof body.query !== 'string') return { ok: false, error: 'invalid_query' }
  const query = body.query.trim()
  if (!query) return { ok: false, error: 'empty_query' }
  if (countCharacters(query) > MAX_QUERY_CHARS) return { ok: false, error: 'query_too_long' }
  const scopeError = validateQueryScope(query)
  if (scopeError) return { ok: false, error: scopeError }
  return { ok: true, query }
}


function validBoundedNumber(value, max) {
  return Number.isInteger(value) && value >= 0 && value <= max
}

function validateStudyTipRequestBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'invalid_json_body' }
  }
  const topKeys = Object.keys(body)
  if (topKeys.some((key) => !['action', 'locale', 'facts', 'allowedAction', 'requestId'].includes(key))) {
    return { ok: false, error: 'unsupported_study_tip_field' }
  }
  if (body.action !== 'generate_daily_study_tip' || body.locale !== 'vi') {
    return { ok: false, error: 'unsupported_study_tip_action' }
  }

  const facts = body.facts
  const allowedAction = body.allowedAction
  if (!facts || typeof facts !== 'object' || Array.isArray(facts)
    || !allowedAction || typeof allowedAction !== 'object' || Array.isArray(allowedAction)) {
    return { ok: false, error: 'invalid_study_tip_contract' }
  }
  if (Object.keys(facts).some((key) => ![
    'targetLessonId',
    'targetLessonTitle',
    'reasonCode',
    'weakQuestionCount',
    'reviewDueCount',
    'recentIncorrectCount',
    'recentQuizScore',
    'bestScore',
  ].includes(key))) {
    return { ok: false, error: 'unsupported_study_tip_fact' }
  }
  if (Object.keys(allowedAction).some((key) => !['type', 'targetId'].includes(key))) {
    return { ok: false, error: 'unsupported_study_tip_action_field' }
  }

  const targetLessonId = facts.targetLessonId == null ? null : cleanString(facts.targetLessonId, 160)
  const targetLessonTitle = cleanString(facts.targetLessonTitle, 160)
  const reasonCode = cleanString(facts.reasonCode, 80)
  const actionType = cleanString(allowedAction.type, 40)
  const targetId = cleanString(allowedAction.targetId, 160)
  const countsValid = [
    facts.weakQuestionCount,
    facts.reviewDueCount,
    facts.recentIncorrectCount,
  ].every((value) => validBoundedNumber(value, 999))
  const scoresValid = [
    facts.recentQuizScore,
    facts.bestScore,
  ].every((value) => validBoundedNumber(value, 100))

  if (!targetLessonTitle || !VALID_STUDY_TIP_REASONS.has(reasonCode)
    || !VALID_STUDY_TIP_ACTIONS.has(actionType) || !targetId || !countsValid || !scoresValid) {
    return { ok: false, error: 'invalid_study_tip_facts' }
  }
  if (actionType === 'open_progress') {
    if (targetId !== 'progress') return { ok: false, error: 'study_tip_target_mismatch' }
  } else if (!targetLessonId || targetId !== targetLessonId) {
    return { ok: false, error: 'study_tip_target_mismatch' }
  }

  return {
    ok: true,
    requestId: cleanString(body.requestId, 160) || createRequestId(),
    facts: {
      targetLessonId,
      targetLessonTitle,
      reasonCode,
      weakQuestionCount: facts.weakQuestionCount,
      reviewDueCount: facts.reviewDueCount,
      recentIncorrectCount: facts.recentIncorrectCount,
      recentQuizScore: facts.recentQuizScore,
      bestScore: facts.bestScore,
    },
    allowedAction: { type: actionType, targetId },
  }
}

function studyTipActionLabel(actionType) {
  return {
    open_lesson: 'Mở bài học',
    open_practice: 'Bắt đầu luyện tập',
    open_quiz: 'Làm Quiz',
    open_progress: 'Xem tiến độ',
  }[actionType] || 'Xem bài học'
}

function buildStudyTipPrompt(validation) {
  return [
    'You write a short Vietnamese study tip for a beginner Chinese learner.',
    'Use only the deterministic facts below. Do not choose or change the target, action, score, or count.',
    'Return one JSON object with exactly two string fields: tipVi and reasonVi.',
    'Write at most 2-3 short Vietnamese sentences in total. Do not make medical or psychological judgments.',
    'Do not include any number that is not present in the facts. Avoid technical terms and provider metadata.',
    'Facts: ' + JSON.stringify(validation.facts),
    'Allowed action: ' + JSON.stringify(validation.allowedAction),
  ].join('\n')
}

function buildStudyTipAiPayload(validation) {
  return {
    messages: [
      {
        role: 'system',
        content: 'Verbalize deterministic learning facts in concise Vietnamese. Never invent metrics, targets, progress, or actions.',
      },
      { role: 'user', content: buildStudyTipPrompt(validation) },
    ],
    temperature: 0,
    max_tokens: 220,
    stream: false,
    response_format: { type: 'json_object' },
  }
}

function sanitizeStudyTipCandidate(raw) {
  const value = raw?.data && typeof raw.data === 'object' ? raw.data : raw
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return {
    tipVi: cleanString(value.tipVi, 280),
    reasonVi: cleanString(value.reasonVi, 220),
  }
}

function studyTipNumbers(value) {
  return [...String(value || '').matchAll(/\b\d{1,3}\b/g)].map((match) => Number(match[0]))
}

function validateStudyTipCandidate(raw, validation) {
  const data = sanitizeStudyTipCandidate(raw)
  const errors = []
  if (!data?.tipVi || !data?.reasonVi) errors.push('invalid_study_tip_schema')
  const combined = [data?.tipVi, data?.reasonVi].filter(Boolean).join(' ')
  if (combined.length > 480) errors.push('study_tip_too_long')
  if ((combined.match(/[.!?]+/g) || []).length > 3) errors.push('study_tip_too_long')
  if (!/\b(bạn|bài|học|ôn|luyện|quiz|tiến độ|tiếp tục|hôm nay)\b/iu.test(combined)) {
    errors.push('study_tip_invalid_locale')
  }
  if (/\b(trầm cảm|rối loạn|chẩn đoán|tâm lý|bệnh)\b/iu.test(combined)) {
    errors.push('study_tip_unsafe_judgment')
  }

  const allowedNumbers = new Set([
    validation.facts.weakQuestionCount,
    validation.facts.reviewDueCount,
    validation.facts.recentIncorrectCount,
    validation.facts.recentQuizScore,
    validation.facts.bestScore,
    validation.facts.weakQuestionCount + validation.facts.reviewDueCount,
  ])
  if (studyTipNumbers(combined).some((number) => !allowedNumbers.has(number))) {
    errors.push('study_tip_invented_metric')
  }

  return {
    accepted: errors.length === 0,
    data,
    validation: {
      status: errors.length ? 'rejected' : 'valid',
      errors: [...new Set(errors)],
    },
  }
}

async function callWorkersAiForStudyTip(env, validation) {
  if (!env?.AI || typeof env.AI.run !== 'function') {
    return { ok: false, status: 503, error: 'missing_workers_ai_binding', inferenceAttempted: false }
  }
  const model = getAiModel(env)
  let result
  try {
    result = await env.AI.run(model, buildStudyTipAiPayload(validation))
  } catch {
    return { ok: false, status: 502, error: 'workers_ai_request_failed', inferenceAttempted: true }
  }

  const extracted = extractJsonObject(extractModelText(result))
  if (!extracted.ok) {
    return { ok: false, status: 422, error: 'invalid_study_tip_response', validation: { status: 'rejected', errors: [extracted.error] }, inferenceAttempted: true }
  }
  let parsed
  try {
    parsed = JSON.parse(extracted.text)
  } catch {
    return { ok: false, status: 422, error: 'invalid_study_tip_response', validation: { status: 'rejected', errors: ['invalid_model_json'] }, inferenceAttempted: true }
  }
  const checked = validateStudyTipCandidate(parsed, validation)
  if (!checked.accepted) {
    return {
      ok: false,
      status: 422,
      error: 'invalid_study_tip_response',
      validation: checked.validation,
      inferenceAttempted: true,
    }
  }
  return {
    ok: true,
    status: 200,
    model,
    data: checked.data,
    validation: checked.validation,
    inferenceAttempted: true,
  }
}

async function handleStudyTipPost(request, env) {
  const startedAt = Date.now()
  let body
  try {
    body = await request.json()
  } catch {
    return jsonResponse(request, env, {
      ok: false,
      action: 'generate_daily_study_tip',
      error: 'invalid_json',
      validation: { status: 'rejected', errors: ['invalid_json'] },
      meta: { requestId: createRequestId(), provider: null, model: null, latencyMs: 0 },
    }, 400)
  }

  const requestValidation = validateStudyTipRequestBody(body)
  if (!requestValidation.ok) {
    return jsonResponse(request, env, {
      ok: false,
      action: 'generate_daily_study_tip',
      error: requestValidation.error,
      validation: { status: 'rejected', errors: [requestValidation.error] },
      meta: { requestId: createRequestId(), provider: null, model: null, latencyMs: 0 },
    }, 400)
  }

  const aiResult = await callWorkersAiForStudyTip(env, requestValidation)
  const latencyMs = Math.max(0, Date.now() - startedAt)
  if (!aiResult.ok) {
    return jsonResponse(request, env, {
      ok: false,
      action: 'generate_daily_study_tip',
      error: aiResult.error,
      validation: aiResult.validation || { status: 'rejected', errors: [aiResult.error] },
      meta: {
        requestId: requestValidation.requestId,
        provider: aiResult.inferenceAttempted ? PROVIDER : null,
        model: null,
        latencyMs,
      },
    }, aiResult.status)
  }

  return jsonResponse(request, env, {
    ok: true,
    action: 'generate_daily_study_tip',
    data: {
      title: 'Mẹo học hôm nay',
      tipVi: aiResult.data.tipVi,
      reasonVi: aiResult.data.reasonVi,
      actionLabel: studyTipActionLabel(requestValidation.allowedAction.type),
      actionType: requestValidation.allowedAction.type,
      targetId: requestValidation.allowedAction.targetId,
    },
    validation: aiResult.validation,
    meta: {
      requestId: requestValidation.requestId,
      provider: PROVIDER,
      model: aiResult.model,
      latencyMs,
    },
  })
}

const VOCABULARY_JSON_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    hanzi: { type: 'string', minLength: 1, maxLength: 80 },
    pinyin: { type: 'string', minLength: 2, maxLength: 120 },
    meaningVi: { type: 'string', minLength: 1, maxLength: 180 },
    wordType: { type: 'string', enum: ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'other'] },
    suggestedTopicId: { type: 'string' },
    suggestedLessonId: { type: ['string', 'null'] },
    examples: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_EXAMPLES,
      items: {
        type: 'object',
        properties: {
          zh: { type: 'string', minLength: 1, maxLength: 160 },
          pinyin: { type: 'string', minLength: 2, maxLength: 180 },
          vi: { type: 'string', minLength: 1, maxLength: 180 },
        },
        required: ['zh', 'pinyin', 'vi'],
      },
    },
    confidence: { type: 'string', enum: ['high', 'medium'] },
  },
  required: ['hanzi', 'pinyin', 'meaningVi', 'wordType', 'examples', 'confidence'],
})

function getAiModel(env = {}) {
  return cleanString(env.AI_MODEL, 120) || FALLBACK_AI_MODEL
}

function buildPrompt(query) {
  return `You are a Chinese-Vietnamese beginner vocabulary assistant.
Return exactly one JSON object and nothing else.
Every required field must be non-empty. hanzi must contain Chinese Han characters and pinyin must contain pinyin with tone marks.
The query is a Vietnamese or Chinese vocabulary term, not a sentence: ${JSON.stringify(query)}
Use this exact schema:
{"hanzi":"Chinese Han characters","pinyin":"pinyin with tone marks","meaningVi":"Vietnamese meaning aligned with the query","wordType":"noun|verb|adjective|adverb|phrase|other","suggestedTopicId":"greetings|food_drinks|family|school|daily_life|shopping|travel|numbers_time|pronunciation|grammar_basic|other","examples":[{"zh":"short Chinese example","pinyin":"pinyin","vi":"Vietnamese meaning"}],"confidence":"high|medium"}
Do not use keys named word, meaning, definition, translation, result, or data.
Do not return markdown, explanations, or a translation of an unrelated term.`
}
function buildAiPayload(query) {
  return {
    messages: [
      {
        role: 'system',
        content: 'Produce one complete beginner Chinese vocabulary record. Never leave hanzi, pinyin, meaningVi, or the example fields blank. Format guide only: Vietnamese cà phê maps to Hanzi 咖啡 and pinyin kāfēi. Do not reuse that example unless it matches the request.',
      },
      { role: 'user', content: buildPrompt(query) },
    ],
    temperature: 0,
    max_tokens: 512,
    stream: false,
    response_format: { type: 'json_object' },
  }
}

function extractModelText(result) {
  if (typeof result === 'string') return result
  if (!result || typeof result !== 'object') return ''

  for (const candidate of [result.response, result.text, result.output, result.content, result.result]) {
    if (typeof candidate === 'string') return candidate
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      try {
        return JSON.stringify(candidate)
      } catch {
        return ''
      }
    }
  }

  const choice = Array.isArray(result.choices) ? result.choices[0] : null
  if (typeof choice?.text === 'string') return choice.text
  if (typeof choice?.message?.content === 'string') return choice.message.content
  if (choice?.message?.content && typeof choice.message.content === 'object') {
    try {
      return JSON.stringify(choice.message.content)
    } catch {
      return ''
    }
  }
  return ''
}
function removeMarkdownFences(text) {
  const value = String(text || '').trim()
  const fencedJson = value.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return fencedJson ? fencedJson[1].trim() : value
}

function extractJsonObject(text) {
  const unfenced = removeMarkdownFences(text)
  const firstBrace = unfenced.indexOf('{')
  const lastBrace = unfenced.lastIndexOf('}')
  if (firstBrace === -1 || lastBrace <= firstBrace) return { ok: false, error: 'model_returned_non_json' }
  return { ok: true, text: cleanString(unfenced.slice(firstBrace, lastBrace + 1), 8000) }
}

function normalizeModelOutput(text) {
  const extracted = extractJsonObject(text)
  if (!extracted.ok) return extracted
  if (!extracted.text.startsWith('{') || !extracted.text.endsWith('}')) return { ok: false, error: 'model_returned_non_json' }
  return extracted
}

function sanitizeExample(example) {
  if (!example || typeof example !== 'object' || Array.isArray(example)) return null
  const zh = cleanString(example.zh, 160)
  const pinyin = cleanString(example.pinyin, 180)
  const vi = cleanString(example.vi, 180)
  if (!zh && !pinyin && !vi) return null
  return { zh, pinyin, vi }
}

function unwrapVocabularyCandidate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  for (const key of ['data', 'vocabulary', 'result', 'item']) {
    if (raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) return raw[key]
  }
  return raw
}

function normalizeModelFieldName(value = '') {
  return String(value || '').replace(/[^a-z0-9]/gi, '').toLowerCase()
}

function getModelField(value = {}, aliases = []) {
  for (const alias of aliases) {
    if (Object.prototype.hasOwnProperty.call(value, alias)) return value[alias]
  }

  const normalizedAliases = new Set(aliases.map(normalizeModelFieldName))
  const matchingKey = Object.keys(value).find((key) => normalizedAliases.has(normalizeModelFieldName(key)))
  return matchingKey ? value[matchingKey] : undefined
}

function sanitizeVocabularyData(raw) {
  const value = unwrapVocabularyCandidate(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const hanzi = cleanString(
    getModelField(value, ['hanzi', 'chinese', 'chineseWord', 'chineseText', 'chineseCharacters', 'chineseCharacter', 'simplifiedChinese', 'characters', 'term', 'word']),
    80,
  )
  const pinyin = cleanString(getModelField(value, ['pinyin', 'pinyinWithTones', 'romanization', 'pronunciation', 'pronunciationPinyin']), 120)
  const meaningVi = cleanString(
    getModelField(value, ['meaningVi', 'vietnameseMeaning', 'meaningVietnamese', 'meaning', 'definition', 'translation']),
    180,
  )
  const requestedWordType = cleanString(getModelField(value, ['wordType', 'partOfSpeech', 'pos']), 40)
  const requestedTopicId = cleanString(getModelField(value, ['suggestedTopicId', 'topicId']), 80)
  const requestedConfidence = cleanString(getModelField(value, ['confidence']), 20)
  const wordType = VALID_WORD_TYPES.has(requestedWordType) ? requestedWordType : 'other'
  const partOfSpeech = wordType
  const suggestedTopicId = VALID_TOPIC_IDS.has(requestedTopicId) ? requestedTopicId : 'other'
  const confidence = requestedConfidence === 'low' ? 'low' : 'medium'
  const suggestedLessonId = cleanString(getModelField(value, ['suggestedLessonId', 'lessonId']), 80) || null
  const candidateExamples = getModelField(value, ['examples', 'exampleSentences', 'example'])
  const examplesSource = Array.isArray(candidateExamples)
    ? candidateExamples
    : (candidateExamples && typeof candidateExamples === 'object' ? [candidateExamples] : [])
  const examples = examplesSource.map(sanitizeExample).filter(Boolean).slice(0, MAX_EXAMPLES)
  return { hanzi, pinyin, meaningVi, wordType, partOfSpeech, suggestedTopicId, suggestedLessonId, examples, confidence }
}
function hasHanzi(value = '') {
  return /[\u4e00-\u9fff]/.test(String(value || ''))
}

function isPinyinLike(value = '') {
  const text = cleanString(value, 180)
  if (!text) return false
  if (hasHanzi(text)) return false
  if (/[0-9]/.test(text)) return false
  if (!/^[A-Za-zĀāÁáǍǎÀàĒēÉéĚěÈèĪīÍíǏǐÌìŌōÓóǑǒÒòŪūÚúǓǔÙùǕǖǗǘǙǚǛǜÜüḾḿŃńŇňǸǹ\s'.’·-]+$/u.test(text)) return false
  if (!/[aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(text)) return false
  return !/\b(toi|ban|minh|nghia|sua|dau|tra|la|tieng|trung)\b/i.test(normalizeForScope(text))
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
  return normalizeForScope(query).split(/\s+/).filter((token) => token.length >= 2)
}

function resultTokens(data = {}) {
  return normalizeForScope([
    data.hanzi, data.meaningVi,
    ...(data.examples || []).flatMap((example) => [example.zh, example.vi]),
  ].join(' ')).split(/\s+/).filter((token) => token.length >= 2)
}

function hasQueryResultAlignment(query, data) {
  const normalizedQuery = normalizeForScope(query)
  if (!normalizedQuery) return true
  if (hasHanzi(query)) return cleanString(data.hanzi).includes(cleanString(query)) || (data.examples || []).some((example) => cleanString(example.zh).includes(cleanString(query)))
  const qTokens = queryTokens(query)
  if (!qTokens.length) return true
  const rTokens = new Set(resultTokens(data))
  const overlap = qTokens.filter((token) => rTokens.has(token)).length
  return qTokens.length <= 1 ? overlap >= 1 : overlap / qTokens.length >= 0.6
}

function createValidation(errors = [], warnings = []) {
  const uniqueErrors = [...new Set(errors)]
  return { status: uniqueErrors[0] || VALIDATION_STATUS.VALID, errors: uniqueErrors, warnings }
}

function validateVocabularyCandidate(raw, query) {
  const data = sanitizeVocabularyData(raw)
  const errors = []
  if (!data || !data.hanzi || !data.pinyin || !data.meaningVi) return { accepted: false, data, validation: createValidation([VALIDATION_STATUS.INVALID_SCHEMA]) }
  if (!hasHanzi(data.hanzi) || /\b(toi|ban|minh|sua|dau|tra)\b/i.test(normalizeForScope(data.hanzi))) errors.push(VALIDATION_STATUS.INVALID_HANZI)
  if (!isPinyinLike(data.pinyin)) errors.push(VALIDATION_STATUS.INVALID_PINYIN)
  if (!VALID_WORD_TYPES.has(data.wordType)) errors.push(VALIDATION_STATUS.INVALID_SCHEMA)
  if (data.confidence === 'low') errors.push(VALIDATION_STATUS.LOW_CONFIDENCE)
  for (const example of data.examples) {
    if (!hasHanzi(example.zh) || !isPinyinLike(example.pinyin) || !example.vi) {
      errors.push(VALIDATION_STATUS.EXAMPLE_MISMATCH)
      break
    }
  }
  if (hasDuplicateExamples(data.examples)) errors.push(VALIDATION_STATUS.DUPLICATE_EXAMPLES)
  if (!hasQueryResultAlignment(query, data)) errors.push(VALIDATION_STATUS.MEANING_MISMATCH)
  const validation = createValidation(errors)
  return { accepted: validation.status === VALIDATION_STATUS.VALID, data, validation }
}

function parseModelOutput(text, query = '') {
  const normalized = normalizeModelOutput(text)
  if (!normalized.ok) return normalized
  let parsed
  try { parsed = JSON.parse(normalized.text) } catch { return { ok: false, error: 'invalid_model_json' } }
  const validation = validateVocabularyCandidate(parsed, query)
  if (!validation.accepted) {
    return {
      ok: false,
      error: 'invalid_model_response',
      data: validation.data,
      validation: validation.validation,
      diagnosticKeys: Object.keys(parsed).slice(0, 20).map((key) => cleanString(key, 80)),
    }
  }
  return { ok: true, data: validation.data, validation: validation.validation }
}

async function callWorkersAi(env, query) {
  if (!env?.AI || typeof env.AI.run !== 'function') {
    return { ok: false, status: 503, error: 'missing_workers_ai_binding', inferenceAttempted: false }
  }

  const model = getAiModel(env)
  let result
  try {
    result = await env.AI.run(model, buildAiPayload(query))
  } catch (error) {
    console.warn('Workers AI inference failed', {
      name: cleanString(error?.name, 60),
      message: cleanString(error?.message, 180),
    })
    return { ok: false, status: 502, error: 'workers_ai_request_failed', inferenceAttempted: true }
  }

  const text = extractModelText(result)
  if (!text) return { ok: false, status: 502, error: 'empty_model_response', inferenceAttempted: true }
  const parsed = parseModelOutput(text, query)
  if (!parsed.ok) {
    const diagnostics = parsed.data
      ? {
        hanziLength: String(parsed.data.hanzi || '').length,
        pinyinLength: String(parsed.data.pinyin || '').length,
        meaningLength: String(parsed.data.meaningVi || '').length,
        examples: Array.isArray(parsed.data.examples) ? parsed.data.examples.length : -1,
        wordType: parsed.data.wordType || null,
      }
      : null
    console.warn('Workers AI vocabulary output rejected', {
      error: parsed.error,
      validationStatus: parsed.validation?.status || null,
      diagnosticKeys: parsed.diagnosticKeys || [],
      diagnostics,
    })
    return {
      ok: false,
      status: 422,
      error: parsed.error,
      validation: parsed.validation,
      inferenceAttempted: true,
    }
  }
  return {
    ok: true,
    status: 200,
    model,
    data: parsed.data,
    validation: parsed.validation,
    inferenceAttempted: true,
  }
}

function handleHealth(request, env) {
  return jsonResponse(request, env, {
    ok: true,
    status: 'healthy',
    service: SERVICE,
    provider: PROVIDER,
    bindingConfigured: Boolean(env?.AI && typeof env.AI.run === 'function'),
    timestamp: new Date().toISOString(),
    requestId: createRequestId(),
  })
}

async function handlePost(request, env) {
  const startedAt = Date.now()
  let body
  try {
    body = await request.json()
  } catch {
    return jsonResponse(request, env, {
      ok: false,
      error: 'invalid_json',
      provider: PROVIDER,
      externalAiUsed: false,
      latencyMs: 0,
      requestId: createRequestId(),
    }, 400)
  }

  const validation = validateRequestBody(body)
  if (!validation.ok) {
    return jsonResponse(request, env, {
      ok: false,
      error: validation.error,
      provider: PROVIDER,
      externalAiUsed: false,
      latencyMs: 0,
      requestId: createRequestId(),
    }, 400)
  }

  const aiResult = await callWorkersAi(env, validation.query)
  const latencyMs = Math.max(0, Date.now() - startedAt)
  if (!aiResult.ok) {
    return jsonResponse(request, env, {
      ok: false,
      error: aiResult.error,
      validation: aiResult.validation || null,
      provider: PROVIDER,
      externalAiUsed: Boolean(aiResult.inferenceAttempted),
      latencyMs,
      requestId: createRequestId(),
    }, aiResult.status)
  }

  return jsonResponse(request, env, {
    ok: true,
    provider: PROVIDER,
    model: aiResult.model,
    data: aiResult.data,
    validation: aiResult.validation,
    externalAiUsed: true,
    latencyMs,
    requestId: createRequestId(),
  })
}

function handleOptions(request, env) {
  const url = new URL(request.url)
  const originStatus = getOriginStatus(request, env)
  if (!isAllowedRoute(url.pathname)) return jsonResponse(request, env, { ok: false, error: 'not_found' }, 404)
  if (!originStatus.allowed) return jsonResponse(request, env, { ok: false, error: 'cors_origin_not_allowed' }, 403)
  return new Response(null, { status: 204, headers: corsHeaders(request, env) })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const originStatus = getOriginStatus(request, env)
    if (request.method === 'OPTIONS') return handleOptions(request, env)
    if (!originStatus.allowed) return jsonResponse(request, env, { ok: false, error: 'cors_origin_not_allowed' }, 403)
    if (!isAllowedRoute(url.pathname)) return jsonResponse(request, env, { ok: false, error: 'not_found' }, 404)
    if (url.pathname === '/health') {
      if (request.method !== 'GET') return jsonResponse(request, env, { ok: false, error: 'method_not_allowed' }, 405, { Allow: 'GET, OPTIONS' })
      return handleHealth(request, env)
    }
    if (request.method !== 'POST') return jsonResponse(request, env, { ok: false, error: 'method_not_allowed' }, 405, { Allow: 'POST, OPTIONS' })
    if (url.pathname === '/study-tip') return handleStudyTipPost(request, env)
    return handlePost(request, env)
  },
}

export const __test__ = {
  buildPrompt,
  parseModelOutput,
  removeMarkdownFences,
  sanitizeVocabularyData,
  validateRequestBody,
  validateVocabularyCandidate,
  validateStudyTipRequestBody,
  validateStudyTipCandidate,
  buildStudyTipPrompt,
  handleStudyTipPost,
  handleHealth,
  getAllowedOrigins,
  isAllowedOrigin,
  isHanyuPreviewOrigin,
  extractJsonObject,
  unwrapVocabularyCandidate,
}
