import { deleteDoc, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore'

import { COLLECTIONS } from './firestore-paths'
import { normalizeDialogueSnapshot } from './learning-normalizers'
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

function getDialogueRef(lessonId, dialogueId) {
  return doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.DIALOGUES), dialogueId)
}

function dialoguePayloadForWrite(lessonId, payload, mode = 'create') {
  const lineHanzi = cleanString(payload.lineHanzi)
  return {
    lessonId,
    speaker: cleanString(payload.speaker) || 'A',
    speakerLabelVi: cleanString(payload.speakerLabelVi || payload.speaker) || 'A',
    lineHanzi,
    linePinyin: cleanString(payload.linePinyin),
    lineMeaningVi: cleanString(payload.lineMeaningVi),
    sortOrder: toNumber(payload.sortOrder),
    audioSource: payload.audioSource || createBrowserTtsAudioSource(lineHanzi),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validateDialoguePayload(payload = {}) {
  const errors = []
  if (!cleanString(payload.speaker)) errors.push('speaker is required.')
  if (!cleanString(payload.lineHanzi)) errors.push('lineHanzi is required.')
  if (!cleanString(payload.linePinyin)) errors.push('linePinyin is required.')
  if (!cleanString(payload.lineMeaningVi)) errors.push('lineMeaningVi is required.')
  return { valid: errors.length === 0, errors }
}

export async function adminListDialogues(lessonId) {
  const snapshot = await getDocs(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.DIALOGUES))
  return sortBySortOrder(snapshot.docs.map(normalizeDialogueSnapshot))
}

export async function adminCreateDialogue(lessonId, payload) {
  const validation = validateDialoguePayload(payload)
  assertValidPayload(validation.errors, 'Dialogue chua hop le.')
  const ref = doc(getAdminLessonSubcollectionRef(lessonId, COLLECTIONS.DIALOGUES))
  await setDoc(ref, {
    id: ref.id,
    ...dialoguePayloadForWrite(lessonId, payload, 'create'),
  })
  await adminRecalculateLessonCounts(lessonId)
  return { id: ref.id }
}

export async function adminUpdateDialogue(lessonId, dialogueId, payload) {
  const validation = validateDialoguePayload(payload)
  assertValidPayload(validation.errors, 'Dialogue chua hop le.')
  await updateDoc(getDialogueRef(lessonId, dialogueId), dialoguePayloadForWrite(lessonId, payload, 'update'))
  await adminRecalculateLessonCounts(lessonId)
  return { id: dialogueId }
}

export async function adminDeleteDialogue(lessonId, dialogueId) {
  await deleteDoc(getDialogueRef(lessonId, dialogueId))
  await adminRecalculateLessonCounts(lessonId)
  return { id: dialogueId, deleted: true }
}

export async function adminReorderDialogues(lessonId, orders) {
  await Promise.all(orders.map((item) => updateDoc(getDialogueRef(lessonId, item.id), {
    sortOrder: toNumber(item.sortOrder),
    ...updateTimestamp(),
  })))
  return adminListDialogues(lessonId)
}
