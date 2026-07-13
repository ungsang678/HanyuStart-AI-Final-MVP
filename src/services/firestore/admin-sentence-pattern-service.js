import { deleteDoc, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore'

import { COLLECTIONS } from './firestore-paths'
import { normalizeSentencePatternSnapshot } from './learning-normalizers'
import {
  assertValidPayload,
  cleanString,
  createBrowserTtsAudioSource,
  createTimestamps,
  sortBySortOrder,
  toNumber,
  updateTimestamp,
} from './admin-content-utils'
import {
  adminRecalculateLessonCounts,
  getAdminLessonSubcollectionRef,
} from './admin-lesson-service'

function getPatternRef(lessonId, patternId) {
  return doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.SENTENCE_PATTERNS), patternId)
}

function normalizeExamples(value) {
  if (!Array.isArray(value)) return []
  return value
    .map((example) => ({
      hanzi: cleanString(example.hanzi),
      pinyin: cleanString(example.pinyin),
      meaningVi: cleanString(example.meaningVi),
    }))
    .filter((example) => example.hanzi || example.pinyin || example.meaningVi)
}

function patternPayloadForWrite(lessonId, payload, mode = 'create') {
  const patternHanzi = cleanString(payload.patternHanzi)
  return {
    lessonId,
    patternHanzi,
    patternPinyin: cleanString(payload.patternPinyin),
    meaningVi: cleanString(payload.meaningVi),
    explanationVi: cleanString(payload.explanationVi),
    sortOrder: toNumber(payload.sortOrder),
    examples: normalizeExamples(payload.examples),
    audioSource: payload.audioSource || createBrowserTtsAudioSource(patternHanzi),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validateSentencePatternPayload(payload = {}) {
  const errors = []
  if (!cleanString(payload.patternHanzi)) errors.push('patternHanzi is required.')
  if (!cleanString(payload.patternPinyin)) errors.push('patternPinyin is required.')
  if (!cleanString(payload.meaningVi)) errors.push('meaningVi is required.')
  return { valid: errors.length === 0, errors }
}

export async function adminListSentencePatterns(lessonId) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.SENTENCE_PATTERNS))
  return sortBySortOrder(snapshot.docs.map(normalizeSentencePatternSnapshot))
}

export async function adminCreateSentencePattern(lessonId, payload) {
  const validation = validateSentencePatternPayload(payload)
  assertValidPayload(validation.errors, 'Pattern chua hop le.')
  const ref = doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.SENTENCE_PATTERNS))
  await setDoc(ref, {
    id: ref.id,
    ...patternPayloadForWrite(lessonId, payload, 'create'),
  })
  await adminRecalculateLessonCounts(lessonId)
  return { id: ref.id }
}

export async function adminUpdateSentencePattern(lessonId, patternId, payload) {
  const validation = validateSentencePatternPayload(payload)
  assertValidPayload(validation.errors, 'Pattern chua hop le.')
  await updateDoc(getPatternRef(lessonId, patternId), patternPayloadForWrite(lessonId, payload, 'update'))
  await adminRecalculateLessonCounts(lessonId)
  return { id: patternId }
}

export async function adminDeleteSentencePattern(lessonId, patternId) {
  await deleteDoc(getPatternRef(lessonId, patternId))
  await adminRecalculateLessonCounts(lessonId)
  return { id: patternId, deleted: true }
}

export async function adminReorderSentencePatterns(lessonId, orders) {
  await Promise.all(orders.map((item) => updateDoc(getPatternRef(lessonId, item.id), {
    sortOrder: toNumber(item.sortOrder),
    ...updateTimestamp(),
  })))
  return adminListSentencePatterns(lessonId)
}
