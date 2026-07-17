import {
  VOCABULARY_VALIDATION_OUTCOMES,
  VOCABULARY_VALIDATOR_VERSION,
  validateVocabularyCandidateCore,
} from '../../../shared/hanyu-panda/vocabulary-validation-core.js'
import {
  createFirebaseTokenVerifier,
  parseBearerToken,
} from './firebase-auth.js'
import {
  MAX_QUERY_CODE_POINTS,
  STUDY_TIP_BODY_LIMIT_BYTES,
  STUDY_TIP_JSON_SCHEMA,
  VOCABULARY_BODY_LIMIT_BYTES,
  VOCABULARY_JSON_SCHEMA,
  corsHeaders,
  extractDocumentedModelOutput,
  getOriginPolicy,
  isJsonContentType,
  readBoundedJson,
  sanitizeModelUsage,
  validateStrictStudyTipOutput,
  validateStrictVocabularyOutput,
  validateStudyTipRequest,
  validateVocabularyRequest,
} from './worker-contract.js'

export const FIXED_AI_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8'
export const MODEL_TIMEOUT_MS = 15_000
export const VOCABULARY_FIRST_MAX_TOKENS = 768
export const VOCABULARY_RETRY_MAX_TOKENS = 1_024
export const VOCABULARY_MAX_ATTEMPTS = 2
export const WORKER_CACHE_TTL_SECONDS = 1_200
export const VOCABULARY_PROMPT_VERSION = 'panda-vocabulary-qwen-v3'
export const STUDY_TIP_PROMPT_VERSION = 'panda-study-tip-qwen-v4'
export const STUDY_TIP_MAX_TOKENS = 256
export const RESPONSE_SCHEMA_VERSION = 3
export const MODEL_CONFIG_VERSION = 'qwen3-30b-a3b-fp8-fixed-v4'

const PROVIDER = 'cloudflare_workers_ai'
const SERVICE = 'hanyu-panda-ai-proxy'
const PROTECTED_ROUTES = new Set(['/vocabulary', '/study-tip'])
const ALLOWED_ROUTES = new Set(['/health', ...PROTECTED_ROUTES])

const RATE_BINDINGS = Object.freeze({
  '/vocabulary': Object.freeze({
    request: Object.freeze([
      { name: 'VOCAB_REQUEST_10S', retryAfterSeconds: 10 },
      { name: 'VOCAB_REQUEST_60S', retryAfterSeconds: 60 },
    ]),
    model: Object.freeze([
      { name: 'VOCAB_MODEL_60S', retryAfterSeconds: 60 },
    ]),
  }),
  '/study-tip': Object.freeze({
    request: Object.freeze([
      { name: 'STUDY_REQUEST_10S', retryAfterSeconds: 10 },
      { name: 'STUDY_REQUEST_60S', retryAfterSeconds: 60 },
    ]),
    model: Object.freeze([
      { name: 'STUDY_MODEL_60S', retryAfterSeconds: 60 },
    ]),
  }),
})

const VOCABULARY_SYSTEM_PROMPT = [
  '/no_think',
  'Return exactly one compact Chinese-Vietnamese vocabulary JSON object and nothing else.',
  'Use only these keys: hanzi, pinyin, meaningVi, wordType, examples, confidence.',
  'wordType must be noun, verb, adjective, adverb, phrase, word, or other.',
  'confidence must be high, medium, or low.',
  'examples is optional. When present, use zero or one object with keys zh, pinyin, vi.',
  'Do not spend tokens generating an example unless it is short and unquestionably correct.',
  'Stay on the exact requested headword and direction. Never substitute a related word.',
  'For Vietnamese compounds, idioms, plants, foods, names, and fixed expressions, use the conventional lexical Chinese equivalent; never translate word-by-word.',
  'For vi_to_zh, meaningVi may be a natural Vietnamese synonym or concise paraphrase of the request.',
  'Use pinyin with tone marks.',
  'Do not output Markdown, code fences, reasoning, explanations, lesson IDs, approval claims, prompts, or user data.',
].join(' ')


const STUDY_TIP_SYSTEM_PROMPT = [
  '/no_think',
  'Return one minified Vietnamese JSON object only: {"tipVi":"...","reasonVi":"..."}.',
  'Write like a supportive Hanyu Panda learning coach, not a generic system message.',
  'Use one short sentence per value and only supplied deterministic facts.',
  'Mention the exact supplied targetLessonTitle when a lesson target exists.',
  'Do not use numerals, percentages, durations, counts, repetitions, quantities, or numbered steps except digits already present inside the exact targetLessonTitle.',
  'Digits already present inside the exact targetLessonTitle may be copied unchanged.',
  'Explain why the recommended action fits the learner progress without medical or psychological judgments.',
  'Never invent lesson targets or actions.',
].join(' ')

class ModelTimeoutError extends Error {
  constructor() {
    super('model_timeout')
    this.name = 'ModelTimeoutError'
    this.code = 'model_timeout'
  }
}

function createRequestId() {
  return globalThis.crypto?.randomUUID?.()
    || `worker_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function normalizeRequestId(value) {
  if (typeof value !== 'string') return ''
  const normalized = value.trim()
  return /^[A-Za-z0-9._:-]{1,160}$/.test(normalized) ? normalized : ''
}

function parseBoolean(value) {
  return String(value || '').trim().toLowerCase() === 'true'
}

function resolveWorkerBuildId(env = {}) {
  return String(
    env.WORKER_BUILD_ID
    || env.CF_VERSION_METADATA?.id
    || 'local',
  ).trim()
}

function resolveWorkerEnvironment(env = {}) {
  return String(
    env.ENVIRONMENT
    || env.NODE_ENV
    || 'production',
  ).trim()
}

function boundedInteger(value, fallback, { min, max }) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback
  return parsed
}

function resolveVocabularyRuntimeConfig(env = {}) {
  return Object.freeze({
    firstMaxTokens: boundedInteger(
      env.VOCABULARY_MAX_TOKENS,
      VOCABULARY_FIRST_MAX_TOKENS,
      { min: 256, max: 1_024 },
    ),
    retryMaxTokens: boundedInteger(
      env.VOCABULARY_RETRY_MAX_TOKENS,
      VOCABULARY_RETRY_MAX_TOKENS,
      { min: 512, max: 1_536 },
    ),
    timeoutMs: boundedInteger(
      env.VOCABULARY_MODEL_TIMEOUT_MS,
      MODEL_TIMEOUT_MS,
      { min: 5_000, max: 15_000 },
    ),
    maxAttempts: boundedInteger(
      env.VOCABULARY_MAX_ATTEMPTS,
      VOCABULARY_MAX_ATTEMPTS,
      { min: 1, max: 2 },
    ),
  })
}

function roundDuration(value) {
  return Math.max(0, Math.round(Number(value) || 0))
}

function createTiming(now) {
  return {
    startedAt: now(),
    totalMs: 0,
    authMs: 0,
    rateLimitMs: 0,
    parseMs: 0,
    cacheMs: 0,
    modelMs: 0,
    validationMs: 0,
  }
}

async function measure(timing, field, now, task, { accumulate = false } = {}) {
  const startedAt = now()
  try {
    return await task()
  } finally {
    const duration = roundDuration(now() - startedAt)
    timing[field] = accumulate ? timing[field] + duration : duration
  }
}

function publicTiming(timing, now) {
  const result = {
    totalMs: roundDuration(now() - timing.startedAt),
    authMs: roundDuration(timing.authMs),
    rateLimitMs: roundDuration(timing.rateLimitMs),
    parseMs: roundDuration(timing.parseMs),
    cacheMs: roundDuration(timing.cacheMs),
    modelMs: roundDuration(timing.modelMs),
    validationMs: roundDuration(timing.validationMs),
  }
  timing.totalMs = result.totalMs
  return result
}

function serverTimingHeader(timing) {
  return [
    ['auth', timing.authMs],
    ['rate', timing.rateLimitMs],
    ['parse', timing.parseMs],
    ['cache', timing.cacheMs],
    ['model', timing.modelMs],
    ['validation', timing.validationMs],
    ['total', timing.totalMs],
  ].map(([name, duration]) => `${name};dur=${roundDuration(duration)}`).join(', ')
}

async function defaultHashUid(uid) {
  if (!uid || !globalThis.crypto?.subtle) return null
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(String(uid)),
  )
  return [...new Uint8Array(digest)]
    .slice(0, 12)
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')
}

async function defaultRunModelWithTimeout(run, timeoutMs) {
  let timeoutId
  try {
    return await Promise.race([
      Promise.resolve().then(run),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => reject(new ModelTimeoutError()), timeoutMs)
      }),
    ])
  } finally {
    clearTimeout(timeoutId)
  }
}

async function defaultRateLimiter({ env, route, stage, key }) {
  const specs = RATE_BINDINGS[route]?.[stage]
  if (!specs?.length) return { ok: false, unavailable: true }

  const calls = specs.map(async (spec) => {
    const binding = env?.[spec.name]
    if (!binding || typeof binding.limit !== 'function') {
      return { ...spec, unavailable: true, success: false }
    }
    try {
      const result = await binding.limit({ key })
      return { ...spec, success: result?.success === true }
    } catch {
      return { ...spec, unavailable: true, success: false }
    }
  })
  const results = await Promise.all(calls)
  if (results.some((result) => result.unavailable)) {
    return { ok: false, unavailable: true }
  }
  const rejected = results.filter((result) => !result.success)
  if (rejected.length) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(...rejected.map((result) => result.retryAfterSeconds)),
    }
  }
  return { ok: true }
}

function createDefaultCache() {
  const cache = globalThis.caches?.default
  if (!cache) return null

  const requestForKey = (key) => new Request(
    `https://hanyu-panda-worker-cache.invalid/${encodeURIComponent(key)}`,
    { method: 'GET' },
  )

  return Object.freeze({
    async match(key) {
      const response = await cache.match(requestForKey(key))
      if (!response) return null
      try {
        return await response.json()
      } catch {
        return null
      }
    },
    async put(key, value, ttlSeconds) {
      await cache.put(requestForKey(key), new Response(JSON.stringify(value), {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSeconds}`,
        },
      }))
    },
  })
}

function createCacheKey(canonicalQuery) {
  return [
    '/vocabulary',
    canonicalQuery.queryHash,
    canonicalQuery.direction,
    FIXED_AI_MODEL,
    VOCABULARY_PROMPT_VERSION,
    RESPONSE_SCHEMA_VERSION,
    VOCABULARY_VALIDATOR_VERSION,
  ].join('|')
}

function buildVocabularyPayload(canonicalQuery, {
  attempt = 1,
  runtimeConfig = resolveVocabularyRuntimeConfig(),
} = {}) {
  const normalizedAttempt = Math.max(1, Math.min(runtimeConfig.maxAttempts, Number(attempt) || 1))
  const retry = normalizedAttempt > 1

  return {
    messages: [
      { role: 'system', content: VOCABULARY_SYSTEM_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          direction: canonicalQuery.direction,
          query: canonicalQuery.phraseCandidate,
          instruction: retry
            ? '/no_think Return only the smallest valid JSON object. Omit examples.'
            : '/no_think Return only valid JSON.',
        }),
      },
    ],
    temperature: 0,
    top_p: 0.1,
    top_k: 10,
    repetition_penalty: 1.05,
    seed: 7,
    max_tokens: retry
      ? runtimeConfig.retryMaxTokens
      : runtimeConfig.firstMaxTokens,
    stream: false,
    response_format: {
      type: 'json_schema',
      json_schema: VOCABULARY_JSON_SCHEMA,
    },
  }
}


function buildStudyTipPayload(validation) {
  // FIX STUDY TIP TRUNCATION: keep the prompt and response budget compact so
  // Qwen returns the whole strict JSON object instead of stopping at max_tokens.
  return {
    messages: [
      { role: 'system', content: STUDY_TIP_SYSTEM_PROMPT },
      {
        role: 'user',
        content: JSON.stringify({
          facts: validation.facts,
          allowedAction: validation.allowedAction,
          instruction: '/no_think Minified JSON only. Sound like a supportive Panda coach. Mention the exact targetLessonTitle when available. Do not invent numbers, durations, counts, percentages, or repetitions. tipVi and reasonVi <= one short sentence.',
        }),
      },
    ],
    temperature: 0,
    top_p: 0.1,
    max_tokens: STUDY_TIP_MAX_TOKENS,
    stream: false,
    response_format: {
      type: 'json_schema',
      json_schema: STUDY_TIP_JSON_SCHEMA,
    },
  }
}

function removeKnownStudyFactText(value, validation) {
  const title = String(validation?.facts?.targetLessonTitle || '').trim()
  if (!title) return String(value || '')
  return String(value || '').split(title).join('')
}

function validateStudyTipSemantics(data, validation) {
  const errors = []
  const combined = `${data.tipVi} ${data.reasonVi}`
  if (combined.length > 500 || (combined.match(/[.!?]+/g) || []).length > 3) {
    errors.push('study_tip_too_long')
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
  const numbers = [...removeKnownStudyFactText(combined, validation).matchAll(/\b\d{1,3}\b/g)].map((match) => Number(match[0]))
  if (numbers.some((number) => !allowedNumbers.has(number))) {
    errors.push('study_tip_invented_metric')
  }
  return {
    accepted: errors.length === 0,
    validation: {
      status: errors.length ? 'rejected' : 'valid',
      errors: [...new Set(errors)],
    },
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

/**
 * FIX STUDY TIP SEMANTIC REJECTION:
 * The model is allowed to fail semantic validation, but the learner must still
 * receive a deterministic action derived only from the validated request.
 * No second model call is made and the original rejection code stays in
 * telemetry/validation for monitoring.
 */
function buildDeterministicStudyTipFallback(validation, errorCode) {
  const facts = validation.facts || {}
  const allowedAction = validation.allowedAction || {}
  const reasonCode = String(facts.reasonCode || '').trim()

  const lessonName = String(facts.targetLessonTitle || 'bài học phù hợp').trim()
  let tipVi = 'Panda gợi ý bạn xem lại tiến độ học tập hôm nay.'
  let reasonVi = 'Tổng quan tiến độ sẽ giúp bạn chọn đúng nội dung cần tiếp tục hoặc ôn lại.'

  if (['weak_questions', 'review_due'].includes(reasonCode)) {
    tipVi = `Panda đề xuất luyện lại bài “${lessonName}”.`
    reasonVi = 'Các câu còn chưa vững cho thấy đây là nội dung nên ưu tiên trước khi làm Quiz tiếp theo.'
  } else if (reasonCode === 'low_quiz_score') {
    tipVi = `Panda đề xuất xem lại bài “${lessonName}”.`
    reasonVi = 'Kết quả Quiz gần nhất cho thấy bạn nên củng cố nội dung cốt lõi trước khi thử lại.'
  } else if (reasonCode === 'continue_lesson') {
    tipVi = `Panda nhận thấy bạn đang học dở bài “${lessonName}”.`
    reasonVi = 'Tiếp tục đúng bài đang dang dở sẽ giúp duy trì mạch học và tránh phải bắt đầu lại.'
  } else if (reasonCode === 'start_lesson') {
    tipVi = `Panda gợi ý bắt đầu với bài “${lessonName}”.`
    reasonVi = 'Đây là bước tiếp theo phù hợp với lộ trình học hiện tại của bạn.'
  }

  return {
    ok: true,
    status: 'fallback',
    fallbackUsed: true,
    action: 'generate_daily_study_tip',
    source: 'deterministic_fallback',
    provider: PROVIDER,
    externalAiUsed: true,
    data: {
      title: 'Gợi ý của Hanyu Panda',
      tipVi,
      reasonVi,
      actionLabel: studyTipActionLabel(allowedAction.type),
      actionType: allowedAction.type,
      targetId: allowedAction.targetId,
    },
    validation: {
      status: 'fallback',
      errors: [errorCode || 'study_tip_semantic_rejected'],
    },
  }
}

function isModelTimeout(error) {
  return error?.code === 'model_timeout' || error?.name === 'ModelTimeoutError'
}

/**
 * FIX 422-05: Lỗi parse/schema từ provider không phải semantic rejection.
 *
 * Trước đây Worker truyền candidate=null vào semantic validator, khiến mọi lỗi
 * provider bị che thành invalid_schema và bị đếm như hard rejected. Hàm này giữ
 * nguyên reason code nhưng không lộ raw model output.
 */
function createProviderOutputValidation(reasonCode) {
  const normalizedReason = typeof reasonCode === 'string' && reasonCode.trim()
    ? reasonCode.trim().slice(0, 120)
    : 'provider_invalid_response'

  return {
    validatorVersion: VOCABULARY_VALIDATOR_VERSION,
    status: 'provider_error',
    errors: [normalizedReason],
    warnings: [],
    reasonCodes: [normalizedReason],
    schemaValid: false,
    autoChecksPassed: false,
    semanticReviewRequired: false,
    blockingWarnings: [],
    verificationLevel: 'provider_error',
    queryAligned: null,
    reverseLookupAligned: null,
    pinyinAligned: null,
    examplesAligned: null,
    evidence: null,
  }
}

function publicVocabularyValidation(validation) {
  if (!validation || typeof validation !== 'object') return null
  const evidence = validation.evidence && typeof validation.evidence === 'object'
    ? {
        direction: validation.evidence.direction || null,
        query: validation.evidence.query || null,
        queryNoTone: validation.evidence.queryNoTone || null,
        trustedQueryCandidateCount: Number(validation.evidence.trustedQueryCandidateCount || 0),
      }
    : null
  return { ...validation, evidence }
}

function hasRequiredRateBindings(env) {
  return Object.values(RATE_BINDINGS)
    .flatMap((route) => [...route.request, ...route.model])
    .every((spec) => typeof env?.[spec.name]?.limit === 'function')
}

function createContext(request, route, origin, now) {
  const suppliedRequestId = normalizeRequestId(request.headers.get('X-Request-ID'))
  return {
    route,
    origin,
    suppliedRequestId,
    requestId: suppliedRequestId || createRequestId(),
    uid: null,
    queryHash: null,
    internalErrorCode: null,
    validationStatus: null,
    cache: { hit: false, layer: 'none' },
    model: {
      name: FIXED_AI_MODEL,
      promptVersion: route === '/study-tip' ? STUDY_TIP_PROMPT_VERSION : VOCABULARY_PROMPT_VERSION,
      usage: null,
      attemptCount: 0,
      retryUsed: false,
      firstAttemptError: null,
      firstAttemptModelMs: 0,
      retryAttemptModelMs: 0,
    },
    timing: createTiming(now),
  }
}

function createWorkerResponse(request, env, context, body, status, headers, timing) {
  return new Response(JSON.stringify({
    ...body,
    requestId: context.requestId,
    timing,
    cache: context.cache,
    model: {
      name: context.model.name,
      promptVersion: context.model.promptVersion,
      usage: context.model.usage,
    },
  }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Request-ID': context.requestId,
      'Server-Timing': serverTimingHeader(timing),
      ...corsHeaders(context.origin),
      ...headers,
    },
  })
}

export function createWorker(dependencies = {}) {
  const now = dependencies.now || (() => Date.now())
  const tokenVerifier = dependencies.tokenVerifier || createFirebaseTokenVerifier({ now })
  const rateLimiter = dependencies.rateLimiter || defaultRateLimiter
  const cacheAdapter = Object.prototype.hasOwnProperty.call(dependencies, 'cache')
    ? dependencies.cache
    : createDefaultCache()
  const runModelWithTimeout = dependencies.runModelWithTimeout || defaultRunModelWithTimeout
  const hashUid = dependencies.hashUid || defaultHashUid
  const logger = dependencies.logger || ((record) => console.log(JSON.stringify(record)))

  async function finish(request, env, context, {
    body,
    status = 200,
    headers = {},
  }) {
    const timing = publicTiming(context.timing, now)
    let uidHash = null
    try {
      uidHash = await hashUid(context.uid)
    } catch {
      uidHash = null
    }
    const vocabularyBody = context.route === '/vocabulary'
      ? {
        ...body,
        engine: PROVIDER,
        source: body.source || (
          body.status === 'success' || body.status === 'requires_review'
            ? PROVIDER
            : body.status === 'clarify'
              ? 'clarification'
              : 'safe_fallback'
        ),
        canonicalQuery: context.canonicalQuery || null,
        queryHash: context.queryHash || null,
        canonicalKey: context.canonicalQuery?.phraseCandidateNoTone
          || context.canonicalQuery?.phraseCandidate
          || null,
        direction: context.canonicalQuery?.direction || null,
        attemptCount: context.model.attemptCount || 0,
        retryUsed: Boolean(context.model.retryUsed),
        firstAttemptError: context.model.firstAttemptError || null,
        firstAttemptModelMs: roundDuration(context.model.firstAttemptModelMs),
        retryAttemptModelMs: roundDuration(context.model.retryAttemptModelMs),
      }
      : body
    const response = createWorkerResponse(request, env, context, vocabularyBody, status, headers, timing)
    try {
      logger({
        event: 'panda_worker_request',
        requestId: context.requestId,
        uidHash,
        route: context.route,
        httpStatus: status,
         status: vocabularyBody.status || (vocabularyBody.ok ? 'success' : 'error'),
        errorCode: context.internalErrorCode || body.error || null,
        queryHash: context.queryHash,
        model: context.model.name,
        cacheHit: context.cache.hit,
        validationStatus: context.validationStatus,
        ...timing,
        createdAt: new Date(now()).toISOString(),
      })
    } catch {
      // Logging must never change the request outcome.
    }
    return response
  }

  async function enforceRateLimit(request, env, context, stage) {
    const result = await measure(
      context.timing,
      'rateLimitMs',
      now,
      () => rateLimiter({
        env,
        route: context.route,
        stage,
        key: `${context.uid}:${context.route}`,
      }),
      { accumulate: true },
    )
    if (result?.ok) return null
    if (result?.unavailable) {
      context.internalErrorCode = 'rate_limiter_unavailable'
      return finish(request, env, context, {
        status: 503,
        body: { ok: false, status: 'unavailable', error: 'service_unavailable' },
      })
    }
    const retryAfterSeconds = Math.max(1, Number(result?.retryAfterSeconds) || 60)
    context.internalErrorCode = `${stage}_rate_limited`
    return finish(request, env, context, {
      status: 429,
      headers: { 'Retry-After': String(retryAfterSeconds) },
      body: {
        ok: false,
        status: 'rate_limited',
        error: 'rate_limited',
        retryAfterSeconds,
      },
    })
  }

  async function callModel(env, context, payload, {
    attempt = 1,
    timeoutMs = MODEL_TIMEOUT_MS,
  } = {}) {
    if (!env?.AI || typeof env.AI.run !== 'function') {
      return { ok: false, status: 503, error: 'missing_workers_ai_binding', attempted: false }
    }

    const startedAt = now()
    context.model.attemptCount = Math.max(context.model.attemptCount, attempt)
    context.model.retryUsed = attempt > 1

    try {
      const result = await runModelWithTimeout(
        () => env.AI.run(FIXED_AI_MODEL, payload),
        timeoutMs,
      )
      const duration = roundDuration(now() - startedAt)
      context.timing.modelMs += duration
      if (attempt === 1) context.model.firstAttemptModelMs = duration
      if (attempt > 1) context.model.retryAttemptModelMs = duration
      context.model.usage = sanitizeModelUsage(result)
      return { ok: true, result, attempted: true, modelMs: duration }
    } catch (error) {
      const duration = roundDuration(now() - startedAt)
      context.timing.modelMs += duration
      if (attempt === 1) context.model.firstAttemptModelMs = duration
      if (attempt > 1) context.model.retryAttemptModelMs = duration

      if (isModelTimeout(error)) {
        return { ok: false, status: 504, error: 'model_timeout', attempted: true, timeout: true, modelMs: duration }
      }
      return { ok: false, status: 502, error: 'workers_ai_request_failed', attempted: true, modelMs: duration }
    }
  }

  function isRetryableProviderOutputError(error) {
    return [
      'model_output_truncated',
      'invalid_model_json',
      'empty_model_response',
      'invalid_model_schema',
    ].includes(error)
  }


  async function handleVocabulary(request, env, context, validation) {
    const canonicalQuery = validation.canonicalQuery
    context.canonicalQuery = canonicalQuery
    context.queryHash = canonicalQuery.queryHash
    const cacheKey = createCacheKey(canonicalQuery)

    let cached = null
    if (cacheAdapter?.match) {
      try {
        cached = await measure(
          context.timing,
          'cacheMs',
          now,
          () => cacheAdapter.match(cacheKey),
        )
      } catch {
        cached = null
      }
    }

    if (cached?.candidate) {
      const strictCached = validateStrictVocabularyOutput(cached.candidate)
      if (strictCached.ok) {
        const semantic = await measure(
          context.timing,
          'validationMs',
          now,
          () => validateVocabularyCandidateCore(strictCached.data, {
            canonicalQuery,
            validationMode: 'ai_runtime',
          }),
        )
        if (semantic.acceptedForLearner
          && semantic.validation.status === VOCABULARY_VALIDATION_OUTCOMES.VALID) {
          context.cache = { hit: true, layer: 'worker' }
          context.model.usage = cached.usage || null
          context.validationStatus = semantic.validation.status
          return finish(request, env, context, {
            body: {
              ok: true,
              status: 'success',
              provider: PROVIDER,
              data: semantic.data,
              validation: publicVocabularyValidation(semantic.validation),
              verificationLevel: semantic.validation.verificationLevel || 'ai_generated',
              externalAiUsed: false,
              eligibleForDraft: true,
            },
          })
        }
      }
    }

    const runtimeConfig = resolveVocabularyRuntimeConfig(env)
    let strict = null
    let lastProviderError = null

    for (let attempt = 1; attempt <= runtimeConfig.maxAttempts; attempt += 1) {
      const rateResponse = await enforceRateLimit(request, env, context, 'model')
      if (rateResponse) return rateResponse

      const aiResult = await callModel(
        env,
        context,
        buildVocabularyPayload(canonicalQuery, { attempt, runtimeConfig }),
        { attempt, timeoutMs: runtimeConfig.timeoutMs },
      )

      if (!aiResult.ok) {
        context.internalErrorCode = aiResult.error
        if (aiResult.timeout) {
          return finish(request, env, context, {
            status: 504,
            body: {
              ok: false,
              status: 'timeout',
              error: 'model_timeout',
              fallbackUsed: true,
              data: null,
              externalAiUsed: true,
              eligibleForDraft: false,
            },
          })
        }
        return finish(request, env, context, {
          status: aiResult.status,
          body: {
            ok: false,
            status: 'offline',
            error: aiResult.error,
            data: null,
            externalAiUsed: aiResult.attempted,
            eligibleForDraft: false,
          },
        })
      }

      const extracted = extractDocumentedModelOutput(aiResult.result)
      if (!extracted.ok) {
        lastProviderError = extracted.error
      } else {
        const currentStrict = validateStrictVocabularyOutput(extracted.value)
        if (currentStrict.ok) {
          strict = currentStrict
          break
        }
        lastProviderError = currentStrict.error
      }

      if (attempt === 1 && isRetryableProviderOutputError(lastProviderError)) {
        context.model.firstAttemptError = lastProviderError
        continue
      }
      break
    }

    if (!strict?.ok) {
      const providerValidation = createProviderOutputValidation(
        lastProviderError || 'provider_invalid_response',
      )
      context.validationStatus = providerValidation.status
      context.internalErrorCode = lastProviderError || 'provider_invalid_response'
      return finish(request, env, context, {
        status: 502,
        body: {
          ok: false,
          status: 'offline',
          error: 'provider_invalid_response',
          providerError: lastProviderError || 'provider_invalid_response',
          data: null,
          validation: publicVocabularyValidation(providerValidation),
          externalAiUsed: true,
          eligibleForDraft: false,
        },
      })
    }


    const semantic = await measure(
      context.timing,
      'validationMs',
      now,
      () => validateVocabularyCandidateCore(strict.data, {
        canonicalQuery,
        validationMode: 'ai_runtime',
      }),
    )
    context.validationStatus = semantic.validation.status

    if (!semantic.acceptedForLearner) {
      const requiresReview = semantic.validation.status
        === VOCABULARY_VALIDATION_OUTCOMES.REQUIRES_REVIEW
      context.internalErrorCode = requiresReview ? 'requires_review' : 'semantic_validation_rejected'
      return finish(request, env, context, {
        status: requiresReview ? 202 : 422,
        body: {
          ok: false,
          status: requiresReview ? 'requires_review' : 'rejected',
          error: requiresReview ? 'requires_review' : 'invalid_model_response',
          // This is the strict, sanitized candidate, not raw provider output.
          // It is returned only so the authenticated frontend can persist an
          // Admin review draft; learner rendering remains blocked while ok=false.
          data: requiresReview && semantic.eligibleForDraft
            ? semantic.data
            : null,
          validation: publicVocabularyValidation(semantic.validation),
          verificationLevel: semantic.validation.verificationLevel || null,
          externalAiUsed: true,
          eligibleForDraft: requiresReview && semantic.eligibleForDraft,
        },
      })
    }

    if (cacheAdapter?.put) {
      try {
        await measure(
          context.timing,
          'cacheMs',
          now,
          () => cacheAdapter.put(cacheKey, {
            candidate: strict.data,
            usage: context.model.usage,
          }, WORKER_CACHE_TTL_SECONDS),
          { accumulate: true },
        )
      } catch {
        // A cache write is optional and must not turn a validated answer into an error.
      }
    }

    return finish(request, env, context, {
      body: {
        ok: true,
        status: 'success',
        provider: PROVIDER,
        data: semantic.data,
        validation: publicVocabularyValidation(semantic.validation),
        verificationLevel: semantic.validation.verificationLevel || 'ai_generated',
        externalAiUsed: true,
        eligibleForDraft: semantic.eligibleForDraft,
      },
    })
  }

  async function handleStudyTip(request, env, context, validation) {
    const rateResponse = await enforceRateLimit(request, env, context, 'model')
    if (rateResponse) return rateResponse

    const aiResult = await callModel(env, context, buildStudyTipPayload(validation))
    if (!aiResult.ok) {
      context.internalErrorCode = aiResult.error
      if (aiResult.timeout) {
        return finish(request, env, context, {
          status: 504,
          body: {
            ok: false,
            status: 'timeout',
            error: 'model_timeout',
            fallbackUsed: true,
            data: null,
          },
        })
      }
      return finish(request, env, context, {
        status: aiResult.status,
        body: { ok: false, status: 'offline', error: aiResult.error, data: null },
      })
    }

    const extracted = extractDocumentedModelOutput(aiResult.result)
    const strict = extracted.ok ? validateStrictStudyTipOutput(extracted.value) : extracted
    if (!strict.ok) {
      context.validationStatus = 'rejected'
      context.internalErrorCode = strict.error
      return finish(request, env, context, {
        status: 422,
        body: {
          ok: false,
          status: 'rejected',
          error: 'invalid_study_tip_response',
          data: null,
          validation: { status: 'rejected', errors: [strict.error] },
        },
      })
    }

    const semantic = await measure(
      context.timing,
      'validationMs',
      now,
      () => validateStudyTipSemantics(strict.data, validation),
    )
    context.validationStatus = semantic.validation.status
    if (!semantic.accepted) {
      const errorCode = semantic.validation.errors[0] || 'study_tip_semantic_rejected'
      context.internalErrorCode = errorCode
      context.validationStatus = 'fallback'

      return finish(request, env, context, {
        status: 200,
        body: buildDeterministicStudyTipFallback(validation, errorCode),
      })
    }

    return finish(request, env, context, {
      body: {
        ok: true,
        status: 'success',
        fallbackUsed: false,
        action: 'generate_daily_study_tip',
        source: PROVIDER,
        provider: PROVIDER,
        externalAiUsed: true,
        data: {
          title: 'Gợi ý của Hanyu Panda',
          tipVi: strict.data.tipVi,
          reasonVi: strict.data.reasonVi,
          actionLabel: studyTipActionLabel(validation.allowedAction.type),
          actionType: validation.allowedAction.type,
          targetId: validation.allowedAction.targetId,
        },
        validation: semantic.validation,
      },
    })
  }

  return Object.freeze({
    async fetch(request, env = {}) {
      const url = new URL(request.url)
      const route = url.pathname
      const protectedRoute = PROTECTED_ROUTES.has(route)
      const originPolicy = getOriginPolicy(request, env, { requireOrigin: protectedRoute || request.method === 'OPTIONS' })
      const context = createContext(request, route, originPolicy.allowed ? originPolicy.origin : null, now)

      if (request.method === 'OPTIONS') {
        if (!ALLOWED_ROUTES.has(route)) {
          context.internalErrorCode = 'not_found'
          return finish(request, env, context, {
            status: 404,
            body: { ok: false, status: 'not_found', error: 'not_found' },
          })
        }
        if (!originPolicy.allowed) {
          context.internalErrorCode = 'cors_origin_not_allowed'
          return finish(request, env, context, {
            status: 403,
            body: { ok: false, status: 'forbidden', error: 'cors_origin_not_allowed' },
          })
        }
        const timing = publicTiming(context.timing, now)
        return new Response(null, {
          status: 204,
          headers: {
            ...corsHeaders(originPolicy.origin),
            'X-Request-ID': context.requestId,
            'Server-Timing': serverTimingHeader(timing),
          },
        })
      }

      if (!ALLOWED_ROUTES.has(route)) {
        context.internalErrorCode = 'not_found'
        return finish(request, env, context, {
          status: 404,
          body: { ok: false, status: 'not_found', error: 'not_found' },
        })
      }

      if (!originPolicy.allowed) {
        context.internalErrorCode = 'cors_origin_not_allowed'
        return finish(request, env, context, {
          status: 403,
          body: { ok: false, status: 'forbidden', error: 'cors_origin_not_allowed' },
        })
      }
      context.origin = originPolicy.origin

      if (route === '/health') {
        if (request.method !== 'GET') {
          context.internalErrorCode = 'method_not_allowed'
          return finish(request, env, context, {
            status: 405,
            headers: { Allow: 'GET, OPTIONS' },
            body: { ok: false, status: 'error', error: 'method_not_allowed' },
          })
        }
        if (request.body || Number(request.headers.get('Content-Length')) > 0) {
          context.internalErrorCode = 'health_body_not_allowed'
          return finish(request, env, context, {
            status: 400,
            body: { ok: false, status: 'error', error: 'request_body_not_allowed' },
          })
        }
        return finish(request, env, context, {
          body: {
            ok: true,
            status: 'healthy',
            service: SERVICE,
            provider: PROVIDER,
            buildId: resolveWorkerBuildId(env),
            environment: resolveWorkerEnvironment(env),
            contractVersion: RESPONSE_SCHEMA_VERSION,
            promptVersion: {
              vocabulary: VOCABULARY_PROMPT_VERSION,
              studyTip: STUDY_TIP_PROMPT_VERSION,
            },
            modelConfigVersion: MODEL_CONFIG_VERSION,
            validatorVersion: VOCABULARY_VALIDATOR_VERSION,
            bindingConfigured: Boolean(env?.AI && typeof env.AI.run === 'function'),
            authConfigured: Boolean(String(env.FIREBASE_PROJECT_ID || '').trim()),
            rateLimitConfigured: hasRequiredRateBindings(env),
          },
        })
      }

      if (request.method !== 'POST') {
        context.internalErrorCode = 'method_not_allowed'
        return finish(request, env, context, {
          status: 405,
          headers: { Allow: 'POST, OPTIONS' },
          body: { ok: false, status: 'error', error: 'method_not_allowed' },
        })
      }

      const bearer = parseBearerToken(request.headers.get('Authorization'))
      if (!bearer.ok) {
        context.internalErrorCode = bearer.internalCode
        return finish(request, env, context, {
          status: 401,
          headers: { 'WWW-Authenticate': 'Bearer' },
          body: { ok: false, status: 'unauthorized', error: 'unauthorized' },
        })
      }

      const auth = await measure(
        context.timing,
        'authMs',
        now,
        () => tokenVerifier.verify(bearer.token, {
          projectId: env.FIREBASE_PROJECT_ID,
          requireEmailVerified: parseBoolean(env.REQUIRE_VERIFIED_EMAIL),
        }),
      )
      if (!auth.ok) {
        context.internalErrorCode = auth.internalCode
        if (auth.unavailable) {
          return finish(request, env, context, {
            status: 503,
            body: { ok: false, status: 'unavailable', error: 'service_unavailable' },
          })
        }
        if (auth.forbidden) {
          return finish(request, env, context, {
            status: 403,
            body: { ok: false, status: 'forbidden', error: 'email_not_verified' },
          })
        }
        return finish(request, env, context, {
          status: 401,
          headers: { 'WWW-Authenticate': 'Bearer' },
          body: { ok: false, status: 'unauthorized', error: 'unauthorized' },
        })
      }
      context.uid = auth.uid

      const requestRateResponse = await enforceRateLimit(request, env, context, 'request')
      if (requestRateResponse) return requestRateResponse

      if (!isJsonContentType(request.headers.get('Content-Type'))) {
        context.internalErrorCode = 'unsupported_media_type'
        return finish(request, env, context, {
          status: 415,
          body: { ok: false, status: 'error', error: 'unsupported_media_type' },
        })
      }

      const bodyLimit = route === '/vocabulary'
        ? VOCABULARY_BODY_LIMIT_BYTES
        : STUDY_TIP_BODY_LIMIT_BYTES
      const parsed = await measure(
        context.timing,
        'parseMs',
        now,
        () => readBoundedJson(request, bodyLimit),
      )
      if (!parsed.ok) {
        context.internalErrorCode = parsed.error
        return finish(request, env, context, {
          status: parsed.status,
          body: { ok: false, status: 'error', error: parsed.error },
        })
      }

      const bodyRequestId = normalizeRequestId(parsed.value?.requestId)
      if (!bodyRequestId || (context.suppliedRequestId && bodyRequestId !== context.suppliedRequestId)) {
        context.internalErrorCode = 'request_id_mismatch'
        return finish(request, env, context, {
          status: 400,
          body: { ok: false, status: 'error', error: 'invalid_request_schema' },
        })
      }
      if (!context.suppliedRequestId) context.requestId = bodyRequestId

      const validation = route === '/vocabulary'
        ? validateVocabularyRequest(parsed.value)
        : validateStudyTipRequest(parsed.value)
      if (!validation.ok) {
        context.internalErrorCode = validation.error
        return finish(request, env, context, {
          status: 400,
          body: { ok: false, status: 'error', error: validation.error },
        })
      }

      return route === '/vocabulary'
        ? handleVocabulary(request, env, context, validation)
        : handleStudyTip(request, env, context, validation)
    },
  })
}

const worker = createWorker()
export default worker

export const __test__ = Object.freeze({
  RATE_BINDINGS,
  ModelTimeoutError,
  buildDeterministicStudyTipFallback,
  buildStudyTipPayload,
  buildVocabularyPayload,
  createCacheKey,
  createDefaultCache,
  defaultHashUid,
  defaultRateLimiter,
  defaultRunModelWithTimeout,
  publicVocabularyValidation,
  resolveVocabularyRuntimeConfig,
  validateStudyTipSemantics,
})
