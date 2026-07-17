import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'

import { firestoreDb } from '../firebase/firebase-app'
import {
  formatAdminDateTimeMeta,
  getNotificationMessage,
  getNotificationTitle,
} from '../../constants/admin-labels'
import {
  NOTIFICATION_ROLE_SCOPES,
  createNotificationEventId,
} from './notification-events'

export {
  LEARNER_NOTIFICATION_TYPES,
  NOTIFICATION_ROLE_SCOPES,
  createNotificationEventId,
  createQuizProgressNotificationEvents,
} from './notification-events'

const notificationsCollectionName = 'notifications'
const NOTIFICATION_BATCH_SIZE = 400

function getNotificationsCollectionRef() {
  return collection(firestoreDb, notificationsCollectionName)
}

function getNotificationRef(notificationId) {
  return doc(firestoreDb, notificationsCollectionName, notificationId)
}

function toIsoString(value) {
  if (!value) return null
  if (typeof value.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return value
  return null
}

function normalizeSource(source = {}) {
  return {
    module: source.module || 'system',
    entityType: source.entityType || null,
    entityId: source.entityId || null,
  }
}

function normalizeNotificationSnapshot(snapshot) {
  const data = snapshot.data() || {}
  const recipientUserId = data.recipientUserId || data.userId || ''

  const notification = {
    ...data,
    id: data.id || snapshot.id,
    recipientUserId,
    userId: recipientUserId,
    roleScope: data.roleScope || NOTIFICATION_ROLE_SCOPES.USER,
    type: data.type || 'system',
    title: data.title || '',
    message: data.message || '',
    targetRoute: data.targetRoute || null,
    isRead: Boolean(data.isRead),
    isDeleted: Boolean(data.isDeleted),
    createdAt: toIsoString(data.createdAt),
    readAt: toIsoString(data.readAt),
    deletedAt: toIsoString(data.deletedAt),
    updatedAt: toIsoString(data.updatedAt),
    entityTitle: data.entityTitle || data.topicTitle || data.lessonTitle || data.imageTitle || '',
    entityType: data.entityType || data.source?.entityType || null,
    entityId: data.entityId || data.source?.entityId || null,
    eventKey: data.eventKey || null,
    recipientUid: data.recipientUid || recipientUserId,
    source: normalizeSource(data.source),
  }

  return {
    ...notification,
    displayTitle: getNotificationTitle(notification),
    displayMessage: getNotificationMessage(notification),
    displayTime: formatAdminDateTimeMeta(notification.createdAt),
  }
}

function sortByCreatedAtDesc(items) {
  return [...items].sort((left, right) => (right.createdAt || '').localeCompare(left.createdAt || ''))
}

function uniqueById(items) {
  const byId = new Map()
  for (const item of items) byId.set(item.id, item)
  return Array.from(byId.values())
}

function chunkItems(items, chunkSize = NOTIFICATION_BATCH_SIZE) {
  const chunks = []
  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize))
  }
  return chunks
}

function createNotificationServiceError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function createNotificationsQuery(fieldName, uid) {
  const constraints = [
    where(fieldName, '==', uid),
    where('isDeleted', '==', false),
  ]

  if (fieldName === 'userId') {
    constraints.push(where('recipientUserId', '==', null))
  }

  return query(
    getNotificationsCollectionRef(),
    ...constraints,
  )
}

async function getNotificationsByField(fieldName, uid) {
  const snapshot = await getDocs(createNotificationsQuery(fieldName, uid))
  return snapshot.docs.map(normalizeNotificationSnapshot)
}

function createNotificationListResult({
  recipientRows = [],
  legacyRows = [],
  roleScope = null,
  unreadOnly = false,
  limitCount = 20,
} = {}) {
  const allNotifications = sortByCreatedAtDesc(uniqueById([
    ...recipientRows,
    ...legacyRows,
  ]))
    .filter((notification) => !notification.isDeleted)
    .filter((notification) => !roleScope || notification.roleScope === roleScope)

  const unreadCount = allNotifications.filter((notification) => !notification.isRead).length
  const visibleNotifications = unreadOnly
    ? allNotifications.filter((notification) => !notification.isRead)
    : allNotifications

  return {
    notifications: limitCount
      ? visibleNotifications.slice(0, limitCount)
      : visibleNotifications,
    unreadCount,
  }
}

export async function listMyNotifications({
  uid,
  limitCount = 20,
  unreadOnly = false,
  roleScope = null,
} = {}) {
  if (!uid) return []

  const [recipientRows, legacyRows] = await Promise.all([
    getNotificationsByField('recipientUserId', uid),
    getNotificationsByField('userId', uid),
  ])

  return createNotificationListResult({
    recipientRows,
    legacyRows,
    roleScope,
    unreadOnly,
    limitCount,
  }).notifications
}

/**
 * Subscribe to learner/admin notifications in real time.
 *
 * Two listeners are required because old records used `userId` while current
 * records use `recipientUserId`. Results are merged and de-duplicated before
 * being delivered to the store. The callback receives the complete unread
 * count even when the visible list is limited.
 */
export function subscribeToMyNotifications({
  uid,
  roleScope = null,
  limitCount = 30,
  onData,
  onError,
} = {}) {
  if (!uid) {
    onData?.({ notifications: [], unreadCount: 0 })
    return () => {}
  }

  const rowsByField = new Map([
    ['recipientUserId', []],
    ['userId', []],
  ])
  const readyFields = new Set()
  let closed = false
  let errorDelivered = false

  const publish = () => {
    if (closed || readyFields.size < rowsByField.size) return

    onData?.(createNotificationListResult({
      recipientRows: rowsByField.get('recipientUserId'),
      legacyRows: rowsByField.get('userId'),
      roleScope,
      unreadOnly: false,
      limitCount,
    }))
  }

  const handleError = (error) => {
    if (closed || errorDelivered) return
    errorDelivered = true
    onError?.(error)
  }

  const unsubscribers = [...rowsByField.keys()].map((fieldName) => onSnapshot(
    createNotificationsQuery(fieldName, uid),
    (snapshot) => {
      if (closed) return
      rowsByField.set(fieldName, snapshot.docs.map(normalizeNotificationSnapshot))
      readyFields.add(fieldName)
      publish()
    },
    handleError,
  ))

  return () => {
    if (closed) return
    closed = true
    for (const unsubscribe of unsubscribers) unsubscribe?.()
  }
}

export async function getMyUnreadNotificationCount({ uid, roleScope = null } = {}) {
  const notifications = await listMyNotifications({
    uid,
    roleScope,
    unreadOnly: true,
    limitCount: 0,
  })
  return notifications.length
}

/**
 * FIX NOTIFICATION MUTATION ACCESS:
 * Read exactly one document before a mutation instead of re-querying the
 * complete notification collection. Firestore Rules remain the final
 * authorization layer; this check only gives the UI a deterministic error.
 */
async function assertCanAccessNotification({ uid, notificationId, roleScope = null }) {
  if (!uid || !notificationId) {
    throw createNotificationServiceError(
      'notification_missing_context',
      'Missing notification owner or id.',
    )
  }

  const snapshot = await getDoc(getNotificationRef(notificationId))
  if (!snapshot.exists()) {
    throw createNotificationServiceError(
      'notification_not_found',
      'Không tìm thấy thông báo này.',
    )
  }

  const notification = normalizeNotificationSnapshot(snapshot)
  const sameRecipient = notification.recipientUserId === uid
  const sameScope = !roleScope || notification.roleScope === roleScope

  if (!sameRecipient || !sameScope || notification.isDeleted) {
    throw createNotificationServiceError(
      'notification_access_denied',
      'Không có quyền thao tác thông báo này.',
    )
  }

  return notification
}

async function updateNotificationAsRead(notificationId) {
  await updateDoc(getNotificationRef(notificationId), {
    isRead: true,
    readAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { id: notificationId, isRead: true }
}

async function updateNotificationAsDeleted(notificationId) {
  await updateDoc(getNotificationRef(notificationId), {
    isDeleted: true,
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { id: notificationId, isDeleted: true }
}

export async function markNotificationAsRead({ uid, notificationId, roleScope = null }) {
  await assertCanAccessNotification({ uid, notificationId, roleScope })
  return updateNotificationAsRead(notificationId)
}

/**
 * FIX NOTIFICATION MARK-ALL CONSISTENCY:
 * Use Firestore batches instead of Promise.all. A normal notification list is
 * committed atomically; very large lists are committed in safe chunks below
 * Firestore's 500-write batch limit.
 */
export async function markAllNotificationsAsRead({ uid, roleScope = null } = {}) {
  const notifications = await listMyNotifications({
    uid,
    roleScope,
    unreadOnly: true,
    limitCount: 0,
  })

  for (const chunk of chunkItems(notifications)) {
    const batch = writeBatch(firestoreDb)

    for (const notification of chunk) {
      batch.update(getNotificationRef(notification.id), {
        isRead: true,
        readAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }

    await batch.commit()
  }

  return notifications.length
}

export async function softDeleteNotification({ uid, notificationId, roleScope = null }) {
  await assertCanAccessNotification({ uid, notificationId, roleScope })
  return updateNotificationAsDeleted(notificationId)
}

function buildNotificationPayload(data, roleScope) {
  const recipientUserId = data.recipientUserId || data.userId
  if (!recipientUserId) throw new Error('Missing notification recipient.')

  const source = normalizeSource(data.source)
  const eventKey = data.eventKey || null
  const notificationId = data.id || (eventKey ? createNotificationEventId(eventKey) : null)
  const notificationRef = notificationId
    ? getNotificationRef(notificationId)
    : doc(getNotificationsCollectionRef())

  return {
    ref: notificationRef,
    data: {
      id: notificationRef.id,
      recipientUserId,
      userId: recipientUserId,
      recipientUid: recipientUserId,
      roleScope,
      type: data.type || 'system',
      title: data.title || 'Thông báo',
      message: data.message || '',
      entityTitle: data.entityTitle || data.topicTitle || data.lessonTitle || data.imageTitle || data.titleVi || null,
      entityType: data.entityType || source.entityType || null,
      entityId: data.entityId || source.entityId || null,
      eventKey,
      targetRoute: data.targetRoute || null,
      isRead: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      readAt: null,
      deletedAt: null,
      source,
    },
  }
}

export function writeNotificationEventInTransaction(transaction, data) {
  const payload = buildNotificationPayload(
    data,
    data.roleScope || NOTIFICATION_ROLE_SCOPES.USER,
  )
  transaction.set(payload.ref, payload.data)
  return normalizeNotificationSnapshot({
    id: payload.ref.id,
    data: () => payload.data,
  })
}

async function createNotification(data, roleScope) {
  const payload = buildNotificationPayload(data, roleScope)
  await setDoc(payload.ref, payload.data)
  return normalizeNotificationSnapshot({
    id: payload.ref.id,
    data: () => payload.data,
  })
}

export function createUserNotification(data) {
  return createNotification(data, NOTIFICATION_ROLE_SCOPES.USER)
}

export function createAdminNotification(data) {
  return createNotification(data, NOTIFICATION_ROLE_SCOPES.ADMIN)
}

export function createSystemNotification(data) {
  return createNotification(data, data.roleScope || NOTIFICATION_ROLE_SCOPES.USER)
}

const notificationOperationMessages = Object.freeze({
  load: 'Không tải được thông báo. Vui lòng thử lại.',
  count: 'Không cập nhật được số thông báo chưa đọc.',
  read: 'Chưa đánh dấu được thông báo. Vui lòng thử lại.',
  markAll: 'Chưa đánh dấu tất cả thông báo. Vui lòng thử lại.',
  delete: 'Chưa xóa được thông báo. Vui lòng thử lại.',
  create: 'Không tạo được thông báo. Vui lòng thử lại.',
  generic: 'Không thể xử lý thông báo lúc này.',
})

/**
 * FIX NOTIFICATION ERROR CONTEXT:
 * Map a Firestore/service error to the operation the user actually performed.
 * A failed read/delete must never be mislabeled as a list-loading failure.
 */
export function normalizeNotificationError(error, operation = 'generic') {
  if (error?.code === 'notification_not_found') {
    return 'Không tìm thấy thông báo này.'
  }

  if (error?.code === 'notification_access_denied') {
    return 'Bạn không có quyền thao tác thông báo này.'
  }

  return notificationOperationMessages[operation]
    || notificationOperationMessages.generic
}
