import {
  PANDA_SOURCES,
  PANDA_STATUSES,
  PANDA_VALIDATION_STATUSES,
  PANDA_VALIDATOR_VERSION,
  createRequestId,
  createValidationResult,
  derivePandaStatus,
  getPandaModeForIntent,
  getPandaRuntimeEnvironment,
  isAcceptedValidationStatus,
  normalizePandaConfidence,
  normalizePandaConfidenceBand,
  normalizePandaIntent,
  normalizePandaSource,
} from './panda-contract.js'

const SOURCE_LABELS = Object.freeze({
  internal: 'Từ hệ thống trợ giảng',
  dataset: 'Từ hệ thống trợ giảng',
  firestore: 'Từ dữ liệu bài học đã xuất bản',
  template: 'Câu trả lời mẫu',
  review: 'Gợi ý ôn tập cá nhân',
  fallback: 'Câu trả lời giới hạn',
  ai_draft: 'AI gợi ý · Chờ duyệt',
  system: 'Từ hệ thống trợ giảng',
  official_firestore: 'Từ dữ liệu bài học đã xuất bản',
  bundled_knowledge: 'Từ hệ thống trợ giảng',
  pending_draft: 'AI gợi ý · Chờ duyệt',
  cloudflare_workers_ai: 'AI gợi ý · Đã kiểm tra',
  safe_fallback: 'Câu trả lời giới hạn',
  none: 'Cần người học làm rõ',
})

const TYPE_LABELS = Object.freeze({
  vocabulary: 'Từ vựng',
  vocabulary_clarification: 'Làm rõ từ cần tra',
  hanzi: 'Chữ Hán',
  grammar: 'Ngữ pháp',
  translation: 'Dịch câu cơ bản',
  tutor_explanation: 'Giải thích chi tiết',
  dialogue: 'Hội thoại',
  review: 'Ôn tập',
  conversation: 'Trò chuyện',
  fallback: 'Hỗ trợ học tập',
  out_of_scope: 'Hỗ trợ học tập',
})

const VALID_AI_PROVIDERS = new Set(['cloudflare_workers_ai', 'proxy'])
const UNTRUSTED_RESULT_SOURCES = new Set([
  PANDA_SOURCES.CLOUDFLARE_WORKERS_AI,
  PANDA_SOURCES.PENDING_DRAFT,
])

function asArray(value) {
  if (!value) return []
  return Array.isArray(value) ? value.filter(Boolean) : [value]
}

function normalizeSource(source) {
  return normalizePandaSource(source || 'internal')
}

function normalizeAiProvider(provider) {
  return VALID_AI_PROVIDERS.has(provider) ? provider : null
}

function normalizeClarificationOption(option = {}) {
  return {
    id: String(option.id || `${option.hanzi || ''}|${option.meaningVi || option.label || ''}`),
    label: String(option.label || option.meaningVi || option.hanzi || 'Lựa chọn').trim(),
    query: String(option.query || option.meaningVi || option.hanzi || '').trim(),
    hanzi: String(option.hanzi || '').trim(),
    traditional: String(option.traditional || '').trim(),
    pinyin: String(option.pinyin || '').trim(),
    meaningVi: String(option.meaningVi || option.label || '').trim(),
    source: option.source || null,
  }
}

function normalizeClarification(value = null) {
  if (!value || typeof value !== 'object') return null

  const options = asArray(value.options)
    .map(normalizeClarificationOption)
    .filter((option) => option.query)

  return {
    reason: String(value.reason || 'clarification_required'),
    prompt: String(value.prompt || 'Bạn muốn tra từ nào?'),
    options,
  }
}

function normalizeValidation(partial = {}) {
  const input = partial.validation && typeof partial.validation === 'object'
    ? partial.validation
    : {}

  const explicitStatus = input.status || partial.validationStatus
  const errors = asArray(input.errors || partial.validationErrors)
  const warnings = asArray(input.warnings || partial.validationWarnings)
  const reasonCodes = asArray(input.reasonCodes || [...errors, ...warnings])

  let status = explicitStatus || PANDA_VALIDATION_STATUSES.NOT_APPLICABLE

  if (![PANDA_VALIDATION_STATUSES.VALID,
    PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW,
    PANDA_VALIDATION_STATUSES.REJECTED,
    PANDA_VALIDATION_STATUSES.NOT_APPLICABLE].includes(status)) {
    status = PANDA_VALIDATION_STATUSES.REJECTED
  }

  return createValidationResult({
    ...input,
    status,
    errors,
    warnings,
    reasonCodes,
    validatorVersion: Number(input.validatorVersion || PANDA_VALIDATOR_VERSION),
    evidence: input.evidence || null,
  })
}

function blockedPresentation(validationStatus) {
  if (validationStatus === PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW) {
    return {
      title: 'Kết quả đang chờ kiểm duyệt',
      intro: 'AI đã tạo một gợi ý nhưng chưa có đủ bằng chứng để hiển thị như đáp án đúng.',
      answer: 'Panda đã chuyển gợi ý này sang hàng chờ kiểm duyệt. Bạn có thể thử lại sau hoặc tra một từ khác.',
    }
  }

  return {
    title: 'Kết quả AI đã bị từ chối',
    intro: 'Kết quả không vượt qua kiểm tra độ khớp nghĩa.',
    answer: 'Panda không hiển thị nội dung AI chưa đủ tin cậy.',
  }
}

export function getPandaSourceLabel(source) {
  return SOURCE_LABELS[normalizeSource(source)] || SOURCE_LABELS.internal
}

export function getPandaTypeLabel(type) {
  return TYPE_LABELS[type] || TYPE_LABELS.fallback
}

export function createPandaAnswer(partial = {}) {
  const source = normalizeSource(partial.source)
  const legacySource = partial.legacySource || partial.source || source
  const type = partial.type === 'out_of_scope' ? 'fallback' : partial.type || 'fallback'
  const intent = normalizePandaIntent(partial.intent)
  const mode = partial.mode || getPandaModeForIntent(intent)
  const clarification = normalizeClarification(
    partial.clarification || partial.data?.clarification || null,
  )
  const validation = normalizeValidation(partial)
  const validationAccepted = isAcceptedValidationStatus(validation.status)
  const clarificationRequired = Boolean(partial.clarificationRequired || clarification)
  const effectiveOk = Boolean(partial.ok) && validationAccepted && !clarificationRequired

  let status = derivePandaStatus({
    ok: effectiveOk,
    source,
    fallbackUsed: Boolean(partial.fallbackUsed),
    validationStatus: validation.status,
    clarificationRequired,
  })

  // Caller-provided status is accepted only when it cannot weaken validation.
  if (validationAccepted && !clarificationRequired && partial.status) {
    status = partial.status
  }
  if (clarificationRequired) status = PANDA_STATUSES.CLARIFY
  if (validation.status === PANDA_VALIDATION_STATUSES.REQUIRES_REVIEW) {
    status = PANDA_STATUSES.PENDING_REVIEW
  }
  if (validation.status === PANDA_VALIDATION_STATUSES.REJECTED) {
    status = PANDA_STATUSES.REJECTED
  }

  const confidence = normalizePandaConfidence(partial.confidence)
  const confidenceBand = normalizePandaConfidenceBand(partial.confidence)
  const externalAiUsed = Boolean(partial.externalAiUsed)
  const aiProvider = normalizeAiProvider(partial.aiProvider || partial.provider)
  const provider = externalAiUsed
    ? (partial.provider || aiProvider || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI)
    : null
  const model = externalAiUsed ? (partial.model || partial.aiModel || null) : null

  const mustSuppressUntrustedPayload = UNTRUSTED_RESULT_SOURCES.has(source)
    && !validationAccepted
  const safePresentation = mustSuppressUntrustedPayload
    ? blockedPresentation(validation.status)
    : null

  return {
    ok: effectiveOk,
    mode,
    type,
    typeLabel: partial.typeLabel || getPandaTypeLabel(type),
    intent,
    legacyIntent: partial.legacyIntent || partial.intent || null,
    status,

    source,
    legacySource,
    sourceLabel: partial.sourceLabel || getPandaSourceLabel(source),

    confidence,
    confidenceBand,
    title: safePresentation?.title || partial.title || 'Hanyu Panda',
    intro: safePresentation?.intro || partial.intro || '',
    directAnswer: mustSuppressUntrustedPayload ? '' : partial.directAnswer || '',
    naturalChinese: mustSuppressUntrustedPayload ? '' : partial.naturalChinese || '',
    pinyin: mustSuppressUntrustedPayload ? '' : partial.pinyin || '',
    answer: safePresentation?.answer || partial.answer || '',

    explanation: mustSuppressUntrustedPayload ? [] : asArray(partial.explanation),
    vocabulary: mustSuppressUntrustedPayload ? [] : asArray(partial.vocabulary),
    examples: mustSuppressUntrustedPayload ? [] : asArray(partial.examples).slice(0, 3),
    tips: mustSuppressUntrustedPayload ? [] : asArray(partial.tips).slice(0, 4),
    followUp: mustSuppressUntrustedPayload ? '' : partial.followUp || '',
    cards: mustSuppressUntrustedPayload ? [] : asArray(partial.cards),
    dialogue: mustSuppressUntrustedPayload ? [] : asArray(partial.dialogue),
    relatedActions: mustSuppressUntrustedPayload ? [] : asArray(partial.relatedActions),

    clarification,
    clarificationRequired,

    data: mustSuppressUntrustedPayload ? null : partial.data || null,
    validation,

    fallbackUsed: Boolean(partial.fallbackUsed || mustSuppressUntrustedPayload),
    shouldLogGap: Boolean(partial.shouldLogGap),
    gapReason: partial.gapReason || null,

    aiDraft: Boolean(partial.aiDraft),
    draftId: partial.draftId || null,

    geminiUsed: Boolean(partial.geminiUsed),
    externalAiUsed,
    aiProvider,
    provider,
    model,

    meta: {
      requestId: partial.meta?.requestId || partial.requestId || createRequestId(),
      externalAiUsed,
      provider,
      model,
      latencyMs: partial.meta?.latencyMs || partial.latencyMs || 0,
      candidate: partial.meta?.candidate || partial.candidate || null,
      environment: partial.meta?.environment || getPandaRuntimeEnvironment(),
      ...(partial.meta || {}),
    },
    error: partial.error || null,
    sourceMeta: partial.sourceMeta || null,

    createdAt: partial.createdAt || new Date().toISOString(),
  }
}

export function normalizePandaAnswer(answer = {}) {
  if (!answer || typeof answer !== 'object') {
    return createPandaAnswer({
      ok: false,
      type: 'fallback',
      source: PANDA_SOURCES.SAFE_FALLBACK,
      confidence: 'low',
      title: 'Hanyu Panda chưa thể trả lời',
      answer: 'Mình chưa có đủ dữ liệu chắc chắn để trả lời câu này.',
      fallbackUsed: true,
    })
  }

  return createPandaAnswer(answer)
}

export function createEmptyAnswer(extra = {}) {
  return createPandaAnswer({
    ok: false,
    type: 'fallback',
    source: PANDA_SOURCES.SAFE_FALLBACK,
    confidence: 'low',
    fallbackUsed: true,
    ...extra,
  })
}
