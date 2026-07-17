import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

import { LEARNING_LEVELS, LEARNING_STATUSES } from '../../constants/learning'
import { firestoreDb } from '../firebase/firebase-app'
import {
  buildTopicDeleteInspection,
  deleteInspectionMessage,
} from './admin-topic-lesson-lifecycle'
import { COLLECTIONS } from './firestore-paths'
import { getTopicDeleteImageDependencies } from './image-usage-service'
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

function getLessonsCollectionRef() {
  return collection(firestoreDb, COLLECTIONS.LESSONS)
}

function getTopicRef(topicId) {
  return doc(firestoreDb, COLLECTIONS.TOPICS, topicId)
}

function createTopicLifecycleError(code, message, inspection = null) {
  const error = new Error(message)
  error.name = 'AdminTopicLifecycleError'
  error.code = code
  error.inspection = inspection
  error.isAdminTopicLifecycleError = true
  return error
}

function throwNormalizedTopicError(error) {
  if (error?.isAdminTopicLifecycleError) throw error

  const normalized = new Error(normalizeAdminTopicError(error))
  normalized.code = error?.code || 'admin_topic_operation_failed'
  normalized.cause = error
  throw normalized
}

async function createUniqueTopicId(slug) {
  const baseId = `topic-${slug}`
  const existing = await getDoc(getTopicRef(baseId))
  return existing.exists() ? `${baseId}-${Date.now()}` : baseId
}

function topicPayloadForWrite(payload, mode = 'create') {
  const titleVi = cleanString(payload.titleVi || payload.label)
  const slug = createSlug(payload.slug || titleVi, 'topic')
  const status = CONTENT_STATUS_VALUES.includes(payload.status)
    ? payload.status
    : LEARNING_STATUSES.DRAFT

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
    throwNormalizedTopicError(error)
  }
}

export async function adminGetTopic(topicId) {
  if (!topicId) return null

  try {
    const snapshot = await getDoc(getTopicRef(topicId))
    return snapshot.exists() ? normalizeTopicSnapshot(snapshot) : null
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminCreateTopic(payload) {
  const validation = validateTopicPayload(payload)
  assertValidPayload(validation.errors, 'Topic chưa hợp lệ.')

  try {
    const writePayload = topicPayloadForWrite(payload, 'create')
    const topicId = payload.id || await createUniqueTopicId(writePayload.slug)
    await setDoc(getTopicRef(topicId), {
      id: topicId,
      ...writePayload,
    })
    return adminGetTopic(topicId)
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminUpdateTopic(topicId, payload) {
  if (!topicId) throw new Error('Missing topic id.')
  const validation = validateTopicPayload({
    ...payload,
    titleVi: payload.titleVi || payload.label,
  })
  assertValidPayload(validation.errors, 'Topic chưa hợp lệ.')

  try {
    await updateDoc(getTopicRef(topicId), topicPayloadForWrite(payload, 'update'))
    return adminGetTopic(topicId)
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminArchiveTopic(topicId) {
  try {
    await updateDoc(getTopicRef(topicId), {
      status: LEARNING_STATUSES.ARCHIVED,
      archivedAt: serverTimestamp(),
      ...updateTimestamp(),
    })
    return adminGetTopic(topicId)
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminUnarchiveTopic(topicId) {
  try {
    await updateDoc(getTopicRef(topicId), {
      status: LEARNING_STATUSES.DRAFT,
      archivedAt: null,
      ...updateTimestamp(),
    })
    return adminGetTopic(topicId)
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminPublishTopic(topicId) {
  try {
    await updateDoc(getTopicRef(topicId), {
      status: LEARNING_STATUSES.PUBLISHED,
      publishedAt: serverTimestamp(),
      archivedAt: null,
      ...updateTimestamp(),
    })
    return adminGetTopic(topicId)
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminUnpublishTopic(topicId) {
  try {
    await updateDoc(getTopicRef(topicId), {
      status: LEARNING_STATUSES.DRAFT,
      ...updateTimestamp(),
    })
    return adminGetTopic(topicId)
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

/**
 * FIX P0 - safe topic hard-delete:
 * Dùng aggregate count thay vì tải toàn bộ lesson document. Ảnh runtime được
 * kiểm tra riêng để admin gỡ reference trước, tránh ảnh mồ côi sau khi xóa.
 */
export async function adminRecalculateTopicLessonCount(topicId) {
  if (!topicId) return 0

  try {
    const lessonCountSnapshot = await getCountFromServer(query(
      getLessonsCollectionRef(),
      where('topicId', '==', topicId),
    ))
    const lessonCount = lessonCountSnapshot.data().count

    await updateDoc(getTopicRef(topicId), {
      lessonCount,
      ...updateTimestamp(),
    })

    return lessonCount
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminGetTopicDeleteInspection(topicId) {
  if (!topicId) {
    return buildTopicDeleteInspection({ topic: null })
  }

  try {
    const topic = await adminGetTopic(topicId)
    if (!topic) return buildTopicDeleteInspection({ topic: null })

    const lessonCountSnapshot = await getCountFromServer(query(
      getLessonsCollectionRef(),
      where('topicId', '==', topicId),
    ))

    return buildTopicDeleteInspection({
      topic,
      lessonCount: lessonCountSnapshot.data().count,
      imageDependencies: getTopicDeleteImageDependencies(topic),
    })
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminDeleteTopic(topicId) {
  if (!topicId) throw createTopicLifecycleError(
    'missing_topic_id',
    'Thiếu mã chủ đề cần xóa.',
  )

  try {
    const inspection = await adminGetTopicDeleteInspection(topicId)

    if (!inspection.canDelete) {
      throw createTopicLifecycleError(
        inspection.blockers[0]?.code || 'topic_delete_blocked',
        deleteInspectionMessage(inspection, 'Không thể xóa chủ đề này.'),
        inspection,
      )
    }

    await deleteDoc(getTopicRef(topicId))

    return {
      id: topicId,
      deleted: true,
      inspection,
    }
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export async function adminReorderTopics(topicOrders) {
  if (!Array.isArray(topicOrders)) throw new Error('topicOrders must be an array.')

  try {
    await Promise.all(topicOrders.map((item) => updateDoc(getTopicRef(item.id), {
      sortOrder: toNumber(item.sortOrder),
      ...updateTimestamp(),
    })))
    return adminListTopics()
  } catch (error) {
    throwNormalizedTopicError(error)
  }
}

export function normalizeAdminTopicError(error) {
  return normalizeAdminError(error, 'Không thể xử lý chủ đề lúc này.')
}
