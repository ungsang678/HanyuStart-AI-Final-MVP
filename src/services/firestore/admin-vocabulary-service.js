import { deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'

import { COLLECTIONS } from './firestore-paths'
import { normalizeVocabularySnapshot } from './learning-normalizers'
import {
  assertValidPayload,
  cleanString,
  createBrowserTtsAudioSource,
  createTimestamps,
  normalizeAdminError,
  normalizeImageSourceForWrite,
  sortBySortOrder,
  toNumber,
  updateTimestamp,
} from './admin-content-utils'
import {
  adminRecalculateLessonCounts,
  getAdminLessonSubcollectionRef,
} from './admin-lesson-service'

function getVocabularyRef(lessonId, vocabId) {
  return doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.VOCABULARIES), vocabId)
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

function vocabularyPayloadForWrite(lessonId, payload, mode = 'create') {
  const hanzi = cleanString(payload.hanzi)
  return {
    lessonId,
    hanzi,
    pinyin: cleanString(payload.pinyin),
    meaningVi: cleanString(payload.meaningVi),
    wordType: cleanString(payload.wordType) || 'word',
    sortOrder: toNumber(payload.sortOrder),
    examples: normalizeExamples(payload.examples),
    imageSource: normalizeImageSourceForWrite(payload.imageSource, payload.meaningVi || hanzi),
    audioSource: payload.audioSource || createBrowserTtsAudioSource(hanzi),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validateVocabularyPayload(payload = {}) {
  const errors = []
  if (!cleanString(payload.hanzi)) errors.push('hanzi is required.')
  if (!cleanString(payload.pinyin)) errors.push('pinyin is required.')
  if (!cleanString(payload.meaningVi)) errors.push('meaningVi is required.')
  return { valid: errors.length === 0, errors }
}

export async function adminListVocabularies(lessonId) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.VOCABULARIES))
  return sortBySortOrder(snapshot.docs.map(normalizeVocabularySnapshot))
}

export async function adminGetVocabulary(lessonId, vocabId) {
  const snapshot = await getDoc(getVocabularyRef(lessonId, vocabId))
  return snapshot.exists() ? normalizeVocabularySnapshot(snapshot) : null
}

export async function adminCreateVocabulary(lessonId, payload) {
  const validation = validateVocabularyPayload(payload)
  assertValidPayload(validation.errors, 'Vocabulary chua hop le.')
  const ref = doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.VOCABULARIES))
  await setDoc(ref, {
    id: ref.id,
    ...vocabularyPayloadForWrite(lessonId, payload, 'create'),
  })
  await adminRecalculateLessonCounts(lessonId)
  return adminGetVocabulary(lessonId, ref.id)
}

export async function adminUpdateVocabulary(lessonId, vocabId, payload) {
  const validation = validateVocabularyPayload(payload)
  assertValidPayload(validation.errors, 'Vocabulary chua hop le.')
  await updateDoc(getVocabularyRef(lessonId, vocabId), vocabularyPayloadForWrite(lessonId, payload, 'update'))
  await adminRecalculateLessonCounts(lessonId)
  return adminGetVocabulary(lessonId, vocabId)
}

export async function adminDeleteVocabulary(lessonId, vocabId) {
  await deleteDoc(getVocabularyRef(lessonId, vocabId))
  await adminRecalculateLessonCounts(lessonId)
  return { id: vocabId, deleted: true }
}

export async function adminReorderVocabularies(lessonId, orders) {
  await Promise.all(orders.map((item) => updateDoc(getVocabularyRef(lessonId, item.id), {
    sortOrder: toNumber(item.sortOrder),
    ...updateTimestamp(),
  })))
  return adminListVocabularies(lessonId)
}

export function normalizeAdminVocabularyError(error) {
  return normalizeAdminError(error, 'Khong the xu ly tu vung luc nay.')
}
