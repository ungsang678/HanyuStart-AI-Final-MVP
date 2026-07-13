import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore'

import { COLLECTIONS } from './firestore-paths.js'
import { normalizePandaText } from '../ai/hanyu-panda/knowledge/panda-knowledge-index.js'
import { PANDA_VALIDATION_STATUSES } from '../ai/hanyu-panda/panda-contract.js'
import { validateVocabularyCandidate } from '../ai/hanyu-panda/panda-vocabulary-validation.js'

const DEFAULT_AI_DRAFT_PROVIDER = 'cloudflare_workers_ai'
const AI_DRAFT_PROVIDERS = new Set(['cloudflare_workers_ai'])

async function getDb() {
  const module = await import('../firebase/firebase-app.js')
  return module.firestoreDb
}

function draftsRef(db) {
  return collection(db, COLLECTIONS.AI_VOCABULARY_DRAFTS)
}

function draftRef(db, draftId) {
  return doc(db, COLLECTIONS.AI_VOCABULARY_DRAFTS, draftId)
}

function lessonRef(db, lessonId) {
  return doc(db, COLLECTIONS.LESSONS, lessonId)
}

function vocabularyRef(db, lessonId, vocabularyId) {
  return doc(db, COLLECTIONS.LESSONS, lessonId, COLLECTIONS.VOCABULARIES, vocabularyId)
}

function hashString(value = '') {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function normalizeVocabularyKey(value = '') {
  return normalizePandaText(value).slice(0, 120)
}

export function getVocabularyDraftId(normalizedQuery = '') {
  return `draft_${hashString(normalizeVocabularyKey(normalizedQuery))}`
}

export function getOfficialVocabularyId(normalizedKey = '') {
  return `vocab_${hashString(normalizeVocabularyKey(normalizedKey))}`
}

function normalizeDraftExample(example = {}) {
  return {
    zh: String(example.zh || '').trim(),
    pinyin: String(example.pinyin || '').trim(),
    vi: String(example.vi || '').trim(),
  }
}

function normalizeDraftExamples(examples) {
  if (!Array.isArray(examples)) return []
  return examples
    .slice(0, 2)
    .map(normalizeDraftExample)
    .filter((example) => example.zh && example.vi)
}

function normalizeDraftAiProvider(provider) {
  const normalized = String(provider || '').trim()
  return AI_DRAFT_PROVIDERS.has(normalized) ? normalized : DEFAULT_AI_DRAFT_PROVIDER
}

function normalizeDraftAiModel(model) {
  const normalized = String(model || '').trim()
  return normalized ? normalized.slice(0, 160) : null
}

export function getEffectiveDraftValidation(draft = {}, overrides = {}) {
  const candidate = { ...draft, ...overrides }
  const result = validateVocabularyCandidate(candidate, { query: candidate.query || candidate.normalizedQuery || '' })
  const validation = result.validation || { status: PANDA_VALIDATION_STATUSES.INVALID_SCHEMA, errors: ['invalid_schema'] }

  return {
    accepted: Boolean(result.accepted),
    status: validation.status,
    errors: Array.isArray(validation.errors) ? validation.errors : [],
    warnings: Array.isArray(validation.warnings) ? validation.warnings : [],
    schemaValid: Boolean(validation.schemaValid),
    autoChecksPassed: Boolean(validation.autoChecksPassed),
    semanticReviewRequired: Boolean(validation.semanticReviewRequired),
    data: result.data || null,
  }
}

function normalizeDraftPayload({ rawQuery, normalizedQuery, result, validation, aiProvider, aiModel, requestedBy }) {
  const validationStatus = validation?.status || PANDA_VALIDATION_STATUSES.VALID
  return {
    query: String(rawQuery || '').trim(),
    normalizedQuery: normalizeVocabularyKey(normalizedQuery || rawQuery),
    hanzi: String(result?.hanzi || '').trim(),
    pinyin: String(result?.pinyin || '').trim(),
    meaningVi: String(result?.meaningVi || '').trim(),
    wordType: String(result?.wordType || result?.partOfSpeech || 'other').trim() || 'other',
    partOfSpeech: String(result?.partOfSpeech || result?.wordType || 'other').trim() || 'other',
    suggestedTopicId: String(result?.suggestedTopicId || 'other').trim() || 'other',
    suggestedLessonId: result?.suggestedLessonId ? String(result.suggestedLessonId).trim() : null,
    examples: normalizeDraftExamples(result?.examples),
    confidence: String(result?.confidence || 'medium').trim() || 'medium',
    reviewStatus: 'pending',
    requestedBy,
    createdBy: 'external_ai',
    aiProvider: normalizeDraftAiProvider(aiProvider),
    aiModel: normalizeDraftAiModel(aiModel),
    validationStatus,
    validationErrors: Array.isArray(validation?.errors) ? validation.errors : [],
    approvedBy: null,
    approvedAt: null,
    publishedLessonId: null,
    publishedVocabularyId: null,
  }
}

export async function findDraftByNormalizedQuery(normalizedQuery) {
  const normalized = normalizeVocabularyKey(normalizedQuery)
  if (!normalized) return null

  const db = await getDb()
  const deterministicSnap = await runTransaction(db, async (transaction) => transaction.get(draftRef(db, getVocabularyDraftId(normalized))))
  if (deterministicSnap.exists()) {
    const data = deterministicSnap.data()
    if (data.reviewStatus === 'pending') return { id: deterministicSnap.id, ...data }
  }

  const q = query(
    draftsRef(db),
    where('normalizedQuery', '==', normalized),
    where('reviewStatus', '==', 'pending'),
    orderBy('createdAt', 'desc'),
    limit(1),
  )

  const snap = await getDocs(q)
  if (snap.empty) return null
  const docSnap = snap.docs[0]
  return { id: docSnap.id, ...docSnap.data() }
}

export async function createVocabularyDraft({
  query: rawQuery,
  normalizedQuery,
  aiResult,
  geminiResult,
  validation,
  aiProvider = DEFAULT_AI_DRAFT_PROVIDER,
  aiModel = null,
  requestedBy,
}) {
  if (!requestedBy) throw new Error('requestedBy is required to create AI vocabulary draft.')

  const result = aiResult || geminiResult || {}
  const semanticValidation = validation || validateVocabularyCandidate(result, { query: rawQuery }).validation
  if (semanticValidation.status !== PANDA_VALIDATION_STATUSES.VALID) {
    const error = new Error('AI vocabulary draft failed semantic validation.')
    error.code = 'invalid_ai_vocabulary_draft'
    error.validation = semanticValidation
    throw error
  }

  const normalized = normalizeVocabularyKey(normalizedQuery || rawQuery)
  if (!normalized) throw new Error('normalizedQuery is required to create AI vocabulary draft.')

  const id = getVocabularyDraftId(normalized)
  const db = await getDb()
  const ref = draftRef(db, id)

  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref)
    if (existing.exists()) return { id: existing.id, ...existing.data() }

    const payload = {
      ...normalizeDraftPayload({ rawQuery, normalizedQuery: normalized, result, validation: semanticValidation, aiProvider, aiModel, requestedBy }),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    transaction.set(ref, payload)
    return { id, ...payload }
  })
}

export async function listPendingDrafts() {
  const db = await getDb()
  const q = query(
    draftsRef(db),
    where('reviewStatus', '==', 'pending'),
    orderBy('createdAt', 'desc'),
  )

  const snap = await getDocs(q)
  return snap.docs.map((d) => {
    const draft = { id: d.id, ...d.data() }
    return { ...draft, effectiveValidation: getEffectiveDraftValidation(draft) }
  })
}

function normalizeApprovalExamples(examples = []) {
  return Array.isArray(examples)
    ? examples.slice(0, 2).map((example) => ({
      hanzi: String(example.hanzi || example.zh || '').trim(),
      pinyin: String(example.pinyin || '').trim(),
      meaningVi: String(example.meaningVi || example.vi || '').trim(),
    })).filter((example) => example.hanzi && example.meaningVi)
    : []
}

function buildOfficialVocabularyPayload({ draft, overrides, lessonId, vocabularyId, normalizedKey }) {
  const base = { ...draft, ...(overrides || {}) }
  return {
    id: vocabularyId,
    lessonId,
    hanzi: String(base.hanzi || '').trim(),
    pinyin: String(base.pinyin || '').trim(),
    meaningVi: String(base.meaningVi || '').trim(),
    wordType: String(base.wordType || 'word').trim() || 'word',
    normalizedKey,
    sortOrder: Number(base.sortOrder || 0),
    examples: normalizeApprovalExamples(base.examples),
    imageSource: base.imageSource || { type: 'none', alt: String(base.meaningVi || base.hanzi || '').trim() },
    audioSource: base.audioSource || { type: 'browser_tts', text: String(base.hanzi || '').trim(), lang: 'zh-CN' },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }
}

function assertValidApprovalPayload(payload = {}) {
  const errors = []
  if (!payload.hanzi) errors.push('hanzi is required.')
  if (!payload.pinyin) errors.push('pinyin is required.')
  if (!payload.meaningVi) errors.push('meaningVi is required.')
  if (errors.length) {
    const error = new Error(errors.join(' '))
    error.code = 'invalid_approval_payload'
    throw error
  }
}

export async function approveDraftAndPublishVocabulary({ draftId, adminUid, lessonId, overrides = {} } = {}) {
  if (!draftId) throw new Error('Missing draft id.')
  if (!adminUid) throw new Error('Missing admin uid.')

  const db = await getDb()
  return runTransaction(db, async (transaction) => {
    const draftSnapshot = await transaction.get(draftRef(db, draftId))
    if (!draftSnapshot.exists()) {
      const error = new Error('Draft does not exist.')
      error.code = 'missing_draft'
      throw error
    }

    const draft = { id: draftSnapshot.id, ...draftSnapshot.data() }
    if (draft.reviewStatus === 'approved' && draft.publishedVocabularyId) {
      return { draft, vocabulary: { id: draft.publishedVocabularyId, lessonId: draft.publishedLessonId } }
    }
    if (draft.reviewStatus !== 'pending') {
      const error = new Error('Draft is not pending.')
      error.code = 'invalid_draft_state'
      throw error
    }
    const effectiveValidation = getEffectiveDraftValidation(draft, overrides)
    if (!effectiveValidation.accepted) {
      const error = new Error('Draft failed current semantic validation.')
      error.code = 'invalid_draft_validation'
      error.validation = effectiveValidation
      throw error
    }

    const targetLessonId = String(lessonId || overrides.lessonId || overrides.publishedLessonId || overrides.suggestedLessonId || draft.suggestedLessonId || '').trim()
    if (!targetLessonId) {
      const error = new Error('Missing target lesson id.')
      error.code = 'missing_target_lesson'
      throw error
    }

    const lessonSnapshot = await transaction.get(lessonRef(db, targetLessonId))
    if (!lessonSnapshot.exists()) {
      const error = new Error('Target lesson does not exist.')
      error.code = 'missing_lesson'
      throw error
    }
    const lesson = lessonSnapshot.data()
    if (lesson.status !== 'published') {
      const error = new Error('Target lesson must be published.')
      error.code = 'unpublished_lesson'
      throw error
    }

    const normalizedKey = normalizeVocabularyKey(overrides.normalizedKey || overrides.meaningVi || draft.normalizedQuery || draft.meaningVi || draft.hanzi)
    const vocabularyId = overrides.publishedVocabularyId || getOfficialVocabularyId(normalizedKey)
    const vocabRef = vocabularyRef(db, targetLessonId, vocabularyId)
    const existingVocabulary = await transaction.get(vocabRef)

    const vocabularyPayload = buildOfficialVocabularyPayload({
      draft,
      overrides,
      lessonId: targetLessonId,
      vocabularyId,
      normalizedKey,
    })
    assertValidApprovalPayload(vocabularyPayload)

    if (!existingVocabulary.exists()) transaction.set(vocabRef, vocabularyPayload)

    transaction.update(draftRef(db, draftId), {
      reviewStatus: 'approved',
      approvedBy: adminUid,
      approvedAt: serverTimestamp(),
      publishedLessonId: targetLessonId,
      targetLessonId,
      publishedVocabularyId: vocabularyId,
      validationStatus: PANDA_VALIDATION_STATUSES.VALID,
      updatedAt: serverTimestamp(),
      ...overrides,
    })

    return {
      draft: { ...draft, reviewStatus: 'approved', publishedLessonId: targetLessonId, publishedVocabularyId: vocabularyId },
      vocabulary: existingVocabulary.exists()
        ? { id: existingVocabulary.id, ...existingVocabulary.data() }
        : vocabularyPayload,
    }
  })
}

export async function approveDraft(draftId, adminUid, overrides = {}) {
  return approveDraftAndPublishVocabulary({
    draftId,
    adminUid,
    lessonId: overrides.publishedLessonId || overrides.lessonId || overrides.suggestedLessonId,
    overrides,
  })
}

export async function rejectDraft(draftId, { actorUid, reason = 'admin_rejected' } = {}) {
  if (!draftId) throw new Error('Missing draft id.')
  if (!actorUid) throw new Error('Missing rejection actor.')

  const db = await getDb()
  const ref = draftRef(db, draftId)
  const rejectionReason = String(reason || 'admin_rejected').trim().slice(0, 160) || 'admin_rejected'

  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref)
    if (!snapshot.exists()) throw new Error('Draft does not exist.')
    const data = snapshot.data()
    if (data.reviewStatus === 'rejected') return { id: draftId, ...data }
    if (!['pending', 'requires_review'].includes(data.reviewStatus)) {
      const error = new Error('Draft cannot be rejected from its current state.')
      error.code = 'invalid_draft_state'
      throw error
    }

    transaction.update(ref, {
      reviewStatus: 'rejected',
      rejectedBy: actorUid,
      rejectedAt: serverTimestamp(),
      rejectionReason,
      updatedAt: serverTimestamp(),
    })
    return { id: draftId, ...data, reviewStatus: 'rejected', rejectionReason }
  })
}

export const __test__ = {
  hashString,
  normalizeDraftExamples,
  normalizeApprovalExamples,
}
