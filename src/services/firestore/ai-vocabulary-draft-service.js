import {
  collection,
  collectionGroup,
  doc,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  where,
} from 'firebase/firestore'

import { COLLECTIONS } from './firestore-paths.js'
import {
  normalizePandaAccentedText,
  normalizePandaNoToneText,
} from '../ai/hanyu-panda/knowledge/panda-data-normalizer.js'
import {
  PANDA_DIRECTIONS,
  PANDA_QUERY_SCHEMA_VERSION,
  PANDA_VALIDATION_STATUSES,
  PANDA_VALIDATOR_VERSION,
  createPandaCanonicalQueryHash,
} from '../ai/hanyu-panda/panda-contract.js'
import {
  validateVocabularyCandidate,
  VOCABULARY_VALIDATION_OUTCOMES,
} from '../ai/hanyu-panda/panda-vocabulary-validation.js'
import {
  buildOfficialVocabularyLookupKeys,
} from '../ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import {
  buildOfficialVocabularySignature,
} from '../../../shared/hanyu-panda/vocabulary-signature-core.js'

const DEFAULT_AI_DRAFT_PROVIDER = 'cloudflare_workers_ai'
const AI_DRAFT_PROVIDERS = new Set([
  'cloudflare_workers_ai',
])

const DEFAULT_DRAFT_PAGE_SIZE = 20
const MAX_DRAFT_PAGE_SIZE = 50

const VALID_DRAFT_DIRECTIONS = new Set([
  PANDA_DIRECTIONS.VI_TO_ZH,
  PANDA_DIRECTIONS.ZH_TO_VI,
])

const DRAFT_OPERATION_CONTEXT_KEYS = Object.freeze([
  'operation',
  'draftId',
  'lessonId',
  'requestId',
  'queryHash',
  'canonicalKey',
  'direction',
  'reviewStatus',
])

/**
 * Gắn ngữ cảnh kỹ thuật an toàn vào lỗi Firestore mà không đổi error code gốc.
 * UI/telemetry vẫn nhận được `permission-denied`, trong khi log có thể chỉ rõ
 * lỗi xảy ra ở create draft, duplicate check hay publish transaction.
 */
function annotateDraftOperationError(error, context = {}) {
  const sourceError = error instanceof Error
    ? error
    : new Error(String(error || 'Draft operation failed.'))

  const safeContext = {}

  for (const key of DRAFT_OPERATION_CONTEXT_KEYS) {
    const value = context?.[key]

    if (value !== undefined && value !== null && String(value).trim()) {
      safeContext[key] = String(value).trim().slice(0, 180)
    }
  }

  try {
    sourceError.operation = safeContext.operation || null
    sourceError.draftContext = Object.freeze(safeContext)
    return sourceError
  } catch {
    const wrapped = new Error(sourceError.message, { cause: sourceError })
    wrapped.name = sourceError.name || 'DraftOperationError'
    wrapped.code = sourceError.code || 'draft_operation_failed'
    wrapped.operation = safeContext.operation || null
    wrapped.draftContext = Object.freeze(safeContext)
    return wrapped
  }
}

async function runDraftOperation(context, operation) {
  try {
    return await operation()
  } catch (error) {
    throw annotateDraftOperationError(error, context)
  }
}

async function getDb() {
  const module = await import('../firebase/firebase-app.js')
  return module.firestoreDb
}

function draftsRef(db) {
  return collection(
    db,
    COLLECTIONS.AI_VOCABULARY_DRAFTS,
  )
}

function draftRef(db, draftId) {
  return doc(
    db,
    COLLECTIONS.AI_VOCABULARY_DRAFTS,
    draftId,
  )
}

function lessonRef(db, lessonId) {
  return doc(
    db,
    COLLECTIONS.LESSONS,
    lessonId,
  )
}

function topicRef(db, topicId) {
  return doc(
    db,
    COLLECTIONS.TOPICS,
    topicId,
  )
}

function vocabularyRef(db, lessonId, vocabularyId) {
  return doc(
    db,
    COLLECTIONS.LESSONS,
    lessonId,
    COLLECTIONS.VOCABULARIES,
    vocabularyId,
  )
}

function officialVocabularySignatureRef(db, signatureId) {
  return doc(
    db,
    COLLECTIONS.OFFICIAL_VOCABULARY_SIGNATURES,
    signatureId,
  )
}

function normalizeDraftDirection(
  value,
  fallback = PANDA_DIRECTIONS.VI_TO_ZH,
) {
  const normalized = String(value || '').trim()

  if (VALID_DRAFT_DIRECTIONS.has(normalized)) {
    return normalized
  }

  return VALID_DRAFT_DIRECTIONS.has(fallback)
    ? fallback
    : PANDA_DIRECTIONS.VI_TO_ZH
}

function normalizeRequiredActor(value, fieldName) {
  const normalized = String(value || '').trim()

  if (!normalized) {
    const error = new Error(`${fieldName} is required.`)
    error.code = fieldName === 'requestedBy'
      ? 'missing_requested_by'
      : `missing_${fieldName}`
    throw error
  }

  return normalized.slice(0, 180)
}

function assertDraftCreatePayload(payload = {}) {
  const errors = []

  if (!payload.query) errors.push('query is required')
  if (!payload.canonicalQuery || typeof payload.canonicalQuery !== 'object') {
    errors.push('canonicalQuery is required')
  }
  if (!payload.queryHash) errors.push('queryHash is required')
  if (!payload.canonicalKey) errors.push('canonicalKey is required')
  if (!VALID_DRAFT_DIRECTIONS.has(payload.direction)) {
    errors.push('direction is invalid')
  }
  if (payload.direction !== payload.canonicalQuery?.direction) {
    errors.push('direction must match canonicalQuery.direction')
  }
  if (payload.queryHash !== payload.canonicalQuery?.queryHash) {
    errors.push('queryHash must match canonicalQuery.queryHash')
  }
  if (!payload.hanzi) errors.push('hanzi is required')
  if (!payload.pinyin) errors.push('pinyin is required')
  if (!payload.meaningVi) errors.push('meaningVi is required')
  if (!payload.requestedBy) errors.push('requestedBy is required')

  if (errors.length) {
    const error = new Error(
      `Invalid AI vocabulary draft payload: ${errors.join('; ')}.`,
    )
    error.code = 'invalid_draft_payload'
    error.payloadSummary = Object.freeze({
      queryHash: payload.queryHash || null,
      canonicalKey: payload.canonicalKey || null,
      direction: payload.direction || null,
      reviewStatus: payload.reviewStatus || null,
      validationStatus: payload.validationStatus || null,
      requestedBy: payload.requestedBy || null,
    })
    throw error
  }
}

function hashString(value = '') {
  let hash = 2166136261

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }

  return (hash >>> 0).toString(36)
}

function normalizeCanonicalQuery(
  input = null,
  fallbackQuery = '',
) {
  if (input && typeof input === 'object') {
    const phraseCandidate = String(
      input.phraseCandidate
      || input.normalizedAccented
      || input.displayQuery
      || input.rawQuery
      || fallbackQuery
      || '',
    ).trim()

    const containsChinese =
      /[\u3400-\u9fff\uf900-\ufaff]/u.test(
        phraseCandidate,
      )

    const normalizedAccented =
      normalizePandaAccentedText(
        input.normalizedAccented
        || phraseCandidate,
      )

    const normalizedNoTone =
      normalizePandaNoToneText(
        input.normalizedNoTone
        || input.phraseCandidateNoTone
        || phraseCandidate,
      )

    const inferredDirection = containsChinese
      ? PANDA_DIRECTIONS.ZH_TO_VI
      : PANDA_DIRECTIONS.VI_TO_ZH

    const direction = normalizeDraftDirection(
      input.direction,
      inferredDirection,
    )

    const canonicalQuery = {
      schemaVersion: Number(
        input.schemaVersion
        || PANDA_QUERY_SCHEMA_VERSION,
      ),

      rawQuery: String(
        input.rawQuery
        || input.displayQuery
        || phraseCandidate,
      ).trim(),

      displayQuery: String(
        input.displayQuery
        || input.rawQuery
        || phraseCandidate,
      ).trim(),

      phraseCandidate,

      phraseCandidateNoTone: containsChinese
        ? phraseCandidate
        : normalizedNoTone,

      normalizedAccented,
      normalizedNoTone,
      direction,

      intent: String(
        input.intent
        || 'vocabulary_lookup',
      ).trim() || 'vocabulary_lookup',

      canonicalIntent: String(
        input.canonicalIntent
        || 'vocabulary',
      ).trim() || 'vocabulary',

      isNoToneInput:
        typeof input.isNoToneInput === 'boolean'
          ? input.isNoToneInput
          : (
            !containsChinese
            && Boolean(phraseCandidate)
            && phraseCandidate === normalizedNoTone
          ),
    }

    return {
      ...canonicalQuery,

      // Hash do client gửi lên không được xem là nguồn tin cậy.
      queryHash:
        createPandaCanonicalQueryHash(
          canonicalQuery,
        ),
    }
  }

  const phraseCandidate = String(
    input || fallbackQuery || '',
  ).trim()

  const containsChinese =
    /[\u3400-\u9fff\uf900-\ufaff]/u.test(
      phraseCandidate,
    )

  const normalizedAccented =
    normalizePandaAccentedText(
      phraseCandidate,
    )

  const normalizedNoTone =
    normalizePandaNoToneText(
      phraseCandidate,
    )

  const direction = normalizeDraftDirection(
    containsChinese
      ? PANDA_DIRECTIONS.ZH_TO_VI
      : PANDA_DIRECTIONS.VI_TO_ZH,
  )

  const canonicalQuery = {
    schemaVersion:
      PANDA_QUERY_SCHEMA_VERSION,

    rawQuery: phraseCandidate,
    displayQuery: phraseCandidate,
    phraseCandidate,

    phraseCandidateNoTone: containsChinese
      ? phraseCandidate
      : normalizedNoTone,

    normalizedAccented,
    normalizedNoTone,
    direction,

    intent: 'vocabulary_lookup',
    canonicalIntent: 'vocabulary',

    isNoToneInput:
      !containsChinese
      && Boolean(phraseCandidate)
      && phraseCandidate === normalizedNoTone,
  }

  return {
    ...canonicalQuery,

    queryHash:
      createPandaCanonicalQueryHash(
        canonicalQuery,
      ),
  }
}

export function normalizeVocabularyKey(value = '') {
  const canonical =
    normalizeCanonicalQuery(value)

  return [
    `v${canonical.schemaVersion}`,
    canonical.direction,
    `a:${canonical.normalizedAccented.slice(0, 120)}`,
    `nt:${canonical.normalizedNoTone.slice(0, 120)}`,
    `q:${canonical.queryHash}`,
  ].join('|')
}

export function getVocabularyDraftId(
  queryOrCanonical = '',
) {
  return `draft_${hashString(
    normalizeVocabularyKey(
      queryOrCanonical,
    ),
  )}`
}

export function getVocabularyDraftRevisionId(
  queryOrCanonical = '',
  requestId = '',
  candidate = {},
) {
  const baseId =
    getVocabularyDraftId(
      queryOrCanonical,
    )

  const revisionSeed = [
    String(requestId || '').trim(),
    String(candidate?.hanzi || '').trim(),
    String(candidate?.pinyin || '').trim(),
    String(candidate?.meaningVi || '').trim(),
  ].join('|')

  return `${baseId}_${hashString(
    revisionSeed
    || normalizeVocabularyKey(
      queryOrCanonical,
    ),
  ).slice(0, 10)}`
}

function isCurrentDraftRecord(
  data = {},
  canonicalQuery = null,
) {
  if (!data || !canonicalQuery) {
    return false
  }

  const expectedCanonicalKey = normalizeVocabularyKey(
    canonicalQuery,
  )

  return Boolean(
    data.canonicalQuery
    && data.queryHash
    && data.canonicalKey
    && VALID_DRAFT_DIRECTIONS.has(data.direction)
    && Number(data.schemaVersion) === Number(
      canonicalQuery.schemaVersion
      || PANDA_QUERY_SCHEMA_VERSION,
    )
    && Number(data.validatorVersion)
      === Number(PANDA_VALIDATOR_VERSION)
    && data.queryHash === canonicalQuery.queryHash
    && data.direction === canonicalQuery.direction
    && data.canonicalQuery.direction === canonicalQuery.direction
    && data.canonicalKey === expectedCanonicalKey,
  )
}

function getDraftWriteDisposition(
  existingData = null,
  canonicalQuery = null,
) {
  if (!existingData) {
    return 'create'
  }

  const status = String(
    existingData.reviewStatus || '',
  ).trim()

  if (
    status === 'approved'
    && (
      existingData.publishedVocabularyId
      || existingData.publishedLessonId
    )
  ) {
    return 'official'
  }

  if (
    isCurrentDraftRecord(
      existingData,
      canonicalQuery,
    )
    && [
      'pending',
      'requires_review',
    ].includes(status)
  ) {
    return 'reuse'
  }

  return 'revision'
}

export function getOfficialVocabularyId(
  normalizedKey = '',
) {
  return `vocab_${hashString(
    String(normalizedKey || ''),
  )}`
}

function normalizeDraftExample(example = {}) {
  return {
    zh: String(
      example.zh
      || example.hanzi
      || '',
    ).trim(),

    pinyin: String(
      example.pinyin
      || '',
    ).trim(),

    vi: String(
      example.vi
      || example.meaningVi
      || '',
    ).trim(),
  }
}

function normalizeDraftExamples(examples) {
  if (!Array.isArray(examples)) {
    return []
  }

  return examples
    .slice(0, 2)
    .map(normalizeDraftExample)
    .filter(
      (example) =>
        example.zh
        && example.pinyin
        && example.vi,
    )
}

function normalizeDraftAiProvider(provider) {
  const normalized = String(
    provider || '',
  ).trim()

  return AI_DRAFT_PROVIDERS.has(normalized)
    ? normalized
    : DEFAULT_AI_DRAFT_PROVIDER
}

function normalizeDraftAiModel(model) {
  const normalized = String(
    model || '',
  ).trim()

  return normalized
    ? normalized.slice(0, 160)
    : null
}

function effectiveCanonicalQuery(
  draft = {},
  overrides = {},
) {
  return normalizeCanonicalQuery(
    overrides.canonicalQuery
    || draft.canonicalQuery
    || null,

    overrides.query
    || draft.query
    || draft.normalizedQuery
    || draft.meaningVi
    || '',
  )
}

export function getEffectiveDraftValidation(
  draft = {},
  overrides = {},
  {
    validationMode = 'draft',
  } = {},
) {
  const candidate = {
    ...draft,
    ...overrides,
  }

  const canonicalQuery =
    effectiveCanonicalQuery(
      draft,
      overrides,
    )

  const result =
    validateVocabularyCandidate(
      candidate,
      {
        canonicalQuery,
        validationMode,
      },
    )

  const validation = result.validation || {
    validatorVersion:
      PANDA_VALIDATOR_VERSION,

    status:
      PANDA_VALIDATION_STATUSES.REJECTED,

    errors: [
      'invalid_schema',
    ],

    warnings: [],

    reasonCodes: [
      'invalid_schema',
    ],
  }

  return {
    accepted:
      Boolean(result.acceptedForLearner),

    acceptedForLearner:
      Boolean(result.acceptedForLearner),

    eligibleForDraft:
      Boolean(result.eligibleForDraft),

    status: validation.status,

    errors:
      Array.isArray(validation.errors)
        ? validation.errors
        : [],

    warnings:
      Array.isArray(validation.warnings)
        ? validation.warnings
        : [],

    reasonCodes:
      Array.isArray(validation.reasonCodes)
        ? validation.reasonCodes
        : [],

    schemaValid:
      Boolean(validation.schemaValid),

    autoChecksPassed:
      Boolean(validation.autoChecksPassed),

    semanticReviewRequired:
      Boolean(
        validation.semanticReviewRequired,
      ),

    evidence:
      validation.evidence || null,

    validatorVersion: Number(
      validation.validatorVersion
      || PANDA_VALIDATOR_VERSION,
    ),

    canonicalQuery,
    data: result.data || null,
  }
}

function normalizeDraftPayload({
  rawQuery,
  canonicalQuery,
  result,
  localValidation,
  workerValidation,
  aiProvider,
  aiModel,
  engine,
  requestId,
  requestedBy,
}) {
  const validation =
    localValidation.validation

  const reviewStatus =
    validation.status
      === VOCABULARY_VALIDATION_OUTCOMES.REQUIRES_REVIEW
      ? 'requires_review'
      : 'pending'

  const canonicalKey =
    normalizeVocabularyKey(
      canonicalQuery,
    )

  return {
    query: String(
      rawQuery
      || canonicalQuery.displayQuery
      || '',
    ).trim(),

    normalizedQuery: canonicalKey,
    canonicalKey,
    canonicalQuery,

    queryHash: String(
      canonicalQuery.queryHash || '',
    ).trim(),

    // FIX: direction là field top-level bắt buộc để contract giữa
    // service, Firestore Rules và composite indexes luôn đồng bộ.
    direction: normalizeDraftDirection(
      canonicalQuery.direction,
    ),

    hanzi: String(
      result?.hanzi || '',
    ).trim(),

    pinyin: String(
      result?.pinyin || '',
    ).trim(),

    meaningVi: String(
      result?.meaningVi || '',
    ).trim(),

    wordType: String(
      result?.wordType
      || result?.partOfSpeech
      || 'other',
    ).trim() || 'other',

    partOfSpeech: String(
      result?.partOfSpeech
      || result?.wordType
      || 'other',
    ).trim() || 'other',

    suggestedTopicId: String(
      result?.suggestedTopicId
      || 'other',
    ).trim() || 'other',

    suggestedLessonId:
      result?.suggestedLessonId
        ? String(
          result.suggestedLessonId,
        ).trim()
        : null,

    examples:
      normalizeDraftExamples(
        result?.examples,
      ),

    confidence: String(
      result?.confidence
      || 'medium',
    ).trim() || 'medium',

    reviewStatus,
    requestedBy,
    createdBy: 'external_ai',

    aiProvider:
      normalizeDraftAiProvider(
        aiProvider,
      ),

    aiModel:
      normalizeDraftAiModel(
        aiModel,
      ),

    engine: String(
      engine
      || 'cloudflare_workers_ai',
    ).trim(),

    requestId:
      String(
        requestId || '',
      ).trim() || null,

    schemaVersion: Number(
      canonicalQuery.schemaVersion
      || PANDA_QUERY_SCHEMA_VERSION,
    ),

    verificationLevel:
      validation.verificationLevel
      || 'ai_generated',

    validatorVersion: Number(
      validation.validatorVersion
      || PANDA_VALIDATOR_VERSION,
    ),

    validationStatus:
      validation.status,

    validationErrors:
      Array.isArray(validation.errors)
        ? validation.errors
        : [],

    validationWarnings:
      Array.isArray(validation.warnings)
        ? validation.warnings
        : [],

    validationReasonCodes:
      Array.isArray(validation.reasonCodes)
        ? validation.reasonCodes
        : [],

    validationEvidence:
      validation.evidence || null,

    localValidation:
      validation,

    workerValidation:
      workerValidation
      && typeof workerValidation === 'object'
        ? workerValidation
        : null,

    approvedBy: null,
    approvedAt: null,
    publishedLessonId: null,
    publishedVocabularyId: null,
    // FIX P0: registry ID is written only by the atomic admin publish transaction.
    publishedSignatureId: null,
  }
}

export async function findDraftByNormalizedQuery(
  queryOrCanonical,
) {
  const canonicalQuery = normalizeCanonicalQuery(
    queryOrCanonical,
  )

  if (!canonicalQuery.phraseCandidate) {
    return null
  }

  const canonicalKey = normalizeVocabularyKey(
    canonicalQuery,
  )
  const deterministicId = getVocabularyDraftId(
    canonicalQuery,
  )
  const db = await getDb()

  return runDraftOperation(
    {
      operation: 'find_pending_draft',
      draftId: deterministicId,
      queryHash: canonicalQuery.queryHash,
      canonicalKey,
      direction: canonicalQuery.direction,
    },
    async () => {
      const deterministicSnap = await runTransaction(
        db,
        async (transaction) => transaction.get(
          draftRef(db, deterministicId),
        ),
      )

      if (deterministicSnap.exists()) {
        const data = deterministicSnap.data()

        if (
          isCurrentDraftRecord(data, canonicalQuery)
          && ['pending', 'requires_review'].includes(data.reviewStatus)
        ) {
          return {
            id: deterministicSnap.id,
            ...data,
          }
        }
      }

      // FIX: fallback lookup dùng đúng contract queryHash + direction.
      // Composite index tương ứng phải tồn tại trong firestore.indexes.json.
      const pendingQuery = query(
        draftsRef(db),
        where('queryHash', '==', canonicalQuery.queryHash),
        where('direction', '==', canonicalQuery.direction),
        where(
          'reviewStatus',
          'in',
          ['pending', 'requires_review'],
        ),
        orderBy('createdAt', 'desc'),
        limit(1),
      )

      const snap = await getDocs(pendingQuery)

      if (snap.empty) {
        return null
      }

      const docSnap = snap.docs[0]
      const data = docSnap.data()

      return isCurrentDraftRecord(data, canonicalQuery)
        ? {
          id: docSnap.id,
          ...data,
        }
        : null
    },
  )
}

export async function createVocabularyDraft({
  query: rawQuery,
  canonicalQuery = null,
  normalizedQuery = null,
  aiResult,
  geminiResult,
  validation:
    workerValidation = null,
  aiProvider = DEFAULT_AI_DRAFT_PROVIDER,
  aiModel = null,
  engine = 'cloudflare_workers_ai',
  requestId = null,
  requestedBy,
}) {
  const normalizedRequestedBy = normalizeRequiredActor(
    requestedBy,
    'requestedBy',
  )

  const result =
    aiResult
    || geminiResult
    || {}

  const resolvedCanonicalQuery =
    normalizeCanonicalQuery(
      canonicalQuery
      || normalizedQuery,

      rawQuery,
    )

  /*
   * Không tin validation từ caller.
   * Candidate luôn phải được validate lại
   * trong client data layer hiện tại.
   */
  const localValidation =
    validateVocabularyCandidate(
      result,
      {
        canonicalQuery:
          resolvedCanonicalQuery,

        validationMode: 'draft',
      },
    )

  if (!localValidation.eligibleForDraft) {
    const error = new Error(
      'AI vocabulary draft failed semantic validation.',
    )

    error.code =
      'invalid_ai_vocabulary_draft'

    error.validation =
      localValidation.validation

    throw error
  }

  const id =
    getVocabularyDraftId(
      resolvedCanonicalQuery,
    )

  const revisionId =
    getVocabularyDraftRevisionId(
      resolvedCanonicalQuery,
      requestId,
      localValidation.data,
    )

  const db = await getDb()

  const ref =
    draftRef(
      db,
      id,
    )

  const revisionRef =
    draftRef(
      db,
      revisionId,
    )

  return runDraftOperation(
    {
      operation: 'create_draft_transaction',
      draftId: id,
      requestId,
      queryHash: resolvedCanonicalQuery.queryHash,
      canonicalKey: normalizeVocabularyKey(resolvedCanonicalQuery),
      direction: resolvedCanonicalQuery.direction,
    },
    () => runTransaction(
      db,
      async (transaction) => {
      const existing =
        await transaction.get(ref)

      const existingData =
        existing.exists()
          ? existing.data()
          : null

      const disposition =
        getDraftWriteDisposition(
          existingData,
          resolvedCanonicalQuery,
        )

      if (disposition === 'reuse') {
        return {
          id: existing.id,
          ...existingData,
          created: false,
          reused: true,
        }
      }

      if (disposition === 'official') {
        return {
          id: existing.id,
          ...existingData,
          created: false,
          reused: true,
          official: true,
        }
      }

      const targetRef =
        existing.exists()
          ? revisionRef
          : ref

      const targetId =
        existing.exists()
          ? revisionId
          : id

      const targetSnapshot =
        existing.exists()
          ? await transaction.get(
            revisionRef,
          )
          : null

      if (targetSnapshot?.exists()) {
        return {
          id: targetSnapshot.id,
          ...targetSnapshot.data(),
          created: false,
          reused: true,
        }
      }

      const payload = {
        ...normalizeDraftPayload({
          rawQuery,

          canonicalQuery:
            resolvedCanonicalQuery,

          result:
            localValidation.data,

          localValidation,
          workerValidation,
          aiProvider,
          aiModel,
          engine,
          requestId,
          requestedBy: normalizedRequestedBy,
        }),

        createdAt:
          serverTimestamp(),

        updatedAt:
          serverTimestamp(),
      }

      assertDraftCreatePayload(payload)

      transaction.set(
        targetRef,
        payload,
      )

      return {
        id: targetId,
        ...payload,
        created: true,
        reused: false,
      }
      },
    ),
  )
}

function normalizeDraftPageSize(value) {
  const parsed = Number(value)

  if (
    !Number.isInteger(parsed)
    || parsed < 1
  ) {
    return DEFAULT_DRAFT_PAGE_SIZE
  }

  return Math.min(
    parsed,
    MAX_DRAFT_PAGE_SIZE,
  )
}

function normalizeDraftSnapshot(item) {
  const draft = {
    id: item.id,
    ...item.data(),
  }

  return {
    ...draft,

    effectiveValidation:
      getEffectiveDraftValidation(
        draft,
      ),
  }
}

export async function listPendingDraftsPage({
  pageSize =
    DEFAULT_DRAFT_PAGE_SIZE,

  cursor = null,
} = {}) {
  const db = await getDb()

  const normalizedPageSize =
    normalizeDraftPageSize(
      pageSize,
    )

  const constraints = [
    where(
      'reviewStatus',
      'in',
      [
        'pending',
        'requires_review',
      ],
    ),

    orderBy(
      'createdAt',
      'desc',
    ),

    orderBy(
      documentId(),
      'desc',
    ),
  ]

  if (cursor) {
    constraints.push(
      startAfter(cursor),
    )
  }

  constraints.push(
    limit(
      normalizedPageSize + 1,
    ),
  )

  const pendingQuery = query(
    draftsRef(db),
    ...constraints,
  )

  const snap =
    await getDocs(
      pendingQuery,
    )

  const pageDocs =
    snap.docs.slice(
      0,
      normalizedPageSize,
    )

  const hasNext =
    snap.docs.length
    > normalizedPageSize

  return {
    items:
      pageDocs.map(
        normalizeDraftSnapshot,
      ),

    nextCursor: hasNext
      ? pageDocs.at(-1) || null
      : null,

    hasNext,
  }
}

export async function listPendingDrafts(
  options = {},
) {
  const page =
    await listPendingDraftsPage(
      options,
    )

  return page.items
}

/**
 * Lưu nội dung chỉnh sửa của bản nháp.
 *
 * Chức năng này:
 * - không tự động duyệt;
 * - không tự động xuất bản;
 * - không đổi reviewStatus;
 * - cho phép admin lưu bản nháp chưa hoàn thiện;
 * - chạy transaction để tránh ghi đè trạng thái mới.
 */
export async function saveVocabularyDraftEdits(
  draftId,
  {
    actorUid,
    changes = {},
  } = {},
) {
  if (!draftId) {
    throw new Error(
      'Missing draft id.',
    )
  }

  if (!actorUid) {
    throw new Error(
      'Missing edit actor.',
    )
  }

  const db = await getDb()

  const ref =
    draftRef(
      db,
      draftId,
    )

  return runDraftOperation(
    {
      operation: 'save_draft_edits',
      draftId,
      requestId: null,
    },
    () => runTransaction(
      db,
      async (transaction) => {
      const snapshot =
        await transaction.get(ref)

      if (!snapshot.exists()) {
        const error = new Error(
          'Draft does not exist.',
        )

        error.code =
          'missing_draft'

        throw error
      }

      const draft = {
        id: snapshot.id,
        ...snapshot.data(),
      }

      if (
        ![
          'pending',
          'requires_review',
        ].includes(
          draft.reviewStatus,
        )
      ) {
        const error = new Error(
          'Draft is not editable in its current state.',
        )

        error.code =
          'invalid_draft_state'

        throw error
      }

      const normalizedChanges = {
        hanzi: String(
          changes.hanzi
          ?? draft.hanzi
          ?? '',
        )
          .trim()
          .slice(0, 80),

        pinyin: String(
          changes.pinyin
          ?? draft.pinyin
          ?? '',
        )
          .trim()
          .slice(0, 120),

        meaningVi: String(
          changes.meaningVi
          ?? draft.meaningVi
          ?? '',
        )
          .trim()
          .slice(0, 240),

        wordType: String(
          changes.wordType
          ?? draft.wordType
          ?? 'other',
        ).trim() || 'other',

        partOfSpeech: String(
          changes.partOfSpeech
          ?? changes.wordType
          ?? draft.partOfSpeech
          ?? draft.wordType
          ?? 'other',
        ).trim() || 'other',

        suggestedTopicId: String(
          changes.suggestedTopicId
          ?? draft.suggestedTopicId
          ?? 'other',
        )
          .trim()
          .slice(0, 80)
          || 'other',

        suggestedLessonId: Object.prototype.hasOwnProperty.call(
          changes,
          'suggestedLessonId',
        )
          ? (
            changes.suggestedLessonId
              ? String(changes.suggestedLessonId)
                .trim()
                .slice(0, 120)
              : null
          )
          : (
            draft.suggestedLessonId
              ? String(draft.suggestedLessonId)
                .trim()
                .slice(0, 120)
              : null
          ),

        examples:
          Array.isArray(
            changes.examples,
          )
            ? changes.examples
              .slice(0, 2)
              .map(
                normalizeDraftExample,
              )
            : normalizeDraftExamples(
              draft.examples,
            ),

        confidence: String(
          changes.confidence
          ?? draft.confidence
          ?? 'medium',
        ).trim() || 'medium',
      }

      const effectiveValidation =
        getEffectiveDraftValidation(
          draft,
          normalizedChanges,
          {
            validationMode: 'draft',
          },
        )

      /*
       * Không đổi reviewStatus tại đây.
       *
       * Admin có thể lưu nội dung chưa hoàn thiện
       * mà không vô tình duyệt, từ chối hoặc xuất bản.
       */
      const updatePayload = {
        ...normalizedChanges,

        validatorVersion: Number(
          effectiveValidation.validatorVersion
          || PANDA_VALIDATOR_VERSION,
        ),

        validationStatus:
          effectiveValidation.status,

        validationErrors:
          effectiveValidation.errors,

        validationWarnings:
          effectiveValidation.warnings,

        validationReasonCodes:
          effectiveValidation.reasonCodes,

        updatedAt:
          serverTimestamp(),
      }

      transaction.update(
        ref,
        updatePayload,
      )

      return {
        ...draft,
        ...normalizedChanges,

        validatorVersion:
          updatePayload.validatorVersion,

        validationStatus:
          updatePayload.validationStatus,

        validationErrors:
          updatePayload.validationErrors,

        validationWarnings:
          updatePayload.validationWarnings,

        validationReasonCodes:
          updatePayload.validationReasonCodes,

        effectiveValidation,
      }
      },
    ),
  )
}

export async function findOfficialDuplicateVocabulary(
  candidate = {},
) {
  const lookup =
    buildOfficialVocabularyLookupKeys(
      candidate,
    )

  const exactLookupKeys = [
    ...lookup.zhKeys.map(
      (value) => `zh:${value}`,
    ),

    ...lookup.viAccentedKeys.map(
      (value) => `vi:${value}`,
    ),
  ].slice(0, 30)

  if (!exactLookupKeys.length) {
    return []
  }

  const db = await getDb()

  const duplicatesQuery = query(
    collectionGroup(
      db,
      COLLECTIONS.VOCABULARIES,
    ),

    where(
      'lookupKeys',
      'array-contains-any',
      exactLookupKeys,
    ),

    where(
      'lessonStatus',
      '==',
      'published',
    ),

    limit(10),
  )

  const snapshot =
    await getDocs(
      duplicatesQuery,
    )

  return snapshot.docs.map(
    (item) => ({
      id: item.id,
      path: item.ref.path,
      ...item.data(),
    }),
  )
}

function normalizeApprovalExamples(
  examples = [],
) {
  return Array.isArray(examples)
    ? examples
      .slice(0, 2)
      .map((example) => ({
        hanzi: String(
          example.hanzi
          || example.zh
          || '',
        ).trim(),

        pinyin: String(
          example.pinyin || '',
        ).trim(),

        meaningVi: String(
          example.meaningVi
          || example.vi
          || '',
        ).trim(),
      }))
      .filter(
        (example) =>
          example.hanzi
          && example.pinyin
          && example.meaningVi,
      )
    : []
}

function buildOfficialVocabularyPayload({
  draft,
  overrides,
  lessonId,
  vocabularyId,
  normalizedKey,
}) {
  const base = {
    ...draft,
    ...(overrides || {}),
  }

  const lookup =
    buildOfficialVocabularyLookupKeys(
      base,
    )

  return {
    id: vocabularyId,
    lessonId,

    hanzi: String(
      base.hanzi || '',
    ).trim(),

    traditional: String(
      base.traditional || '',
    ).trim(),

    pinyin: String(
      base.pinyin || '',
    ).trim(),

    meaningVi: String(
      base.meaningVi || '',
    ).trim(),

    wordType: String(
      base.wordType || 'word',
    ).trim() || 'word',

    normalizedKey,

    sortOrder: Number(
      base.sortOrder || 0,
    ),

    examples:
      normalizeApprovalExamples(
        base.examples,
      ),

    aliasesVi:
      lookup.viAccentedKeys,

    aliasesNoTone:
      lookup.viNoToneKeys,

    viAccentedKeys:
      lookup.viAccentedKeys,

    viNoToneKeys:
      lookup.viNoToneKeys,

    zhKeys:
      lookup.zhKeys,

    pinyinKeys:
      lookup.pinyinKeys,

    lookupKeys:
      lookup.lookupKeys,

    normalizationVersion:
      PANDA_QUERY_SCHEMA_VERSION,

    lessonStatus:
      'published',

    // FIX P0: official row and registry document share the same signature.
    signatureId: String(base.signatureId || '').trim() || null,
    signatureVersion: Number(base.signatureVersion || 0) || null,

    imageSource:
      base.imageSource || {
        type: 'none',

        alt: String(
          base.meaningVi
          || base.hanzi
          || '',
        ).trim(),
      },

    audioSource:
      base.audioSource || {
        type: 'browser_tts',

        text: String(
          base.hanzi || '',
        ).trim(),

        lang: 'zh-CN',
      },

    createdAt:
      serverTimestamp(),

    updatedAt:
      serverTimestamp(),
  }
}

function assertValidApprovalPayload(
  payload = {},
) {
  const errors = []

  if (!payload.hanzi) {
    errors.push(
      'hanzi is required.',
    )
  }

  if (!payload.pinyin) {
    errors.push(
      'pinyin is required.',
    )
  }

  if (!payload.meaningVi) {
    errors.push(
      'meaningVi is required.',
    )
  }

  if (!payload.lookupKeys?.length) {
    errors.push(
      'lookupKeys are required.',
    )
  }

  if (!payload.signatureId) {
    errors.push(
      'signatureId is required.',
    )
  }

  if (payload.signatureVersion !== 2) {
    errors.push(
      'signatureVersion must be 2.',
    )
  }

  if (errors.length) {
    const error = new Error(
      errors.join(' '),
    )

    error.code =
      'invalid_approval_payload'

    throw error
  }
}

export function getDraftCompatibilityIssue(
  draft = {},
) {
  if (
    !draft.canonicalQuery
    || typeof draft.canonicalQuery
      !== 'object'
  ) {
    return 'legacy_missing_canonical_query'
  }

  if (
    Number(
      draft.canonicalQuery.schemaVersion,
    )
    !== PANDA_QUERY_SCHEMA_VERSION
  ) {
    return 'legacy_canonical_version'
  }

  if (
    Number(draft.validatorVersion)
    !== PANDA_VALIDATOR_VERSION
  ) {
    return 'legacy_validator_version'
  }

  const canonicalQuery =
    normalizeCanonicalQuery(
      draft.canonicalQuery,
    )

  if (!draft.direction) {
    return 'legacy_missing_direction'
  }

  if (!VALID_DRAFT_DIRECTIONS.has(draft.direction)) {
    return 'invalid_direction'
  }

  if (
    draft.direction !== canonicalQuery.direction
    || draft.direction !== draft.canonicalQuery.direction
  ) {
    return 'direction_mismatch'
  }

  if (
    Number(draft.schemaVersion)
    !== Number(canonicalQuery.schemaVersion)
  ) {
    return 'root_schema_version_mismatch'
  }

  if (
    !draft.queryHash
    || draft.queryHash
      !== canonicalQuery.queryHash
  ) {
    return 'canonical_hash_mismatch'
  }

  if (
    !draft.canonicalKey
    || draft.canonicalKey
      !== normalizeVocabularyKey(
        canonicalQuery,
      )
  ) {
    return 'canonical_key_mismatch'
  }

  return ''
}

function assertDraftCompatibility(draft) {
  const issue =
    getDraftCompatibilityIssue(
      draft,
    )

  if (!issue) {
    return
  }

  const error = new Error(
    'Draft dùng metadata cũ hoặc canonical metadata không khớp; không thể duyệt tự động.',
  )

  error.code = issue

  throw error
}

export async function approveDraftAndPublishVocabulary({
  draftId,
  adminUid,
  lessonId,
  overrides = {},
} = {}) {
  if (!draftId) {
    throw new Error('Missing draft id.')
  }

  if (!adminUid) {
    throw new Error('Missing admin uid.')
  }

  const db = await getDb()

  return runDraftOperation(
    {
      operation: 'publish_transaction',
      draftId,
      lessonId,
    },
    () => runTransaction(
      db,
      async (transaction) => {
        const draftDocumentRef = draftRef(db, draftId)
        const draftSnapshot = await transaction.get(draftDocumentRef)

        if (!draftSnapshot.exists()) {
          const error = new Error('Draft does not exist.')
          error.code = 'missing_draft'
          throw error
        }

        const draft = {
          id: draftSnapshot.id,
          ...draftSnapshot.data(),
        }

        // Idempotent retry after a successful commit.
        if (
          draft.reviewStatus === 'approved'
          && draft.publishedVocabularyId
        ) {
          return {
            draft,
            vocabulary: {
              id: draft.publishedVocabularyId,
              lessonId: draft.publishedLessonId,
            },
          }
        }

        if (!['pending', 'requires_review'].includes(draft.reviewStatus)) {
          const error = new Error('Draft is not reviewable.')
          error.code = 'invalid_draft_state'
          throw error
        }

        assertDraftCompatibility(draft)

        const effectiveValidation = getEffectiveDraftValidation(
          draft,
          overrides,
          { validationMode: 'publish' },
        )

        if (effectiveValidation.status !== VOCABULARY_VALIDATION_OUTCOMES.VALID) {
          const error = new Error('Draft failed current semantic validation.')
          error.code = 'invalid_draft_validation'
          error.validation = effectiveValidation
          throw error
        }

        const targetLessonId = String(
          lessonId
          || overrides.lessonId
          || overrides.publishedLessonId
          || overrides.suggestedLessonId
          || draft.suggestedLessonId
          || '',
        ).trim()

        if (!targetLessonId) {
          const error = new Error('Missing target lesson id.')
          error.code = 'missing_target_lesson'
          throw error
        }

        const lessonDocumentRef = lessonRef(db, targetLessonId)
        const lessonSnapshot = await transaction.get(lessonDocumentRef)

        if (!lessonSnapshot.exists()) {
          const error = new Error('Target lesson does not exist.')
          error.code = 'missing_lesson'
          throw error
        }

        const targetLesson = lessonSnapshot.data() || {}

        if (targetLesson.status !== 'published') {
          const error = new Error('Target lesson must be published.')
          error.code = 'unpublished_lesson'
          throw error
        }

        /**
         * FIX P0 - publish target lifecycle:
         * Không tin selector UI. Transaction đọc lại Topic và xác nhận Topic
         * published, Lesson published và lesson.topicId khớp topic admin đã chọn.
         * Điều này chặn stale tab hoặc request thủ công publish vào dữ liệu đã archive.
         */
        const lessonTopicId = String(targetLesson.topicId || '').trim()
        const targetTopicId = String(
          overrides.suggestedTopicId
          || overrides.topicId
          || draft.suggestedTopicId
          || lessonTopicId
          || '',
        ).trim()

        if (!lessonTopicId) {
          const error = new Error('Target lesson is missing its topic.')
          error.code = 'missing_lesson_topic'
          throw error
        }

        if (!targetTopicId) {
          const error = new Error('Missing target topic id.')
          error.code = 'missing_target_topic'
          throw error
        }

        if (targetTopicId !== lessonTopicId) {
          const error = new Error('Target lesson does not belong to the selected topic.')
          error.code = 'target_topic_lesson_mismatch'
          throw error
        }

        const topicSnapshot = await transaction.get(
          topicRef(db, targetTopicId),
        )

        if (!topicSnapshot.exists()) {
          const error = new Error('Target topic does not exist.')
          error.code = 'missing_topic'
          throw error
        }

        if (topicSnapshot.data()?.status !== 'published') {
          const error = new Error('Target topic must be published.')
          error.code = 'unpublished_topic'
          throw error
        }

        const normalizedKey = normalizeVocabularyKey(
          overrides.canonicalQuery
          || draft.canonicalQuery
          || overrides.meaningVi
          || draft.meaningVi
          || draft.hanzi,
        )

        /**
         * FIX P0 - publish_duplicate_query / race condition:
         *
         * Không còn collectionGroup query trước transaction. Signature document
         * có deterministic ID, vì vậy transaction chỉ cần direct get. Hai admin
         * publish cùng lúc sẽ cạnh tranh trên cùng document và chỉ một transaction
         * có thể commit.
         */
        const signature = buildOfficialVocabularySignature({
          hanzi: normalizePandaAccentedText(overrides.hanzi || draft.hanzi),
          meaningVi: normalizePandaAccentedText(overrides.meaningVi || draft.meaningVi),
        })

        const vocabularyId = String(
          overrides.publishedVocabularyId || '',
        ).trim() || getOfficialVocabularyId(signature.signatureKey)

        const targetVocabularyRef = vocabularyRef(
          db,
          targetLessonId,
          vocabularyId,
        )
        const signatureDocumentRef = officialVocabularySignatureRef(
          db,
          signature.id,
        )

        // Firestore transactions require all reads before writes.
        const [existingVocabulary, existingSignature] = await Promise.all([
          transaction.get(targetVocabularyRef),
          transaction.get(signatureDocumentRef),
        ])

        if (existingSignature.exists() || existingVocabulary.exists()) {
          const signatureData = existingSignature.exists()
            ? existingSignature.data()
            : null
          const error = new Error(
            'Đã tồn tại từ vựng chính thức trùng khớp; không thể xuất bản thêm bản ghi mới.',
          )
          error.code = 'duplicate_official_vocabulary'
          error.duplicate = {
            signatureId: signature.id,
            vocabularyId: signatureData?.vocabularyId || existingVocabulary.id || vocabularyId,
            lessonId: signatureData?.lessonId || targetLessonId,
            path: signatureData?.vocabularyPath || targetVocabularyRef.path,
          }
          throw error
        }

        const vocabularyPayload = buildOfficialVocabularyPayload({
          draft,
          overrides: {
            ...overrides,
            signatureId: signature.id,
            signatureVersion: signature.signatureVersion,
          },
          lessonId: targetLessonId,
          vocabularyId,
          normalizedKey,
        })
        assertValidApprovalPayload(vocabularyPayload)

        const signaturePayload = {
          id: signature.id,
          signatureVersion: signature.signatureVersion,
          signatureKey: signature.signatureKey,
          hanziKey: signature.hanziKey,
          meaningViKey: signature.meaningViKey,
          lessonId: targetLessonId,
          vocabularyId,
          vocabularyPath: targetVocabularyRef.path,
          draftId,
          createdBy: adminUid,
          createdAt: serverTimestamp(),
        }

        transaction.set(targetVocabularyRef, vocabularyPayload)
        transaction.set(signatureDocumentRef, signaturePayload)
        transaction.update(draftDocumentRef, {
          reviewStatus: 'approved',
          direction: draft.direction,
          approvedBy: adminUid,
          approvedAt: serverTimestamp(),
          publishedLessonId: targetLessonId,
          targetLessonId,
          publishedVocabularyId: vocabularyId,
          publishedSignatureId: signature.id,
          validatorVersion: PANDA_VALIDATOR_VERSION,
          validationStatus: PANDA_VALIDATION_STATUSES.VALID,
          validationErrors: [],
          validationWarnings: [],
          validationReasonCodes: [],
          updatedAt: serverTimestamp(),
        })

        return {
          draft: {
            ...draft,
            reviewStatus: 'approved',
            publishedLessonId: targetLessonId,
            publishedVocabularyId: vocabularyId,
            publishedSignatureId: signature.id,
          },
          vocabulary: vocabularyPayload,
          signature: signaturePayload,
        }
      },
    ),
  )
}

export async function approveDraft(
  draftId,
  adminUid,
  overrides = {},
) {
  return approveDraftAndPublishVocabulary({
    draftId,
    adminUid,

    lessonId:
      overrides.publishedLessonId
      || overrides.lessonId
      || overrides.suggestedLessonId,

    overrides,
  })
}

export async function rejectDraft(
  draftId,
  {
    actorUid,
    reason = 'admin_rejected',
  } = {},
) {
  if (!draftId) {
    throw new Error(
      'Missing draft id.',
    )
  }

  if (!actorUid) {
    throw new Error(
      'Missing rejection actor.',
    )
  }

  const db = await getDb()

  const ref =
    draftRef(
      db,
      draftId,
    )

  const rejectionReason = String(
    reason
    || 'admin_rejected',
  )
    .trim()
    .slice(0, 160)
    || 'admin_rejected'

  return runDraftOperation(
    {
      operation: 'reject_draft',
      draftId,
    },
    () => runTransaction(
      db,
      async (transaction) => {
      const snapshot =
        await transaction.get(ref)

      if (!snapshot.exists()) {
        throw new Error(
          'Draft does not exist.',
        )
      }

      const data =
        snapshot.data()

      if (
        data.reviewStatus
        === 'rejected'
      ) {
        return {
          id: draftId,
          ...data,
        }
      }

      if (
        ![
          'pending',
          'requires_review',
        ].includes(
          data.reviewStatus,
        )
      ) {
        const error = new Error(
          'Draft cannot be rejected from its current state.',
        )

        error.code =
          'invalid_draft_state'

        throw error
      }

      transaction.update(
        ref,
        {
          reviewStatus:
            'rejected',

          rejectedBy:
            actorUid,

          rejectedAt:
            serverTimestamp(),

          rejectionReason,

          updatedAt:
            serverTimestamp(),
        },
      )

      return {
        id: draftId,
        ...data,

        reviewStatus:
          'rejected',

        rejectionReason,
      }
      },
    ),
  )
}

export const rejectVocabularyDraft =
  rejectDraft

export async function archiveVocabularyDraft(
  draftId,
  {
    actorUid,
    reason = 'admin_archived',
  } = {},
) {
  if (!draftId) {
    throw new Error(
      'Missing draft id.',
    )
  }

  if (!actorUid) {
    throw new Error(
      'Missing archive actor.',
    )
  }

  const db = await getDb()

  const ref =
    draftRef(
      db,
      draftId,
    )

  const archiveReason = String(
    reason
    || 'admin_archived',
  )
    .trim()
    .slice(0, 160)
    || 'admin_archived'

  return runDraftOperation(
    {
      operation: 'archive_draft',
      draftId,
    },
    () => runTransaction(
      db,
      async (transaction) => {
      const snapshot =
        await transaction.get(ref)

      if (!snapshot.exists()) {
        throw new Error(
          'Draft does not exist.',
        )
      }

      const data =
        snapshot.data()

      if (
        data.reviewStatus
        === 'archived'
      ) {
        return {
          id: draftId,
          ...data,
        }
      }

      if (
        data.reviewStatus === 'approved'
        || data.publishedVocabularyId
      ) {
        const error = new Error(
          'Published or approved drafts cannot be archived.',
        )

        error.code =
          'published_draft_locked'

        throw error
      }

      if (
        ![
          'pending',
          'requires_review',
          'rejected',
        ].includes(
          data.reviewStatus,
        )
      ) {
        const error = new Error(
          'Draft cannot be archived from its current state.',
        )

        error.code =
          'invalid_draft_state'

        throw error
      }

      transaction.update(
        ref,
        {
          reviewStatus:
            'archived',

          archivedBy:
            actorUid,

          archivedAt:
            serverTimestamp(),

          archiveReason,

          updatedAt:
            serverTimestamp(),
        },
      )

      return {
        id: draftId,
        ...data,

        reviewStatus:
          'archived',

        archiveReason,
      }
      },
    ),
  )
}

export async function deleteVocabularyDraft(
  draftId,
  {
    actorUid,
  } = {},
) {
  if (!draftId) {
    throw new Error(
      'Missing draft id.',
    )
  }

  if (!actorUid) {
    throw new Error(
      'Missing delete actor.',
    )
  }

  const db = await getDb()

  const ref =
    draftRef(
      db,
      draftId,
    )

  return runDraftOperation(
    {
      operation: 'delete_draft',
      draftId,
    },
    () => runTransaction(
      db,
      async (transaction) => {
      const snapshot =
        await transaction.get(ref)

      if (!snapshot.exists()) {
        return {
          id: draftId,
          deleted: false,
          missing: true,
        }
      }

      const data =
        snapshot.data()

      if (
        data.reviewStatus === 'approved'
        || data.publishedVocabularyId
      ) {
        const error = new Error(
          'Published or approved drafts cannot be deleted.',
        )

        error.code =
          'published_draft_locked'

        throw error
      }

      transaction.delete(ref)

      return {
        id: draftId,
        deleted: true,
      }
      },
    ),
  )
}

export const __test__ = Object.freeze({
  annotateDraftOperationError,
  buildOfficialVocabularyPayload,
  effectiveCanonicalQuery,
  getEffectiveDraftValidation,
  getDraftCompatibilityIssue,
  getDraftWriteDisposition,
  hashString,
  isCurrentDraftRecord,
  normalizeApprovalExamples,
  normalizeCanonicalQuery,
  normalizeDraftDirection,
  normalizeDraftExamples,
  normalizeDraftPayload,
  assertDraftCreatePayload,
})