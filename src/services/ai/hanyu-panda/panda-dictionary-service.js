import { createPandaAnswer } from './panda-answer-normalizer.js'
import {
  TRUSTED_LOOKUP_STATUSES,
  dedupeTrustedVocabulary,
  findUnifiedVocabularyByHanzi,
  getExamplesForVocabulary,
  getHanziMetadata,
  findLoadedLessonContent,
  normalizePandaAccentedText,
  normalizePandaNoToneText,
  resolveTrustedVietnameseVocabularyMatch,
} from './knowledge/panda-knowledge-index.js'
import {
  findLearningContentInFirestore,
  findVocabularyInFirestore,
} from './knowledge/firestore-knowledge-service.js'
import { callAiVocabularyLookup } from './providers/ai-vocabulary-provider.js'
import { validateVocabularyCandidate } from './panda-vocabulary-validation.js'
import { isExternalVocabularyEligible } from './panda-external-ai-eligibility.js'
import { recordPandaAiInferenceOutcome } from './panda-health-service.js'
import {
  PANDA_DIRECTIONS,
  PANDA_INTENTS_CANONICAL,
  PANDA_QUERY_SCHEMA_VERSION,
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
  createPandaQueryHash,
} from './panda-contract.js'
import {
  findDraftByNormalizedQuery,
  createVocabularyDraft,
} from '../../firestore/ai-vocabulary-draft-service.js'

const PENDING_DRAFT_CACHE_LIMIT = 64
const PENDING_DRAFT_HIT_TTL_MS = 60 * 1000
const PENDING_DRAFT_MISS_TTL_MS = 20 * 1000
const pendingDraftCaches = new WeakMap()

const DEFAULT_REQUEST_TIMEOUT_MS = 18_000

// FIX: Chừa ngân sách riêng cho Firestore sau khi Qwen trả kết quả.
// 2 giây không ổn định khi Firestore cold start hoặc transaction phải đọc trước
// khi ghi. 4 giây giúp giảm draft_persistence_skipped/timeout nhưng vẫn giữ
// tổng request trong deadline do caller cung cấp.
const DRAFT_PERSISTENCE_RESERVE_MS = 4_000
const DRAFT_PERSISTENCE_TIMEOUT_MS = 6_000
const MIN_EXTERNAL_AI_BUDGET_MS = 1_000
const MIN_DRAFT_PERSISTENCE_BUDGET_MS = 750

function createLifecycleError({
  code = 'aborted',
  message = 'Hanyu Panda vocabulary request aborted',
} = {}) {
  const error = new Error(message)
  error.name = code === 'timeout'
    ? 'TimeoutError'
    : 'AbortError'
  error.code = code
  return error
}

function isLifecycleError(error, signal = null) {
  return Boolean(
    signal?.aborted
    || error?.name === 'AbortError'
    || error?.name === 'TimeoutError'
    || error?.code === 'aborted'
    || error?.code === 'timeout'
    || error?.code === 'superseded'
    || error?.code === 'cancelled'
    || error?.code === 'component_unmounted',
  )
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
    message: String(reason || 'Hanyu Panda vocabulary request aborted'),
  })
}

function remainingRequestMs(
  deadlineAt,
  fallbackMs = DEFAULT_REQUEST_TIMEOUT_MS,
) {
  const parsedDeadline = Number(deadlineAt)
  const hasDeadline = deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(parsedDeadline)

  if (!hasDeadline) {
    return fallbackMs
  }

  return Math.max(0, Math.floor(parsedDeadline - Date.now()))
}

function resolveOperationDeadlineAt(
  deadlineAt,
  timeoutMs,
) {
  const localDeadlineAt = Date.now() + Math.max(1, Number(timeoutMs) || 1)
  const parsedDeadline = Number(deadlineAt)
  const hasRequestDeadline = deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(parsedDeadline)

  return hasRequestDeadline
    ? Math.min(parsedDeadline, localDeadlineAt)
    : localDeadlineAt
}

function throwIfLifecycleEnded(signal, deadlineAt = null) {
  if (signal?.aborted) {
    throw normalizeLifecycleReason(
      signal.reason,
      signal.reason?.name === 'TimeoutError'
        ? 'timeout'
        : 'aborted',
    )
  }

  if (
    deadlineAt !== null
    && deadlineAt !== undefined
    && deadlineAt !== ''
    && Number.isFinite(Number(deadlineAt))
    && Number(deadlineAt) <= Date.now()
  ) {
    throw createLifecycleError({
      code: 'timeout',
      message: 'Hanyu Panda vocabulary request deadline exceeded',
    })
  }
}

function awaitWithLifecycle(
  promise,
  {
    signal = null,
    deadlineAt = null,
  } = {},
) {
  throwIfLifecycleEnded(signal, deadlineAt)

  return new Promise((resolve, reject) => {
    let settled = false
    let timeoutId = null

    const cleanup = () => {
      if (timeoutId) clearTimeout(timeoutId)
      signal?.removeEventListener?.('abort', onAbort)
    }

    const finishResolve = (value) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value)
    }

    const finishReject = (error) => {
      if (settled) return
      settled = true
      cleanup()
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

    const hasDeadline = deadlineAt !== null
      && deadlineAt !== undefined
      && deadlineAt !== ''
      && Number.isFinite(Number(deadlineAt))

    if (hasDeadline) {
      const remaining = remainingRequestMs(deadlineAt, 0)

      if (remaining <= 0) {
        finishReject(
          createLifecycleError({
            code: 'timeout',
            message: 'Hanyu Panda vocabulary request deadline exceeded',
          }),
        )
        return
      }

      timeoutId = setTimeout(() => {
        finishReject(
          createLifecycleError({
            code: 'timeout',
            message: 'Hanyu Panda vocabulary operation timed out',
          }),
        )
      }, remaining)
    }

    Promise.resolve(promise)
      .then(finishResolve, finishReject)
  })
}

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

async function findPendingDraftCached(finder, cacheKey, lookupValue, now = Date.now()) {
  if (typeof finder !== 'function') return null
  const cache = pendingDraftCacheFor(finder)
  const cached = cache.entries.get(cacheKey)
  if (cached && cached.expiresAt > now) return cached.value
  if (cached) cache.entries.delete(cacheKey)
  if (cache.inFlight.has(cacheKey)) return cache.inFlight.get(cacheKey)

  const request = Promise.resolve()
    .then(() => finder(lookupValue))
    .then((value) => {
      writePendingDraftCache(finder, cacheKey, value, now)
      return value
    })
    .finally(() => cache.inFlight.delete(cacheKey))

  cache.inFlight.set(cacheKey, request)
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

function buildFallbackCanonicalQuery({ message = '', entities = {} } = {}) {
  const phraseCandidate = String(
    entities.primaryChineseTerm
    || entities.quotedText
    || entities.vietnameseText
    || message
    || '',
  ).trim()

  const containsChinese = /[\u4e00-\u9fff]/u.test(phraseCandidate)
  const normalizedAccented = normalizePandaAccentedText(phraseCandidate)
  const normalizedNoTone = normalizePandaNoToneText(phraseCandidate)
  const direction = containsChinese ? PANDA_DIRECTIONS.ZH_TO_VI : PANDA_DIRECTIONS.VI_TO_ZH
  const isNoToneInput = !containsChinese && Boolean(normalizedAccented) && normalizedAccented === normalizedNoTone

  return {
    schemaVersion: PANDA_QUERY_SCHEMA_VERSION,
    rawQuery: String(message || ''),
    displayQuery: String(message || '').trim(),
    normalizedAccented,
    normalizedNoTone,
    phraseCandidate,
    phraseCandidateNoTone: normalizedNoTone,
    direction,
    isNoToneInput,
    queryHash: createPandaQueryHash([
      PANDA_QUERY_SCHEMA_VERSION,
      direction,
      normalizedAccented,
      normalizedNoTone,
    ].join('|')),
  }
}

function getCanonicalQuery({ message = '', entities = {}, canonicalQuery = null } = {}) {
  return canonicalQuery || entities.canonicalQuery || buildFallbackCanonicalQuery({ message, entities })
}

export function extractViLookupCandidate(entities = {}, canonicalQuery = null) {
  const query = canonicalQuery || entities.canonicalQuery
  if (query?.direction === PANDA_DIRECTIONS.VI_TO_ZH && query.phraseCandidate) {
    return normalizePandaAccentedText(query.phraseCandidate)
  }

  return normalizePandaAccentedText(
    entities.quotedText
    || entities.vietnameseText
    || '',
  )
}

function getLookupContext({ message, entities, canonicalQuery }) {
  const query = getCanonicalQuery({ message, entities, canonicalQuery })
  const lookupQuery = query.direction === PANDA_DIRECTIONS.ZH_TO_VI
    ? (entities.primaryChineseTerm || query.phraseCandidate || '')
    : (query.phraseCandidate || extractViLookupCandidate(entities, query))

  const normalizedAccented = normalizePandaAccentedText(
    query.phraseCandidate || lookupQuery,
  )
  const normalizedNoTone = normalizePandaNoToneText(
    query.phraseCandidateNoTone || query.normalizedNoTone || normalizedAccented,
  )

  const cacheKey = query.queryHash || createPandaQueryHash([
    query.schemaVersion || PANDA_QUERY_SCHEMA_VERSION,
    query.direction || PANDA_DIRECTIONS.UNKNOWN,
    normalizedAccented,
    normalizedNoTone,
  ].join('|'))

  return {
    canonicalQuery: {
      ...query,
      normalizedAccented,
      normalizedNoTone,
      phraseCandidate: lookupQuery,
      phraseCandidateNoTone: normalizedNoTone,
    },
    lookupQuery,
    normalizedAccented,
    normalizedNoTone,
    cacheKey,
  }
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
      answer: 'Panda có dữ liệu chữ Hán hoặc pinyin cho từ này, nhưng chưa có nghĩa tiếng Việt đã duyệt.',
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
      matchedKey: options.match.matchedKey,
    } : undefined,
  })
}

function clarificationOption(entry, source = PANDA_SOURCES.BUNDLED_KNOWLEDGE) {
  return {
    id: entry.id || `${entry.hanzi}|${entry.meaningVi}`,
    label: entry.meaningVi || entry.hanzi || 'Lựa chọn',
    query: entry.meaningVi || entry.hanzi || '',
    hanzi: entry.hanzi || '',
    traditional: entry.traditional || '',
    pinyin: entry.pinyin || '',
    meaningVi: entry.meaningVi || '',
    source,
  }
}

export function buildVocabularyClarification({
  lookupQuery,
  candidates = [],
  reason = 'no_tone_collision',
} = {}) {
  const options = candidates
    .map((candidate) => clarificationOption(
      candidate.entry || candidate,
      candidate.source || candidate.entry?.source || PANDA_SOURCES.BUNDLED_KNOWLEDGE,
    ))
    .filter((option) => option.query)
    .sort((left, right) => left.label.localeCompare(right.label, 'vi'))

  return createPandaAnswer({
    ok: false,
    type: 'vocabulary_clarification',
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    source: PANDA_SOURCES.NONE,
    status: PANDA_STATUSES.CLARIFY,
    confidence: 'high',
    title: 'Panda cần bạn chọn đúng nghĩa',
    intro: `Cụm “${lookupQuery}” không dấu có thể tương ứng với nhiều từ khác nhau.`,
    answer: 'Hãy chọn một phương án có dấu bên dưới. Panda sẽ tra lại bằng dữ liệu đã duyệt và không gọi AI cho bước làm rõ này.',
    tips: ['Nhập có dấu giúp Panda xác định nghĩa chính xác hơn.'],
    fallbackUsed: false,
    shouldLogGap: false,
    candidate: lookupQuery,
    clarificationRequired: true,
    clarification: {
      reason,
      prompt: 'Bạn muốn tra từ nào?',
      options,
    },
    data: {
      clarification: {
        reason,
        prompt: 'Bạn muốn tra từ nào?',
        options,
      },
    },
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

function localResolutionCandidates(resolution) {
  if (resolution?.status === TRUSTED_LOOKUP_STATUSES.MATCHED && resolution.match?.entry) {
    return [{
      entry: resolution.match.entry,
      source: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
      match: resolution.match,
    }]
  }

  if (resolution?.status === TRUSTED_LOOKUP_STATUSES.CLARIFY) {
    return (resolution.candidates || [])
      .map((candidate) => ({
        entry: candidate.entry,
        source: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
        match: candidate,
      }))
      .filter((candidate) => candidate.entry)
  }

  return []
}

function officialCandidates(entries = []) {
  return entries.map((entry) => ({
    entry,
    source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
    match: {
      ...(entry.matchMeta || {}),
      matchType: entry.matchMeta?.matchType || 'official_exact',
      matchedField: entry.matchMeta?.matchedKey || null,
    },
  }))
}

function dedupeCandidateRecords(records = []) {
  const entries = dedupeTrustedVocabulary(records.map((record) => record.entry))

  return entries.map((entry) => {
    const candidatesForEntry = records.filter((record) => (
      record.entry === entry
      || (
        record.entry?.hanzi === entry.hanzi
        && normalizePandaAccentedText(record.entry?.meaningVi) === normalizePandaAccentedText(entry.meaningVi)
      )
    ))

    return candidatesForEntry.find((record) => record.source === PANDA_SOURCES.OFFICIAL_FIRESTORE)
      || candidatesForEntry[0]
      || { entry, source: entry.source }
  })
}

function resolveTrustedRecords({ official = [], localResolution, canonicalQuery }) {
  const officialRecords = officialCandidates(official)
  const localRecords = localResolutionCandidates(localResolution)

  if (canonicalQuery.direction === PANDA_DIRECTIONS.ZH_TO_VI) {
    const records = dedupeCandidateRecords([...officialRecords, ...localRecords])
    if (records.length === 1) return { status: 'matched', record: records[0] }
    if (records.length > 1) return { status: 'clarify', records, reason: 'trusted_hanzi_collision' }
    return { status: 'not_found', records: [] }
  }

  if (canonicalQuery.isNoToneInput) {
    const records = dedupeCandidateRecords([...officialRecords, ...localRecords])
    if (records.length === 1) return { status: 'matched', record: records[0] }
    if (records.length > 1) return { status: 'clarify', records, reason: 'no_tone_collision' }
    return { status: 'not_found', records: [] }
  }

  const officialAccented = officialRecords.filter((record) => (
    record.match?.matchType === 'exact_accented'
    || record.match?.matchType === 'exact_hanzi'
  ))

  if (officialAccented.length === 1) return { status: 'matched', record: officialAccented[0] }
  if (officialAccented.length > 1) {
    return {
      status: 'clarify',
      records: dedupeCandidateRecords(officialAccented),
      reason: 'official_accented_collision',
    }
  }

  if (localResolution?.status === TRUSTED_LOOKUP_STATUSES.MATCHED) {
    return { status: 'matched', record: localRecords[0] }
  }

  if (localResolution?.status === TRUSTED_LOOKUP_STATUSES.CLARIFY) {
    return { status: 'clarify', records: localRecords, reason: localResolution.reason || 'accented_collision' }
  }

  const officialFallback = dedupeCandidateRecords(officialRecords)
  if (officialFallback.length === 1) return { status: 'matched', record: officialFallback[0] }
  if (officialFallback.length > 1) {
    return { status: 'clarify', records: officialFallback, reason: 'official_no_tone_collision' }
  }

  return { status: 'not_found', records: [] }
}

export function answerVocabularyLookup({ message = '', entities = {}, canonicalQuery = null } = {}) {
  const context = getLookupContext({ message, entities, canonicalQuery })

  if (context.canonicalQuery.direction === PANDA_DIRECTIONS.ZH_TO_VI) {
    const exact = findUnifiedVocabularyByHanzi(context.lookupQuery)
    if (exact) {
      return buildVocabularyAnswer(exact, {
        source: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
        candidate: context.lookupQuery,
      })
    }

    if (context.lookupQuery.length === 1) return answerHanziLookup({ entities })
    return null
  }

  const resolution = resolveTrustedVietnameseVocabularyMatch(context.canonicalQuery)

  if (resolution.status === TRUSTED_LOOKUP_STATUSES.MATCHED) {
    return buildVocabularyAnswer(resolution.match.entry, {
      source: PANDA_SOURCES.BUNDLED_KNOWLEDGE,
      candidate: context.lookupQuery,
      match: resolution.match,
    })
  }

  if (resolution.status === TRUSTED_LOOKUP_STATUSES.CLARIFY) {
    return buildVocabularyClarification({
      lookupQuery: context.lookupQuery,
      candidates: resolution.candidates,
      reason: resolution.reason,
    })
  }

  return null
}

export function findVocabularyForVietnameseObject(text) {
  const resolution = resolveTrustedVietnameseVocabularyMatch(text)
  return resolution.status === TRUSTED_LOOKUP_STATUSES.MATCHED
    ? resolution.match.entry
    : null
}

function buildVocabularyAnswerFromDraft(draft, options = {}) {
  const runtimeValidation = options.canonicalQuery
    ? validateVocabularyCandidate(draft, {
      canonicalQuery: options.canonicalQuery,
      validationMode: 'ai_runtime',
    })
    : null
  const examples = (draft.examples || []).map(normalizeExampleForUi)
  const validation = options.validation
    || runtimeValidation?.validation
    || draft.localValidation
    || draft.validation
    || {
      status: draft.validationStatus || PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW,
      errors: draft.validationErrors || [],
      warnings: draft.validationWarnings || [],
      reasonCodes: draft.validationReasonCodes || [],
      validatorVersion: draft.validatorVersion || null,
      evidence: draft.validationEvidence || null,
    }
  const learnerSafe = validation.status === PANDA_VALIDATION_STATUSES.VALID

  return createPandaAnswer({
    ok: learnerSafe,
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
    tips: learnerSafe
      ? ['AI gợi ý: kết quả đã qua kiểm tra cấu trúc và độ khớp truy vấn, nhưng chưa phải dữ liệu bài học chính thức.']
      : ['Kết quả này do AI gợi ý và đang chờ admin kiểm duyệt.'],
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
    validation,
    requestId: options.requestId || null,
    latencyMs: options.latencyMs || 0,
    meta: {
      requestId: options.requestId || null,
      latencyMs: options.latencyMs || 0,
      retryAfterSeconds: options.retryAfterSeconds || null,
      timing: options.timing || null,
      cache: options.cache || null,
      promptVersion: options.promptVersion || null,
      modelUsage: options.modelUsage || null,
      verificationLevel: validation.verificationLevel || null,
    },
    data: {
      draft,
      verificationLevel: validation.verificationLevel || null,
    },
  })
}

function buildVocabularyAnswerFromAiResult(aiResult, {
  lookupQuery,
  draftId = null,
  draftCreated = false,
  draftPersistenceAttempted = false,
  draftPersistenceFailed = false,
  draftPersistenceSkipped = false,
  draftPersistenceSkippedReason = null,
  draftPersistenceErrorCode = null,
  draftPersistenceErrorMessage = null,
  draftPersistenceOperation = null,
  draftPersistenceContext = null,
  draftPersistenceRetryable = false,
} = {}) {
  const base = buildVocabularyAnswer(aiResult.data, {
    source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
    candidate: lookupQuery,
    confidence: aiResult.data?.confidence || 'medium',
  })
  const provider = aiResult.provider || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI

  return createPandaAnswer({
    ...base,
    ok: true,
    source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
    status: PANDA_STATUSES.SUCCESS,
    confidence: aiResult.data?.confidence || 'medium',
    tips: [
      'AI gợi ý: kết quả đã qua kiểm tra cấu trúc và độ khớp truy vấn, nhưng chưa phải dữ liệu bài học chính thức.',
    ],
    aiDraft: true,
    draftId,
    externalAiUsed: Boolean(aiResult.externalAiUsed),
    aiProvider: provider,
    provider,
    model: aiResult.model || null,
    validation: aiResult.validation,
    requestId: aiResult.requestId || null,
    latencyMs: aiResult.latencyMs || 0,
    meta: {
      ...(base?.meta || {}),
      requestId: aiResult.requestId || null,
      latencyMs: aiResult.latencyMs || 0,
      candidate: lookupQuery || null,
      retryAfterSeconds: aiResult.retryAfterSeconds || null,
      timing: aiResult.timing || null,
      cache: aiResult.cache || null,
      promptVersion: aiResult.promptVersion || null,
      modelUsage: aiResult.modelUsage || null,
      externalAiUsed: Boolean(aiResult.externalAiUsed),
      verificationLevel: aiResult.verificationLevel
        || aiResult.validation?.verificationLevel
        || 'ai_generated',
      attemptCount: Math.max(1, Number(aiResult.attemptCount || 1)),
      retryUsed: Boolean(aiResult.retryUsed),
      firstAttemptError: aiResult.firstAttemptError || null,
      firstAttemptModelMs: Number(aiResult.firstAttemptModelMs || 0),
      retryAttemptModelMs: Number(aiResult.retryAttemptModelMs || 0),
      draftId,
      draftCreated: Boolean(draftCreated),
      draftPersistenceAttempted: Boolean(draftPersistenceAttempted),
      draftPersistenceFailed: Boolean(draftPersistenceFailed),
      draftPersistenceSkipped: Boolean(draftPersistenceSkipped),
      draftPersistenceSkippedReason: draftPersistenceSkippedReason || null,
      draftPersistenceErrorCode: draftPersistenceErrorCode || null,
      draftPersistenceErrorMessage: draftPersistenceErrorMessage || null,
      draftPersistenceOperation: draftPersistenceOperation || null,
      draftPersistenceContext: draftPersistenceContext || null,
      draftPersistenceRetryable: Boolean(draftPersistenceRetryable),
    },
    data: {
      vocabulary: aiResult.data,
      verificationLevel: aiResult.verificationLevel
        || aiResult.validation?.verificationLevel
        || 'ai_generated',
      draftId,
      draftCreated: Boolean(draftCreated),
      draftPersistenceAttempted: Boolean(draftPersistenceAttempted),
      draftPersistenceFailed: Boolean(draftPersistenceFailed),
      draftPersistenceSkipped: Boolean(draftPersistenceSkipped),
      draftPersistenceSkippedReason: draftPersistenceSkippedReason || null,
      draftPersistenceErrorCode: draftPersistenceErrorCode || null,
      draftPersistenceErrorMessage: draftPersistenceErrorMessage || null,
      draftPersistenceOperation: draftPersistenceOperation || null,
      draftPersistenceContext: draftPersistenceContext || null,
      draftPersistenceRetryable: Boolean(draftPersistenceRetryable),
    },
  })
}

function normalizeDraftPersistenceError(error) {
  const cause = error?.cause && typeof error.cause === 'object'
    ? error.cause
    : null
  const sourceError = error?.code ? error : (cause?.code ? cause : error)
  const code = safeErrorCode(sourceError, 'draft_persistence_failed')
  const validation = error?.validation && typeof error.validation === 'object'
    ? error.validation
    : (cause?.validation && typeof cause.validation === 'object'
      ? cause.validation
      : null)
  const validationStatus = String(validation?.status || '').trim() || null
  const validationErrors = Array.isArray(validation?.errors)
    ? validation.errors.filter(Boolean)
    : []
  const validationWarnings = Array.isArray(validation?.warnings)
    ? validation.warnings.filter(Boolean)
    : []
  const validationReasonCodes = Array.isArray(validation?.reasonCodes)
    ? validation.reasonCodes.filter(Boolean)
    : []
  const reasons = [...new Set([
    ...validationReasonCodes,
    ...validationErrors,
    ...validationWarnings,
  ])]

  const rawContext = error?.draftContext
    || cause?.draftContext
    || null
  const draftContext = rawContext && typeof rawContext === 'object'
    ? Object.freeze({
      operation: String(
        rawContext.operation
        || error?.operation
        || cause?.operation
        || '',
      ).trim().slice(0, 120) || null,
      draftId: String(rawContext.draftId || '').trim().slice(0, 180) || null,
      lessonId: String(rawContext.lessonId || '').trim().slice(0, 180) || null,
      requestId: String(rawContext.requestId || '').trim().slice(0, 180) || null,
    })
    : null
  const operation = String(
    error?.operation
    || cause?.operation
    || draftContext?.operation
    || '',
  ).trim().slice(0, 120) || null

  const baseMessage = String(
    error?.message
    || cause?.message
    || 'Không lưu được AI vocabulary draft.',
  ).trim()
  const operationSuffix = operation
    ? ` Operation: ${operation}.`
    : ''
  const reasonSuffix = reasons.length
    ? ` Reasons: ${reasons.join(', ')}.`
    : ''
  const message = `${baseMessage}${operationSuffix}${reasonSuffix}`

  const retryable = [
    'aborted',
    'cancelled',
    'deadline-exceeded',
    'network-request-failed',
    'resource-exhausted',
    'timeout',
    'unavailable',
  ].includes(code)

  return {
    code,
    message: message.slice(0, 500),
    operation,
    draftContext,
    retryable,
    validationStatus,
    validationErrors,
    validationWarnings,
    validationReasonCodes,
    validationEvidence: validation?.evidence || null,
  }
}

function schedulePendingDraftPersistence({
  services,
  findPendingDraft,
  cacheKey,
  query,
  canonicalQuery,
  normalizedQuery,
  aiResult,
  requestedBy,
}) {
  if (typeof services?.createPendingDraft !== 'function') {
    const error = new Error('createPendingDraft dependency is unavailable.')
    error.code = 'draft_persistence_dependency_missing'
    error.operation = 'create_draft_dependency_check'
    throw error
  }

  if (!canonicalQuery || typeof canonicalQuery !== 'object') {
    const error = new Error('Canonical query is required to persist an AI draft.')
    error.code = 'draft_persistence_invalid_canonical_query'
    error.operation = 'create_draft_preflight'
    throw error
  }

  if (!String(requestedBy || '').trim()) {
    const error = new Error('Authenticated requester is required to persist an AI draft.')
    error.code = 'draft_persistence_requester_missing'
    error.operation = 'create_draft_preflight'
    throw error
  }

  const provider = aiResult.aiProvider
    || aiResult.provider
    || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI
  const engine = aiResult.engine
    || aiResult.provider
    || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI

  // Không bắt lỗi tại đây. Firestore error phải đi lên
  // persistPendingDraftWithinBudget() để telemetry giữ được code, operation
  // và draftContext từ ai-vocabulary-draft-service.js.
  return Promise.resolve()
    .then(() => services.createPendingDraft({
      query,
      canonicalQuery,
      normalizedQuery,
      aiResult: aiResult.data,
      validation: aiResult.workerValidation || aiResult.validation,
      aiProvider: provider,
      aiModel: aiResult.model || null,
      engine,
      requestId: aiResult.requestId || null,
      requestedBy: String(requestedBy).trim(),
    }))
    .then((draft) => {
      if (!draft || typeof draft !== 'object') {
        const error = new Error('Draft service returned an empty result.')
        error.code = 'draft_persistence_empty_result'
        error.operation = 'create_draft_result_check'
        throw error
      }

      writePendingDraftCache(
        findPendingDraft,
        cacheKey,
        draft,
      )

      return draft
    })
}

async function persistPendingDraftWithinBudget({
  services,
  findPendingDraft,
  cacheKey,
  query,
  canonicalQuery,
  normalizedQuery,
  aiResult,
  requestedBy,
  signal = null,
  deadlineAt = null,
}) {
  const remainingMs = remainingRequestMs(deadlineAt)

  if (remainingMs < MIN_DRAFT_PERSISTENCE_BUDGET_MS) {
    return {
      attempted: false,
      draft: null,
      failed: false,
      skipped: true,
      skippedReason: 'insufficient_request_budget',
      errorCode: null,
      errorMessage: null,
      operation: null,
      draftContext: null,
      retryable: false,
    }
  }

  const persistenceDeadlineAt = resolveOperationDeadlineAt(
    deadlineAt,
    Math.min(DRAFT_PERSISTENCE_TIMEOUT_MS, remainingMs),
  )

  try {
    const draft = await awaitWithLifecycle(
      schedulePendingDraftPersistence({
        services,
        findPendingDraft,
        cacheKey,
        query,
        canonicalQuery,
        normalizedQuery,
        aiResult,
        requestedBy,
      }),
      {
        signal,
        deadlineAt: persistenceDeadlineAt,
      },
    )

    return {
      attempted: true,
      draft,
      failed: false,
      skipped: false,
      skippedReason: null,
      errorCode: null,
      errorMessage: null,
      operation: null,
      draftContext: null,
      retryable: false,
    }
  } catch (error) {
    // Draft persistence là tác vụ nền: lỗi lưu không được hạ kết quả Qwen hợp lệ
    // xuống safe_fallback, nhưng phải giữ nguyên nguyên nhân để Admin chẩn đoán.
    const normalizedError = normalizeDraftPersistenceError(error)

    if (import.meta.env?.DEV) {
      console.warn('[Hanyu Panda] AI draft persistence did not complete', {
        code: normalizedError.code,
        message: normalizedError.message,
        operation: normalizedError.operation,
        draftContext: normalizedError.draftContext,
        retryable: normalizedError.retryable,
        validationStatus: normalizedError.validationStatus,
        validationErrors: normalizedError.validationErrors,
        validationWarnings: normalizedError.validationWarnings,
        validationReasonCodes: normalizedError.validationReasonCodes,
        validationEvidence: normalizedError.validationEvidence,
      })
    }

    return {
      attempted: true,
      draft: null,
      failed: true,
      skipped: false,
      skippedReason: isLifecycleError(error, signal)
        ? (error?.code || 'request_lifecycle_ended')
        : null,
      errorCode: normalizedError.code,
      errorMessage: normalizedError.message,
      operation: normalizedError.operation,
      draftContext: normalizedError.draftContext,
      retryable: normalizedError.retryable,
    }
  }
}

function notifyProgress(
  onProgress,
  state,
  detail = {},
  signal = null,
) {
  if (signal?.aborted || typeof onProgress !== 'function') return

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

function isAuthenticationErrorCode(errorCode = '') {
  return [
    'authentication_required',
    'firebase_token_unavailable',
    'email_not_verified',
    'request_forbidden',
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

  if (reason === 'ai_requires_review') {
    return {
      title: 'Kết quả đang chờ kiểm duyệt',
      intro: 'AI đã tạo gợi ý nhưng chưa có đủ bằng chứng semantic để hiển thị như đáp án đúng.',
      answer: 'Panda đã chuyển gợi ý sang hàng chờ admin kiểm duyệt và không hiển thị dữ liệu thô cho người học.',
    }
  }

  if (errorCode === 'rate_limited') {
    return {
      title: 'AI bổ sung đang bận',
      intro: 'Panda chưa tìm được dữ liệu đã duyệt cho từ này.',
      answer: 'AI bổ sung đang bận. Vui lòng thử lại sau; Panda sẽ không hiển thị kết quả chưa được kiểm tra.',
    }
  }

  if (isAuthenticationErrorCode(errorCode)) {
    return {
      title: 'Phiên đăng nhập cần được xác minh lại',
      intro: errorCode === 'email_not_verified'
        ? 'Tài khoản cần xác minh email trước khi dùng AI bổ sung.'
        : 'Panda chưa thể xác minh phiên đăng nhập hiện tại.',
      answer: 'Vui lòng đăng nhập lại hoặc xác minh tài khoản rồi thử lại.',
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
  if (isAuthenticationErrorCode(errorCode)) return PANDA_STATUSES.ERROR
  if (validation?.status === PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW) {
    return PANDA_STATUSES.PENDING_REVIEW
  }
  if (validation && validation.status !== PANDA_VALIDATION_STATUSES.VALID) {
    return PANDA_STATUSES.REJECTED
  }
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
    retryAfterSeconds: aiResult.retryAfterSeconds || null,
    timing: aiResult.timing || null,
    cache: aiResult.cache || null,
    promptVersion: aiResult.promptVersion || null,
    modelUsage: aiResult.modelUsage || null,
    attemptCount: Math.max(1, Number(aiResult.attemptCount || 1)),
    retryUsed: Boolean(aiResult.retryUsed),
    firstAttemptError: aiResult.firstAttemptError || null,
    firstAttemptModelMs: Number(aiResult.firstAttemptModelMs || 0),
    retryAttemptModelMs: Number(aiResult.retryAttemptModelMs || 0),
    meta: {
      requestId: aiResult.requestId || null,
      latencyMs: aiResult.latencyMs || 0,
      candidate,
      retryAfterSeconds: aiResult.retryAfterSeconds || null,
      timing: aiResult.timing || null,
      cache: aiResult.cache || null,
      promptVersion: aiResult.promptVersion || null,
      modelUsage: aiResult.modelUsage || null,
      attemptCount: Math.max(1, Number(aiResult.attemptCount || 1)),
      retryUsed: Boolean(aiResult.retryUsed),
      firstAttemptError: aiResult.firstAttemptError || null,
      firstAttemptModelMs: Number(aiResult.firstAttemptModelMs || 0),
      retryAttemptModelMs: Number(aiResult.retryAttemptModelMs || 0),
    },
  }
}

const DEFAULT_VOCABULARY_LOOKUP_DEPENDENCIES = Object.freeze({
  findOfficialVocabulary: findVocabularyInFirestore,
  findOfficialLearningContent: findLearningContentInFirestore,
  findPendingDraft: findDraftByNormalizedQuery,
  callExternalVocabularyAi: callAiVocabularyLookup,
  createPendingDraft: createVocabularyDraft,
})

function lessonContentClarificationCandidates(matches = []) {
  return matches.map((match) => ({
    ...match.entry,
    source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
  }))
}

/**
 * Exact-only lookup across already-loaded and published lesson content.
 * It never calls the model and therefore can safely run before translation,
 * grammar and vocabulary fallbacks.
 */
export async function answerPublishedLessonContentLookup({
  message,
  canonicalQuery = null,
  context = {},
  adapter = null,
  onProgress = null,
  signal = null,
  deadlineAt = null,
  dependencies = null,
  requestId = null,
} = {}) {
  const lookupQuery = String(
    canonicalQuery?.phraseCandidate
    || canonicalQuery?.displayQuery
    || message
    || '',
  ).trim()
  if (!lookupQuery) return null

  notifyProgress(onProgress, 'searching_official', { requestId }, signal)
  throwIfLifecycleEnded(signal, deadlineAt)

  let matches = findLoadedLessonContent(
    lookupQuery,
    context?.lessons || [],
    { limit: 10 },
  )

  if (!matches.length) {
    const finder = dependencies?.findOfficialLearningContent
      || findLearningContentInFirestore
    try {
      matches = await awaitWithLifecycle(
        finder({
          adapter,
          keyword: lookupQuery,
          canonicalQuery,
          limit: 10,
        }),
        { signal, deadlineAt },
      )
    } catch (error) {
      if (isLifecycleError(error, signal)) throw error
      matches = []
    }
  }

  throwIfLifecycleEnded(signal, deadlineAt)
  if (!matches.length) return null

  if (matches.length > 1) {
    return buildVocabularyClarification({
      lookupQuery,
      candidates: lessonContentClarificationCandidates(matches),
      reason: 'published_lesson_collision',
    })
  }

  const match = matches[0]
  return buildVocabularyAnswer(match.entry, {
    source: PANDA_SOURCES.OFFICIAL_FIRESTORE,
    candidate: lookupQuery,
    match,
  })
}

export async function answerVocabularyLookupWithAiFallback({
  message,
  entities = {},
  canonicalQuery = null,
  userId,
  adapter = null,
  learningContext = {},
  onProgress = null,
  dependencies = null,
  signal = null,
  requestId = null,
  deadlineAt = null,
}) {
  const services = {
    ...DEFAULT_VOCABULARY_LOOKUP_DEPENDENCIES,
    ...(dependencies || {}),
  }

  throwIfLifecycleEnded(signal, deadlineAt)

  const context = getLookupContext({
    message,
    entities,
    canonicalQuery,
  })

  const {
    lookupQuery,
    normalizedAccented,
    normalizedNoTone,
  } = context

  const progressMeta = {
    requestId,
  }

  if (!lookupQuery) {
    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery: normalizedAccented,
      reason: 'empty_lookup_query',
    })
  }

  notifyProgress(
    onProgress,
    'searching_official',
    progressMeta,
    signal,
  )

  let officialMatches = []
  let officialLookupError = null

  try {
    officialMatches = await awaitWithLifecycle(
      services.findOfficialVocabulary({
        adapter,
        keyword: lookupQuery,
        canonicalQuery: context.canonicalQuery,
        limit: 10,
      }),
      {
        signal,
        deadlineAt,
      },
    )
  } catch (error) {
    if (isLifecycleError(error, signal)) throw error
    officialLookupError = safeErrorCode(
      error,
      'official_lookup_unavailable',
    )
  }

  throwIfLifecycleEnded(signal, deadlineAt)

  notifyProgress(
    onProgress,
    'searching_local',
    progressMeta,
    signal,
  )

  let localResolution = null

  if (
    context.canonicalQuery.direction
    === PANDA_DIRECTIONS.ZH_TO_VI
  ) {
    const localEntry = findUnifiedVocabularyByHanzi(lookupQuery)

    localResolution = localEntry
      ? {
        status: TRUSTED_LOOKUP_STATUSES.MATCHED,
        match: {
          entry: localEntry,
          matchType: 'exact_hanzi',
          matchedField: 'hanzi',
        },
        candidates: [],
      }
      : {
        status: TRUSTED_LOOKUP_STATUSES.NOT_FOUND,
        match: null,
        candidates: [],
      }
  } else {
    localResolution = resolveTrustedVietnameseVocabularyMatch(
      context.canonicalQuery,
    )
  }

  throwIfLifecycleEnded(signal, deadlineAt)

  const trusted = resolveTrustedRecords({
    official: officialMatches,
    localResolution,
    canonicalQuery: context.canonicalQuery,
  })

  if (trusted.status === 'matched') {
    return buildVocabularyAnswer(
      trusted.record.entry,
      {
        source: trusted.record.source,
        candidate: lookupQuery,
        match: trusted.record.match,
      },
    )
  }

  if (trusted.status === 'clarify') {
    return buildVocabularyClarification({
      lookupQuery,
      candidates: trusted.records,
      reason: trusted.reason,
    })
  }

  const lessonContentAnswer = await answerPublishedLessonContentLookup({
    message,
    canonicalQuery: context.canonicalQuery,
    context: learningContext,
    adapter,
    onProgress,
    signal,
    requestId,
    deadlineAt,
    dependencies: services,
  })

  if (lessonContentAnswer) return lessonContentAnswer

  if (!userId) {
    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery: normalizedAccented,
      reason: 'vocabulary_missing_guest',
      errorCode: officialLookupError,
    })
  }

  notifyProgress(
    onProgress,
    'checking_pending_draft',
    progressMeta,
    signal,
  )

  let cached = null
  let pendingDraftLookupError = null

  try {
    cached = await awaitWithLifecycle(
      findPendingDraftCached(
        services.findPendingDraft,
        context.cacheKey,
        context.canonicalQuery,
      ),
      {
        signal,
        deadlineAt,
      },
    )
  } catch (error) {
    if (isLifecycleError(error, signal)) throw error
    pendingDraftLookupError = safeErrorCode(
      error,
      'pending_draft_lookup_unavailable',
    )
  }

  throwIfLifecycleEnded(signal, deadlineAt)

  if (cached) {
    return buildVocabularyAnswerFromDraft(cached, {
      canonicalQuery: context.canonicalQuery,
      externalAiUsed: false,
      aiProvider: null,
    })
  }

  const eligibility = isExternalVocabularyEligible({
    intent: PANDA_INTENTS_CANONICAL.VOCABULARY,
    candidate: lookupQuery,
    officialHit: false,
    bundledHit: false,
    pendingDraftHit: false,
    scope: 'beginner_chinese',
  })

  if (!eligibility.eligible) {
    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery: normalizedAccented,
      reason: `external_ai_ineligible:${eligibility.reason}`,
      errorCode: pendingDraftLookupError || officialLookupError,
    })
  }

  throwIfLifecycleEnded(signal, deadlineAt)

  const remainingBeforeAi = remainingRequestMs(deadlineAt)
  const aiTimeoutMs = remainingBeforeAi - DRAFT_PERSISTENCE_RESERVE_MS

  // FIX: Qwen không được chiếm hết deadline của learner request.
  // 2 giây cuối được dành cho create/reuse draft và ghi telemetry.
  if (aiTimeoutMs < MIN_EXTERNAL_AI_BUDGET_MS) {
    throw createLifecycleError({
      code: 'timeout',
      message: 'No request budget remains for external AI and draft persistence',
    })
  }

  notifyProgress(
    onProgress,
    'calling_external_ai',
    progressMeta,
    signal,
  )

  let aiResult

  try {
    aiResult = await awaitWithLifecycle(
      services.callExternalVocabularyAi(
        context.canonicalQuery,
        {
          signal,
          deadlineAt,
          timeoutMs: aiTimeoutMs,
          requestId,
        },
      ),
      {
        signal,
        deadlineAt,
      },
    )
  } catch (error) {
    if (isLifecycleError(error, signal)) throw error

    aiResult = {
      ok: false,
      error: 'network_error',
      externalAiUsed: false,
      requestAttempted: true,
      latencyMs: 0,
    }
  }

  if (aiResult?.error === 'aborted') {
    throw normalizeLifecycleReason(
      signal?.reason,
      'aborted',
    )
  }

  throwIfLifecycleEnded(signal, deadlineAt)

  notifyProgress(
    onProgress,
    'validating_ai_result',
    progressMeta,
    signal,
  )

  const externalAiMeta = getExternalAiMeta(
    aiResult,
    normalizedAccented,
  )

  if (!aiResult.ok) {
    recordPandaAiInferenceOutcome({
      requestAttempted: Boolean(aiResult.requestAttempted),
      ok: false,
      errorCode: aiResult.error || null,
      validation: aiResult.validation || null,
    })

    if (aiResult.eligibleForDraft && aiResult.data) {
      const persistence = await persistPendingDraftWithinBudget({
        services,
        findPendingDraft: services.findPendingDraft,
        cacheKey: context.cacheKey,
        query: lookupQuery,
        canonicalQuery: context.canonicalQuery,
        normalizedQuery: normalizedAccented || normalizedNoTone,
        aiResult,
        requestedBy: userId,
        signal,
        deadlineAt,
      })
      const draftId = persistence.draft?.id || null

      return createPandaAnswer({
        ...buildVocabularyAnswer(aiResult.data, {
          source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
          candidate: lookupQuery,
          confidence: aiResult.data.confidence || 'low',
        }),
        ok: false,
        source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
        status: PANDA_STATUSES.PENDING_REVIEW,
        fallbackUsed: false,
        shouldLogGap: false,
        aiDraft: true,
        draftId,
        validation: aiResult.validation,
        ...externalAiMeta,
        meta: {
          ...(externalAiMeta.meta || {}),
          draftId,
          draftCreated: Boolean(persistence.draft?.created),
          draftPersistenceAttempted: Boolean(persistence.attempted),
          draftPersistenceFailed: Boolean(persistence.failed),
          draftPersistenceSkipped: Boolean(persistence.skipped),
          draftPersistenceSkippedReason: persistence.skippedReason || null,
          draftPersistenceErrorCode: persistence.errorCode || null,
          draftPersistenceErrorMessage: persistence.errorMessage || null,
          draftPersistenceOperation: persistence.operation || null,
          draftPersistenceContext: persistence.draftContext || null,
          draftPersistenceRetryable: Boolean(persistence.retryable),
        },
        data: {
          vocabulary: aiResult.data,
          verificationLevel: aiResult.verificationLevel
            || aiResult.validation?.verificationLevel
            || 'ai_generated',
          draftId,
          draftCreated: Boolean(persistence.draft?.created),
          draftPersistenceAttempted: Boolean(persistence.attempted),
          draftPersistenceFailed: Boolean(persistence.failed),
          draftPersistenceSkipped: Boolean(persistence.skipped),
          draftPersistenceSkippedReason: persistence.skippedReason || null,
          draftPersistenceErrorCode: persistence.errorCode || null,
          draftPersistenceErrorMessage: persistence.errorMessage || null,
          draftPersistenceOperation: persistence.operation || null,
          draftPersistenceContext: persistence.draftContext || null,
          draftPersistenceRetryable: Boolean(persistence.retryable),
        },
      })
    }

    return buildVocabularyFallback({
      lookupQuery,
      normalizedQuery: normalizedAccented,
      reason: `ai_proxy_failed:${aiResult.error || 'unknown'}`,
      validation: aiResult.validation,
      externalAiMeta,
      errorCode: aiResult.error
        || pendingDraftLookupError
        || officialLookupError,
    })
  }

  recordPandaAiInferenceOutcome({
    requestAttempted: Boolean(aiResult.requestAttempted),
    ok: true,
    validation: aiResult.validation,
  })

  throwIfLifecycleEnded(signal, deadlineAt)

  const persistence = await persistPendingDraftWithinBudget({
    services,
    findPendingDraft: services.findPendingDraft,
    cacheKey: context.cacheKey,
    query: lookupQuery,
    canonicalQuery: context.canonicalQuery,
    normalizedQuery: normalizedAccented || normalizedNoTone,
    aiResult,
    requestedBy: userId,
    signal,
    deadlineAt,
  })

  return buildVocabularyAnswerFromAiResult(aiResult, {
    lookupQuery,
    draftId: persistence.draft?.id || null,
    draftCreated: Boolean(persistence.draft?.created),
    draftPersistenceAttempted: Boolean(persistence.attempted),
    draftPersistenceFailed: Boolean(persistence.failed),
    draftPersistenceSkipped: Boolean(persistence.skipped),
    draftPersistenceSkippedReason: persistence.skippedReason || null,
    draftPersistenceErrorCode: persistence.errorCode || null,
    draftPersistenceErrorMessage: persistence.errorMessage || null,
    draftPersistenceOperation: persistence.operation || null,
    draftPersistenceContext: persistence.draftContext || null,
    draftPersistenceRetryable: Boolean(persistence.retryable),
  })

}

export const __test__ = {
  getLookupContext,
  getVocabularyFallbackStatus,
  getVocabularyFallbackPresentation,
  resolveTrustedRecords,
  safeErrorCode,
  findPendingDraftCached,
  writePendingDraftCache,
  awaitWithLifecycle,
  remainingRequestMs,
  resolveOperationDeadlineAt,
  throwIfLifecycleEnded,
  isLifecycleError,
  buildVocabularyAnswerFromAiResult,
  normalizeDraftPersistenceError,
  schedulePendingDraftPersistence,
  persistPendingDraftWithinBudget,
}
