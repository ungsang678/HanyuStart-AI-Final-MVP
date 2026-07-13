import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

import { firestoreDb } from '../firebase/firebase-app'
import {
  formatAdminDateTimeMeta,
  getNotificationMessage,
  getNotificationTitle,
} from '../../constants/admin-labels'

const notificationsCollectionName = 'notifications'

export const NOTIFICATION_ROLE_SCOPES = {
  USER: 'user',
  ADMIN: 'admin',
}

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
    entityTitle: data.entityTitle || data.topicTitle || data.lessonTitle || data.imageTitle || '',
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

async function getNotificationsByField(fieldName, uid) {
  const notificationsQuery = query(
    getNotificationsCollectionRef(),
    where(fieldName, '==', uid),
  )
  const snapshot = await getDocs(notificationsQuery)
  return snapshot.docs.map(normalizeNotificationSnapshot)
}

export async function listMyNotifications({
  uid,
  limitCount = 20,
  unreadOnly = false,
  roleScope = null,
} = {}) {
  if (!uid) return []

  try {
    const [recipientRows, legacyRows] = await Promise.all([
      getNotificationsByField('recipientUserId', uid),
      getNotificationsByField('userId', uid),
    ])

    const filtered = sortByCreatedAtDesc(uniqueById([...recipientRows, ...legacyRows]))
      .filter((notification) => !notification.isDeleted)
      .filter((notification) => !roleScope || notification.roleScope === roleScope)
      .filter((notification) => !unreadOnly || !notification.isRead)

    return limitCount ? filtered.slice(0, limitCount) : filtered
  } catch (error) {
    throw new Error(normalizeNotificationError(error))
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

async function findOwnedNotification({ uid, notificationId, roleScope = null }) {
  if (!uid || !notificationId) return null

  const notifications = await listMyNotifications({
    uid,
    roleScope,
    limitCount: 0,
  })

  return notifications.find((notification) => notification.id === notificationId) || null
}

async function assertCanAccessNotification({ uid, notificationId, roleScope = null }) {
  const notification = await findOwnedNotification({ uid, notificationId, roleScope })

  if (!notification) {
    throw new Error('Không có quyền thao tác thông báo này.')
  }

  return notification
}

async function updateNotificationAsRead(notificationId) {
  await updateDoc(getNotificationRef(notificationId), {
    isRead: true,
    readAt: serverTimestamp(),
  })
  return { id: notificationId, isRead: true }
}

async function updateNotificationAsDeleted(notificationId) {
  await updateDoc(getNotificationRef(notificationId), {
    isDeleted: true,
    deletedAt: serverTimestamp(),
  })
  return { id: notificationId, isDeleted: true }
}

export async function markNotificationAsRead({ uid, notificationId, roleScope = null }) {
  if (!uid || !notificationId) throw new Error('Missing notification owner or id.')

  try {
    await assertCanAccessNotification({ uid, notificationId, roleScope })
    return updateNotificationAsRead(notificationId)
  } catch (error) {
    throw new Error(normalizeNotificationError(error))
  }
}

export async function markAllNotificationsAsRead({ uid, roleScope = null } = {}) {
  const notifications = await listMyNotifications({ uid, roleScope, unreadOnly: true, limitCount: 0 })

  await Promise.all(notifications.map((notification) => updateNotificationAsRead(notification.id)))

  return notifications.length
}

export async function softDeleteNotification({ uid, notificationId, roleScope = null }) {
  if (!uid || !notificationId) throw new Error('Missing notification owner or id.')

  try {
    await assertCanAccessNotification({ uid, notificationId, roleScope })
    return updateNotificationAsDeleted(notificationId)
  } catch (error) {
    throw new Error(normalizeNotificationError(error))
  }
}

function buildNotificationPayload(data, roleScope) {
  const recipientUserId = data.recipientUserId || data.userId
  if (!recipientUserId) throw new Error('Missing notification recipient.')

  const notificationRef = data.id
    ? getNotificationRef(data.id)
    : doc(getNotificationsCollectionRef())

  return {
    ref: notificationRef,
    data: {
      id: notificationRef.id,
      recipientUserId,
      userId: recipientUserId,
      roleScope,
      type: data.type || 'system',
      title: data.title || 'Thông báo',
      message: data.message || '',
      entityTitle: data.entityTitle || data.topicTitle || data.lessonTitle || data.imageTitle || data.titleVi || null,
      targetRoute: data.targetRoute || null,
      isRead: false,
      isDeleted: false,
      createdAt: serverTimestamp(),
      readAt: null,
      deletedAt: null,
      source: normalizeSource(data.source),
    },
  }
}

async function createNotification(data, roleScope) {
  try {
    const payload = buildNotificationPayload(data, roleScope)
    await setDoc(payload.ref, payload.data)
    return normalizeNotificationSnapshot({
      id: payload.ref.id,
      data: () => payload.data,
    })
  } catch (error) {
    throw new Error(normalizeNotificationError(error))
  }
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

export function normalizeNotificationError(error) {
  if (error?.code === 'permission-denied') {
    return 'Không tải được thông báo. Vui lòng thử lại.'
  }

  if (error?.code === 'unavailable' || error?.code === 'auth/network-request-failed') {
    return 'Không tải được thông báo. Vui lòng thử lại.'
  }

  return error?.message || 'Không thể xử lý thông báo lúc này.'
}
