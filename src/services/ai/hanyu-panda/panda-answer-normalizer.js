import {
  PANDA_SOURCES,
  PANDA_VALIDATION_STATUSES,
  createRequestId,
  createValidationResult,
  derivePandaStatus,
  getPandaModeForIntent,
  getPandaRuntimeEnvironment,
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
  cloudflare_workers_ai: 'AI gợi ý · Chờ duyệt',
  safe_fallback: 'Câu trả lời giới hạn',
  none: 'Câu trả lời giới hạn',
})

const TYPE_LABELS = Object.freeze({
  vocabulary: 'Từ vựng',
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
  const validation = partial.validation || createValidationResult({
    status: partial.validationStatus || PANDA_VALIDATION_STATUSES.NOT_APPLICABLE,
    errors: partial.validationErrors || [],
    warnings: partial.validationWarnings || [],
  })
  const status = partial.status || derivePandaStatus({
    ok: Boolean(partial.ok),
    source,
    fallbackUsed: Boolean(partial.fallbackUsed),
    validationStatus: validation.status,
  })
  const confidence = normalizePandaConfidence(partial.confidence)
  const confidenceBand = normalizePandaConfidenceBand(partial.confidence)
  const externalAiUsed = Boolean(partial.externalAiUsed)
  const aiProvider = normalizeAiProvider(partial.aiProvider || partial.provider)
  const provider = externalAiUsed ? (partial.provider || aiProvider || PANDA_SOURCES.CLOUDFLARE_WORKERS_AI) : null
  const model = externalAiUsed ? (partial.model || partial.aiModel || null) : null

  return {
    ok: Boolean(partial.ok),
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
    title: partial.title || 'Hanyu Panda',
    intro: partial.intro || '',
    directAnswer: partial.directAnswer || '',
    naturalChinese: partial.naturalChinese || '',
    pinyin: partial.pinyin || '',
    answer: partial.answer || '',

    explanation: asArray(partial.explanation),
    vocabulary: asArray(partial.vocabulary),
    examples: asArray(partial.examples).slice(0, 3),
    tips: asArray(partial.tips).slice(0, 4),
    followUp: partial.followUp || '',
    cards: asArray(partial.cards),
    dialogue: asArray(partial.dialogue),
    relatedActions: asArray(partial.relatedActions),

    data: partial.data || null,
    validation,

    fallbackUsed: Boolean(partial.fallbackUsed),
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
      source: 'fallback',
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
    source: 'fallback',
    confidence: 'low',
    fallbackUsed: true,
    ...extra,
  })
}
