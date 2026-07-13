import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'

import { LEARNING_LEVELS, LEARNING_STATUSES } from '../../constants/learning'
import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import { normalizeTopicSnapshot } from './learning-normalizers'
import {
  assertValidPayload,
  cleanString,
  CONTENT_STATUS_VALUES,
  createSlug,
  createTimestamps,
  normalizeAdminError,
  normalizeImageSourceForWrite,
  sortBySortOrder,
  toNumber,
  updateTimestamp,
} from './admin-content-utils'

function getTopicsCollectionRef() {
  return collection(firestoreDb, COLLECTIONS.TOPICS)
}

function getTopicRef(topicId) {
  return doc(firestoreDb, COLLECTIONS.TOPICS, topicId)
}

async function createUniqueTopicId(slug) {
  const baseId = `topic-${slug}`
  const existing = await getDoc(getTopicRef(baseId))
  return existing.exists() ? `${baseId}-${Date.now()}` : baseId
}

function topicPayloadForWrite(payload, mode = 'create') {
  const titleVi = cleanString(payload.titleVi || payload.label)
  const slug = createSlug(payload.slug || titleVi, 'topic')
  const status = CONTENT_STATUS_VALUES.includes(payload.status) ? payload.status : LEARNING_STATUSES.DRAFT

  return {
    slug,
    titleVi,
    titleHanzi: cleanString(payload.titleHanzi),
    pinyin: cleanString(payload.pinyin),
    descriptionVi: cleanString(payload.descriptionVi),
    level: cleanString(payload.level) || LEARNING_LEVELS.BEGINNER,
    status,
    sortOrder: toNumber(payload.sortOrder),
    iconSource: normalizeImageSourceForWrite(payload.iconSource, titleVi),
    lessonCount: toNumber(payload.lessonCount),
    ...(mode === 'create' ? createTimestamps() : updateTimestamp()),
  }
}

export function validateTopicPayload(payload = {}) {
  const errors = []
  if (!cleanString(payload.titleVi || payload.label)) errors.push('titleVi is required.')
  if (payload.status && !CONTENT_STATUS_VALUES.includes(payload.status)) errors.push('status is invalid.')
  return {
    valid: errors.length === 0,
    errors,
  }
}

export async function adminListTopics({ includeArchived = true } = {}) {
  try {
    const snapshot = await getDocs(getTopicsCollectionRef())
    const topics = snapshot.docs
      .map(normalizeTopicSnapshot)
      .filter((topic) => includeArchived || topic.status !== LEARNING_STATUSES.ARCHIVED)
    return sortBySortOrder(topics)
  } catch (error) {
    throw new Error(normalizeAdminTopicError(error))
  }
}

export async function adminGetTopic(topicId) {
  if (!topicId) return null

  try {
    const snapshot = await getDoc(getTopicRef(topicId))
    return snapshot.exists() ? normalizeTopicSnapshot(snapshot) : null
  } catch (error) {
    throw new Error(normalizeAdminTopicError(error))
  }
}

export async function adminCreateTopic(payload) {
  const validation = validateTopicPayload(payload)
  assertValidPayload(validation.errors, 'Topic chua hop le.')

  try {
    const writePayload = topicPayloadForWrite(payload, 'create')
    const topicId = payload.id || await createUniqueTopicId(writePayload.slug)
    await setDoc(getTopicRef(topicId), {
      id: topicId,
      ...writePayload,
    })
    return adminGetTopic(topicId)
  } catch (error) {
    throw new Error(normalizeAdminTopicError(error))
  }
}

export async function adminUpdateTopic(topicId, payload) {
  if (!topicId) throw new Error('Missing topic id.')
  const validation = validateTopicPayload({ ...payload, titleVi: payload.titleVi || payload.label })
  assertValidPayload(validation.errors, 'Topic chua hop le.')

  try {
    await updateDoc(getTopicRef(topicId), topicPayloadForWrite(payload, 'update'))
    return adminGetTopic(topicId)
  } catch (error) {
    throw new Error(normalizeAdminTopicError(error))
  }
}

export async function adminArchiveTopic(topicId) {
  await updateDoc(getTopicRef(topicId), {
    status: LEARNING_STATUSES.ARCHIVED,
    archivedAt: serverTimestamp(),
    ...updateTimestamp(),
  })
  return adminGetTopic(topicId)
}

export async function adminUnarchiveTopic(topicId) {
  await updateDoc(getTopicRef(topicId), {
    status: LEARNING_STATUSES.DRAFT,
    archivedAt: null,
    ...updateTimestamp(),
  })
  return adminGetTopic(topicId)
}

export async function adminPublishTopic(topicId) {
  await updateDoc(getTopicRef(topicId), {
    status: LEARNING_STATUSES.PUBLISHED,
    publishedAt: serverTimestamp(),
    ...updateTimestamp(),
  })
  return adminGetTopic(topicId)
}

export async function adminUnpublishTopic(topicId) {
  await updateDoc(getTopicRef(topicId), {
    status: LEARNING_STATUSES.DRAFT,
    ...updateTimestamp(),
  })
  return adminGetTopic(topicId)
}

export async function adminReorderTopics(topicOrders) {
  if (!Array.isArray(topicOrders)) throw new Error('topicOrders must be an array.')
  await Promise.all(topicOrders.map((item) => updateDoc(getTopicRef(item.id), {
    sortOrder: toNumber(item.sortOrder),
    ...updateTimestamp(),
  })))
  return adminListTopics()
}

export function normalizeAdminTopicError(error) {
  return normalizeAdminError(error, 'Khong the xu ly topic luc nay.')
}
