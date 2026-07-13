import { normalizePandaText } from '../knowledge/panda-knowledge-index.js'
import { getPandaRuntimeEnvironment, normalizePandaIntent } from '../panda-contract.js'

const SESSION_GAP_KEY = '__hanyu_panda_gap_logged__'
const MAX_PREVIEW_LENGTH = 160

function getSessionStore() {
  if (typeof globalThis === 'undefined') return null
  return globalThis.sessionStorage || null
}

function clip(value = '', length = MAX_PREVIEW_LENGTH) {
  const text = String(value || '').trim()
  return text.length > length ? `${text.slice(0, length)}…` : text
}

function hashString(value = '') {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function buildKnowledgeGapKey({ intent = 'unknown', entities = {}, message = '' } = {}) {
  const terms = [
    ...(entities.chineseTerms || []),
    entities.topic || '',
    entities.vietnameseText || '',
    entities.translationText || '',
    message,
  ].filter(Boolean)
  const normalized = normalizePandaText(terms.join(' ')).slice(0, 100)
  return `${normalizePandaIntent(intent)}:${normalized}`
}

export function getKnowledgeGapId(normalizedKey = '', userId = '') {
  return 'gap_' + hashString(String(userId || '').trim() + ':' + normalizedKey)
}

export function buildKnowledgeGapPayload({ message, intent, entities = {}, userId = null, reason = null } = {}) {
  const normalizedKey = buildKnowledgeGapKey({ intent, entities, message })
  return {
    id: getKnowledgeGapId(normalizedKey, userId),
    normalizedKey,
    originalQuerySample: clip(message),
    intent: normalizePandaIntent(intent),
    status: 'open',
    occurrenceCount: 1,
    extractedTerms: (entities.chineseTerms || []).slice(0, 5),
    topic: entities.topic || null,
    reason: reason || null,
    uid: userId || null,
    sourceEnvironment: getPandaRuntimeEnvironment(),
  }
}

export function wasGapLoggedInSession(normalizedKey) {
  const store = getSessionStore()
  return Boolean(store?.getItem(`${SESSION_GAP_KEY}:${normalizedKey}`))
}

export function markGapLoggedInSession(normalizedKey) {
  const store = getSessionStore()
  if (store) store.setItem(`${SESSION_GAP_KEY}:${normalizedKey}`, '1')
}

function getFirestoreApi(adapter) {
  return adapter?.firestoreApi || {}
}

function getGapDoc(adapter, gapId) {
  const { doc } = getFirestoreApi(adapter)
  const collectionName = adapter?.collections?.knowledgeGaps || 'knowledgeGaps'
  if (!adapter?.db || typeof doc !== 'function' || !gapId) return null
  return doc(adapter.db, collectionName, gapId)
}

export async function logPandaKnowledgeGap({ message, intent, entities, userId, reason, adapter = null } = {}) {
  const payload = buildKnowledgeGapPayload({ message, intent, entities, userId, reason })
  if (!payload.normalizedKey || payload.normalizedKey.endsWith(':')) {
    return { ok: false, skippedRemote: true, reason: 'empty_gap_key', payload }
  }

  if (wasGapLoggedInSession(payload.normalizedKey)) {
    return { ok: true, skippedDuplicate: true, payload }
  }

  const { runTransaction, serverTimestamp } = getFirestoreApi(adapter)
  const gapRef = getGapDoc(adapter, payload.id)
  if (!gapRef || typeof runTransaction !== 'function' || typeof serverTimestamp !== 'function') {
    return { ok: false, skippedRemote: true, payload }
  }

  await runTransaction(adapter.db, async (transaction) => {
    const snapshot = await transaction.get(gapRef)
    const now = serverTimestamp()
    if (snapshot.exists()) {
      const existing = snapshot.data()
      transaction.update(gapRef, {
        occurrenceCount: Math.min(Number(existing.occurrenceCount || 0) + 1, 9999),
        lastSeenAt: now,
        updatedAt: now,
        originalQuerySample: existing.originalQuerySample || payload.originalQuerySample,
        sourceEnvironment: payload.sourceEnvironment,
      })
      return
    }

    transaction.set(gapRef, {
      ...payload,
      firstSeenAt: now,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
      resolvedBy: null,
      officialVocabularyId: null,
    })
  })

  markGapLoggedInSession(payload.normalizedKey)
  return { ok: true, skippedRemote: false, gapId: payload.id, payload }
}

export const __test__ = {
  hashString,
}
