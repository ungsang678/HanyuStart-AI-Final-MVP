import { createPandaAnswer } from './panda-answer-normalizer.js'
import {
  findUnifiedVocabularyByHanzi,
  findUnifiedVocabularyByVietnamese,
  resolveTrustedVietnameseVocabularyMatch,
  getExamplesForVocabulary,
  getHanziMetadata,
  normalizePandaText,
} from './knowledge/panda-knowledge-index.js'
import { findVocabularyInFirestore } from './knowledge/firestore-knowledge-service.js'
import { callAiVocabularyLookup } from './providers/ai-vocabulary-provider.js'
import { isExternalVocabularyEligible } from './panda-external-ai-eligibility.js'
import { recordPandaAiInferenceOutcome } from './panda-health-service.js'
import {
  PANDA_INTENTS_CANONICAL,
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
} from './panda-contract.js'
import {
  findDraftByNormalizedQuery,
  createVocabularyDraft,
} from '../../firestore/ai-vocabulary-draft-service.js'

const PENDING_DRAFT_CACHE_LIMIT = 64
const PENDING_DRAFT_HIT_TTL_MS = 60 * 1000
const PENDING_DRAFT_MISS_TTL_MS = 20 * 1000
const pendingDraftCaches = new WeakMap()

function pendingDraftCacheFor(finder) {
  let cache = pendingDraftCaches.get(finder)
  if (!cache) {
    cache = { entries: new Map(), inFlight: new Map() }
    pendingDraftCaches.set(finder, cache)
  }
  return cache
}

function writePendingDraftCache(finder, key, value, now = Date.now()) {
  if (typeof finder !== 'function' || !key) return
  const cache = pendingDraftCacheFor(finder)
  cache.entries.delete(key)
  cache.entries.set(key, {
    value,
    expiresAt: now + (value ? PENDING_DRAFT_HIT_TTL_MS : PENDING_DRAFT_MISS_TTL_MS),
  })
  while (cache.entries.size > PENDING_DRAFT_CACHE_LIMIT) {
    cache.entries.delete(cache.entries.keys().next().value)
  }
}

async function findPendingDraftCached(finder, normalizedQuery, now = Date.now()) {
  if (typeof finder !== 'function') return null
  const cache = pendingDraftCacheFor(finder)
  const cached = cache.entries.get(normalizedQuery)
  if (cached && cached.expiresAt > now) return cached.value
  if (cached) cache.entries.delete(normalizedQuery)
  if (cache.inFlight.has(normalizedQuery)) return cache.inFlight.get(normalizedQuery)

  const request = Promise.resolve()
    .then(() => finder(normalizedQuery))
    .then((value) => {
      writePendingDraftCache(finder, normalizedQuery, value, now)
      return value
    })
    .finally(() => cache.inFlight.delete(normalizedQuery))
  cache.inFlight.set(normalizedQuery, request)
  return request
}

function normalizeExampleForUi(example = {}) {
  return {
    hanzi: example.hanzi || example.zh || '',
    zh: example.zh || example.hanzi || '',
    pinyin: example.pinyin || '',
    meaningVi: example.meaningVi || example.vi || '',
    vi: example.vi || example.meaningVi || '',
  }
}

function uniqueExamples(entry) {
  const seen = new Set()
  const examples = [...(entry.examples || []), ...getExamplesForVocabulary(entry.id)]

  return examples
    .map(normalizeExampleForUi)
    .filter((example) => {
      const key = `${example.zh || example.hanzi}|${example.vi || example.meaningVi}`
      if (!key.trim() || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 3)
}

export function extractViLookupCandidate(entities = {}) {
  const raw = entities.quotedText || entities.vietnameseText || ''
  const normalized = normalizePandaText(raw)

  const markerIndex = normalized.indexOf('tieng trung')
  if (markerIndex !== -1) {
    const before = normalized.slice(0, markerIndex).trim()
    return before || 'tieng trung'
  }

  return normalized
}

function getLookupQuery({ message, entities }) {
  if (entities.primaryChineseTerm) return entities.primaryChineseTerm

  const candidate = extractViLookupCandidate(entities)
  if (candidate) return candidate

  return normalizePandaText(message || '')
}

export function buildVocabularyAnswer(entry, options = {}) {
  if (!entry) return null

  const source = options.source || entry.source || PANDA_SOURCES.BUNDLED_KNOWLEDGE
  const candidate = options.candidate || entry.hanzi || entry.meaningVi || ''
  const hasMeaningVi = Boolean(entry.meaningVi && String(entry.meaningVi).trim())

  if (!hasMeaningVi) {
    return createPandaAnswer({
      ok: false,
      type: 'vocabulary',
      intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
      source,
      confidence: 'medium',
      title: `Từ vựng: ${entry.hanzi || candidate}`,
      intro: `${entry.hanzi || candidate} đọc là ${entry.pinyin || '(chưa có pinyin)'}.`,
      answer: 'Panda có dữ liệu chữ Hán/pinyin cho từ này, nhưng chưa có nghĩa tiếng Việt đã duyệt.',
      cards: [
        { label: 'Hanzi', value: entry.hanzi || '' },
        { label: 'Pinyin', value: entry.pinyin || '' },
      ],
      examples: [],
      tips: [],
      fallbackUsed: true,
      shouldLogGap: true,
      gapReason: 'missing_meaningVi',
      candidate,
      data: { vocabulary: entry },
    })
  }

  const examples = uniqueExamples(entry)

  return createPandaAnswer({
    ok: true,
    type: 'vocabulary',
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    source,
    confidence: options.confidence || 'high',
    title: `Từ vựng: ${entry.hanzi}`,
    intro: `${entry.hanzi} đọc là ${entry.pinyin}.`,
    answer: `${entry.hanzi} nghĩa là “${entry.meaningVi}”.`,
    cards: [
      { label: 'Hanzi', value: entry.hanzi },
      { label: 'Pinyin', value: entry.pinyin },
      { label: 'Nghĩa tiếng Việt', value: entry.meaningVi },
    ],
    examples,
    tips: entry.notesVi?.length
      ? entry.notesVi
      : ['Bạn có thể bấm nút phát âm để luyện nghe và đọc lại 2-3 lần.'],
    relatedActions: [
      `Tạo câu ví dụ với ${entry.hanzi}`,
      `Tạo hội thoại có từ ${entry.hanzi}`,
    ],
    candidate,
    data: { vocabulary: entry },
    meta: options.match ? {
      matchType: options.match.matchType,
      score: options.match.score,
      matchedField: options.match.matchedField,
    } : undefined,
  })
}

export function answerHanziLookup({ entities }) {
  const term = entities.primaryChineseTerm
  if (!term || term.length !== 1) return null

  const meta = getHanziMetadata(term)
  if (!meta) return null

  return createPandaAnswer({
    ok: true,
    type: 'hanzi',
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    source: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
    confidence: 'high',
    title: `Chữ Hán: ${meta.char}`,
    intro: `${meta.char} đọc là ${meta.pinyin?.join(' / ') || 'chưa có pinyin'}.`,
    answer: `${meta.char} nghĩa cơ bản là “${meta.meaningVi || 'chưa có nghĩa tiếng Việt'}”.`,
    cards: [
      { label: 'Chữ Hán', value: meta.char },
      { label: 'Pinyin', value: meta.pinyin?.join(' / ') || '' },
      { label: 'Nghĩa', value: meta.meaningVi || '' },
      { label: 'Từ thường gặp', value: (meta.commonWords || []).join(', ') },
    ],
    tips: ['Khi học chữ đơn, hãy học kèm từ ghép để nhớ nghĩa tự nhiên hơn.'],
    candidate: term,
    data: { hanzi: meta },
  })
}

export function answerVocabularyLookup({ entities }) {
  const chineseTerm = entities.primaryChineseTerm

  if (chineseTerm) {
    const exact = findUnifiedVocabularyByHanzi(chineseTerm)
    if (exact) return buildVocabularyAnswer(exact, { source: PANDA_SOURCES.BUNDLED_KNOWLEDGE, candidate: chineseTerm })

    if (chineseTerm.length === 1) return answerHanziLookup({ entities })
  }

  const viCandidate = extractViLookupCandidate(entities)

  if (viCandidate) {
    const match = resolveTrustedVietnameseVocabularyMatch(viCandidate)
    if (match) {
      return buildVocabularyAnswer(match.entry, {
        source: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
        candidate: viCandidate,
        match,
      })
    }
  }

  return null
}

export function findVocabularyForVietnameseObject(text) {
  return resolveTrustedVietnameseVocabularyMatch(text)?.entry || null
}

function buildVocabularyAnswerFromDraft(draft, options = {}) {
  const examples = (draft.examples || []).map(normalizeExampleForUi)

  return createPandaAnswer({
    ok: true,
    type: 'vocabulary',
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    source: PANDA_SOURCES.PENDING_DRAFT,
    confidence: draft.confidence || 'medium',
    title: `Từ vựng: ${draft.hanzi}`,
    intro: `${draft.hanzi} đọc là ${draft.pinyin}.`,
    answer: `${draft.hanzi} nghĩa là "${draft.meaningVi}".`,
    cards: [
      { label: 'Hanzi', value: draft.hanzi },
      { label: 'Pinyin', value: draft.pinyin },
      { label: 'Nghĩa tiếng Việt', value: draft.meaningVi },
    ],
    examples,
    tips: ['Kết quả này do AI gợi ý và đang chờ admin kiểm duyệt.'],
    relatedActions: [
      `Tạo câu ví dụ với ${draft.hanzi}`,
      `Tạo hội thoại có từ ${draft.hanzi}`,
    ],
    aiDraft: true,
    draftId: draft.id || null,
    geminiUsed: false,
    externalAiUsed: Boolean(options.externalAiUsed),
    aiProvider: options.aiProvider || null,
    provider: options.aiProvider || null,
    model: options.aiModel || null,
    candidate: draft.normalizedQuery || draft.query || draft.hanzi,
    validation: draft.validation || options.validation || undefined,
    requestId: options.requestId || null,
    latencyMs: options.latencyMs || 0,
    data: { draft },
  })
}

function notifyProgress(onProgress, state, detail = {}) {
  if (typeof onProgress !== 'function') return
  try {
    onProgress({ state, ...detail })
  } catch {
    // UI progress observers are optional and cannot alter lookup behavior.
  }
}

function safeErrorCode(error, fallback) {
  const code = String(error?.code || '').trim()
  return /^[a-z0-9_:-]{2,120}$/i.test(code) ? code : fallback
}

function isOfflineErrorCode(errorCode = '') {
  return [
    'network_error',
    'cors_origin_not_allowed',
    'missing_ai_proxy_url',
    'invalid_ai_proxy_url',
    'ai_proxy_url_requires_https',
    'ai_proxy_url_must_be_origin',
    'ai_proxy_url_must_not_include_query_or_hash',
    'ai_proxy_url_localhost_in_production',
  ].includes(errorCode)
}

function getVocabularyFallbackPresentation(errorCode, reason) {
  if (reason === 'empty_lookup_query') {
    return {
      title: 'Chưa xác định được từ cần tra',
      intro: 'Hãy nhập một từ hoặc cụm từ ngắn để Panda tra cứu.',
      answer: 'Ví dụ: “trà”, “今天” hoặc “sữa đậu nành tiếng Trung là gì”.',
    }
  }

  if (errorCode === 'timeout') {
    return {
      title: 'AI bổ sung phản hồi quá chậm',
      intro: 'Dữ liệu đã duyệt vẫn có thể dùng ngay khi có kết quả phù hợp.',
      answer: 'AI bổ sung phản hồi chậm. Bạn có thể thử lại sau hoặc tra một từ ngắn hơn.',
    }
  }

  if (errorCode === 'rate_limited') {
    return {
      title: 'AI bổ sung đang bận',
      intro: 'Panda chưa tìm được dữ liệu đã duyệt cho từ này.',
      answer: 'AI bổ sung đang bận. Vui lòng thử lại sau; Panda sẽ không hiển thị kết quả chưa được kiểm tra.',
    }
  }

  if (['invalid_response', 'invalid_model_response', 'invalid_json'].includes(errorCode)) {
    return {
      title: 'Kết quả AI chưa đủ tin cậy',
      intro: 'AI đã phản hồi nhưng kết quả không vượt qua kiểm tra chất lượng.',
      answer: 'Panda không hiển thị kết quả AI chưa đủ tin cậy. Khoảng trống dữ liệu đã được ghi nhận để admin bổ sung.',
    }
  }

  if (isOfflineErrorCode(errorCode)) {
    return {
      title: 'Không kết nối được AI bổ sung',
      intro: 'Chưa có kết quả trong dữ liệu bài học đã duyệt.',
      answer: 'AI bổ sung hiện không khả dụng. Bạn vẫn có thể tra nội dung đã duyệt hoặc thử lại sau.',
    }
  }

  return {
    title: 'Chưa có trong dữ liệu học',
    intro: 'Panda chưa tìm thấy kết quả đủ chắc chắn trong dữ liệu đã duyệt.',
    answer: 'Panda đã ghi nhận khoảng trống dữ liệu để admin bổ sung. Mình sẽ không hiển thị kết quả chưa đáng tin cậy.',
  }
}

function getVocabularyFallbackStatus({ errorCode, validation }) {
  if (errorCode === 'timeout') return PANDA_STATUSES.TIMEOUT
  if (errorCode === 'rate_limited') return PANDA_STATUSES.RATE_LIMITED
  if (isOfflineErrorCode(errorCode)) return PANDA_STATUSES.OFFLINE
  if (validation && validation.status !== PANDA_VALIDATION_STATUSES.VALID) return PANDA_STATUSES.REJECTED
  return PANDA_STATUSES.FALLBACK
}

function buildVocabularyFallback({
  lookupQuery,
  normalizedQuery,
  reason,
  validation,
  externalAiMeta = {},
  status = null,
  errorCode = null,
}) {
  const presentation = getVocabularyFallbackPresentation(errorCode, reason)

  return createPandaAnswer({
    ok: false,
    type: 'vocabulary',
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    source: PANDA_SOURCES.SAFE_FALLBACK,
    status: status || getVocabularyFallbackStatus({ errorCode, validation }),
    confidence: 'low',
    title: presentation.title,
    intro: presentation.intro,
    answer: presentation.answer,
    fallbackUsed: true,
    shouldLogGap: true,
    gapReason: reason || 'vocabulary_missing',
    candidate: normalizedQuery || lookupQuery || null,
    validation,
    error: errorCode ? { code: errorCode } : null,
    ...externalAiMeta,
  })
}

function getExternalAiMeta(aiResult = {}, candidate = null) {
  const externalAiUsed = Boolean(aiResult.externalAiUsed)
  const provider = externalAiUsed
    ? (aiResult.provider || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI)
    : null

  return {
    geminiUsed: false,
    externalAiUsed,
    aiProvider: provider,
    provider,
    model: externalAiUsed ? (aiResult.model || null) : null,
    requestId: aiResult.requestId || null,
    latencyMs: aiResult.latencyMs || 0,
    meta: {
      requestId: aiResult.requestId || null,
      latencyMs: aiResult.latencyMs || 0,
      candidate,
    },
  }
}

const DEFAULT_VOCABULARY_LOOKUP_DEPENDENCIES = Object.freeze({
  findOfficialVocabulary: findVocabularyInFirestore,
  findPendingDraft: findDraftByNormalizedQuery,
  callExternalVocabularyAi: callAiVocabularyLookup,
  createPendingDraft: createVocabularyDraft,
})

export async function answerVocabularyLookupWithAiFallback({
  message,
  entities,
  userId,
  adapter = null,
  onProgress = null,
  dependencies = null,
}) {
  const services = { ...DEFAULT_VOCABULARY_LOOKUP_DEPENDENCIES, ...(dependencies || {}) }
  const lookupQuery = getLookupQuery({ message, entities })
  const normalizedQuery = normalizePandaText(lookupQuery)

  if (!normalizedQuery) {
    return buildVocabularyFallback({ lookupQuery, normalizedQuery, reason: 'empty_lookup_query' })
  }

  notifyProgress(onProgress, 'searching_official')
  let officialMatches = []
  let officialLookupError = null
  try {
    officialMatches = await services.findOfficialVocabulary({ adapter, keyword: lookupQuery, limit: 1 })
  } catch (error) {
    officialLookupError = safeErrorCode(error, 'official_lookup_unavailable')
  }

  if (officialMatches.length) {
    return buildVocabularyAnswer(officialMatches[0], {
      source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
      candidate: lookupQuery,
    })
  }

  notifyProgress(onProgress, 'searching_local')
  const offline = answerVocabularyLookup({ entities })
  if (offline?.ok) return offline

  if (!userId) {
    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery,
      reason: 'vocabulary_missing_guest',
      errorCode: officialLookupError,
    })
  }

  notifyProgress(onProgress, 'checking_pending_draft')
  let cached = null
  let pendingDraftLookupError = null
  try {
    cached = await findPendingDraftCached(services.findPendingDraft, normalizedQuery)
  } catch (error) {
    pendingDraftLookupError = safeErrorCode(error, 'pending_draft_lookup_unavailable')
  }

  if (cached) {
    return buildVocabularyAnswerFromDraft(cached, {
      externalAiUsed: false,
      aiProvider: null,
    })
  }

  const eligibility = isExternalVocabularyEligible({
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    candidate: lookupQuery,
    officialHit: false,
    bundledHit: Boolean(offline?.ok),
    pendingDraftHit: false,
    scope: 'beginner_chinese',
  })

  if (!eligibility.eligible) {
    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery,
      reason: `external_ai_ineligible:${eligibility.reason}`,
      errorCode: pendingDraftLookupError || officialLookupError,
    })
  }

  notifyProgress(onProgress, 'calling_external_ai')
  let aiResult
  try {
    aiResult = await services.callExternalVocabularyAi(lookupQuery)
  } catch {
    aiResult = {
      ok: false,
      error: 'network_error',
      externalAiUsed: false,
      requestAttempted: true,
      latencyMs: 0,
    }
  }

  notifyProgress(onProgress, 'validating_ai_result')
  const externalAiMeta = getExternalAiMeta(aiResult, normalizedQuery)

  if (!aiResult.ok) {
    recordPandaAiInferenceOutcome({
      requestAttempted: Boolean(aiResult.requestAttempted),
      ok: false,
      errorCode: aiResult.error || null,
      validation: aiResult.validation || null,
    })

    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery,
      reason: `ai_proxy_failed:${aiResult.error || 'unknown'}`,
      validation: aiResult.validation,
      externalAiMeta,
      errorCode: aiResult.error || pendingDraftLookupError || officialLookupError,
    })
  }

  recordPandaAiInferenceOutcome({
    requestAttempted: Boolean(aiResult.requestAttempted),
    ok: true,
    validation: aiResult.validation,
  })

  try {
    const draft = await services.createPendingDraft({
      query: lookupQuery,
      normalizedQuery,
      aiResult: aiResult.data,
      validation: aiResult.validation,
      aiProvider: aiResult.provider || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
      aiModel: aiResult.model || null,
      requestedBy: userId,
    })
    writePendingDraftCache(services.findPendingDraft, normalizedQuery, draft)

    return buildVocabularyAnswerFromDraft(draft, {
      externalAiUsed: Boolean(aiResult.externalAiUsed),
      aiProvider: aiResult.provider || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
      aiModel: aiResult.model || null,
      requestId: aiResult.requestId || null,
      latencyMs: aiResult.latencyMs || 0,
      validation: aiResult.validation,
    })
  } catch (error) {
    // A validated Worker result remains useful to the learner even when the optional
    // pending-draft write cannot complete. It is explicitly unreviewed and carries
    // the persistence error only for telemetry/admin diagnostics.
    return {
      ...buildVocabularyAnswer(aiResult.data, {
        source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
        candidate: lookupQuery,
        confidence: 'medium',
      }),
      ...externalAiMeta,
      status: PANDA_STATUSES.SUCCESS,
      confidence: 'medium',
      aiDraft: true,
      draftId: null,
      validation: aiResult.validation,
      draftPersistenceError: safeErrorCode(error, 'pending_draft_persistence_failed'),
    }
  }
}

export const __test__ = {
  getVocabularyFallbackStatus,
  getVocabularyFallbackPresentation,
  safeErrorCode,
  findPendingDraftCached,
  writePendingDraftCache,
}
