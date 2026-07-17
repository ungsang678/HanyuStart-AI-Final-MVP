import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'

import { ASSETS } from '../../constants/assets'
import { USER_ROLES, USER_STATUSES } from '../../constants/roles'
import { firestoreDb } from '../firebase/firebase-app'
import { normalizePreferredDailyStudyTime } from './user-profile-normalizers'

export { normalizePreferredDailyStudyTime } from './user-profile-normalizers'

const userCollectionName = 'users'
const AVATAR_VARIANTS = new Set(['thumb', 'profile'])
const DEFAULT_ADMIN_USER_PAGE_SIZE = 20
const MAX_ADMIN_USER_PAGE_SIZE = 50
const MAX_ADMIN_USER_SCAN = 1000
const ADMIN_USER_CACHE_TTL_MS = 15_000

let adminUsersCache = {
  expiresAt: 0,
  items: [],
  isCapped: false,
}

export const updatableUserFields = [
  'fullName',
  'avatarSource',
  'learningGoal',
  'preferredDailyStudyTime',
  'pronunciationConfidence',
]

export function getUserProfileRef(uid) {
  return doc(firestoreDb, userCollectionName, uid)
}

export function getUsersCollectionRef() {
  return collection(firestoreDb, userCollectionName)
}

function normalizeFullName(fullName, email) {
  return fullName?.trim() || email?.split('@')[0] || 'HanyuStart Learner'
}

function createDefaultAvatarSource(fullName) {
  return {
    type: 'none',
    fallbackPath: ASSETS.placeholders.avatar,
    alt: `${fullName || 'User'} avatar`,
  }
}

function normalizeAvatarText(value, fallback = '') {
  return typeof value === 'string' ? value.trim() || fallback : fallback
}

export function normalizeUserAvatarSource(uid, source, fullName = '') {
  const fallbackPath = normalizeAvatarText(
    source?.fallbackPath,
    ASSETS.placeholders.avatar,
  )
  const alt = normalizeAvatarText(
    source?.alt,
    `Avatar ${fullName || 'User'}`,
  )

  if (!source || source.type === 'none') {
    return {
      type: 'none',
      fallbackPath,
      alt,
    }
  }

  if (source.type !== 'avatar') {
    throw new Error('Nguồn avatar không hợp lệ.')
  }

  const ownerUid = normalizeAvatarText(source.ownerUid)
  const avatarId = normalizeAvatarText(source.avatarId)
  const variant = AVATAR_VARIANTS.has(source.variant) ? source.variant : 'thumb'

  if (!uid || ownerUid !== uid || !avatarId) {
    throw new Error('Avatar phải thuộc đúng tài khoản hiện tại.')
  }

  return {
    type: 'avatar',
    ownerUid,
    avatarId,
    variant,
    fallbackPath,
    alt,
  }
}

export async function getUserProfile(uid) {
  if (!uid) return null

  const snapshot = await getDoc(getUserProfileRef(uid))
  return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null
}

function normalizeAuthProvider(authProvider) {
  const normalized = String(authProvider || '').trim()
  return normalized ? normalized.slice(0, 80) : 'password'
}

function normalizeAdminPageSize(value) {
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) return DEFAULT_ADMIN_USER_PAGE_SIZE
  return Math.min(parsed, MAX_ADMIN_USER_PAGE_SIZE)
}

export async function createUserProfile({
  uid,
  fullName,
  email,
  emailVerified = false,
  authProvider = 'password',
}) {
  if (!uid) throw new Error('Missing user id.')

  const normalizedName = normalizeFullName(fullName, email)
  const profileRef = getUserProfileRef(uid)
  const existingSnapshot = await getDoc(profileRef)

  if (existingSnapshot.exists()) {
    const existingProfile = { id: existingSnapshot.id, ...existingSnapshot.data() }

    await updateDoc(profileRef, {
      fullName: normalizedName,
      emailVerified: Boolean(emailVerified),
      authProvider: normalizeAuthProvider(authProvider),
      verificationSyncedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })

    return {
      ...existingProfile,
      fullName: normalizedName,
      emailVerified: Boolean(emailVerified),
      authProvider: normalizeAuthProvider(authProvider),
    }
  }

  const avatarSource = createDefaultAvatarSource(normalizedName)
  const profile = {
    uid,
    email,
    fullName: normalizedName,
    avatarSource,
    role: USER_ROLES.USER,
    status: USER_STATUSES.ACTIVE,
    emailVerified: Boolean(emailVerified),
    authProvider: normalizeAuthProvider(authProvider),
    verificationSyncedAt: serverTimestamp(),
    lastLoginAt: null,
    learningGoal: null,
    preferredDailyStudyTime: null,
    pronunciationConfidence: null,
  }

  await setDoc(profileRef, {
    ...profile,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return profile
}

export async function ensureUserProfile({
  uid,
  fullName,
  email,
  emailVerified = false,
  authProvider = 'password',
}) {
  const existingProfile = await getUserProfile(uid)
  if (existingProfile) return existingProfile

  return createUserProfile({ uid, fullName, email, emailVerified, authProvider })
}

export async function createLearnerProfile(user, { fullName } = {}) {
  return createUserProfile({
    uid: user.uid,
    email: user.email,
    fullName,
    emailVerified: user.emailVerified,
    authProvider: user.providerData?.[0]?.providerId || 'password',
  })
}

export async function ensureLearnerProfile(user, { fullName } = {}) {
  return ensureUserProfile({
    uid: user.uid,
    email: user.email,
    fullName: fullName || user.displayName,
    emailVerified: user.emailVerified,
    authProvider: user.providerData?.[0]?.providerId || 'password',
  })
}

export async function updateUserProfile(uid, payload) {
  if (!uid) throw new Error('Missing user id.')

  const updates = updatableUserFields.reduce((result, field) => {
    if (Object.prototype.hasOwnProperty.call(payload, field)) {
      result[field] = payload[field]
    }
    return result
  }, {})

  if (Object.prototype.hasOwnProperty.call(updates, 'fullName')) {
    updates.fullName = normalizeFullName(updates.fullName)
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'preferredDailyStudyTime')) {
    updates.preferredDailyStudyTime = normalizePreferredDailyStudyTime(
      updates.preferredDailyStudyTime,
    )
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'avatarSource')) {
    updates.avatarSource = normalizeUserAvatarSource(
      uid,
      updates.avatarSource,
      updates.fullName || '',
    )
  }

  await updateDoc(getUserProfileRef(uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  })

  return updates
}

export async function updateUserDisplayName(uid, fullName) {
  return updateUserProfile(uid, { fullName: normalizeFullName(fullName) })
}

export async function updateUserAvatarSource(uid, avatarSource) {
  return updateUserProfile(uid, { avatarSource })
}

export async function syncUserAuthMetadata(uid, {
  emailVerified,
  authProvider = 'password',
  recordLogin = false,
} = {}) {
  if (!uid) throw new Error('Missing user id.')

  const updates = {
    emailVerified: Boolean(emailVerified),
    authProvider: normalizeAuthProvider(authProvider),
    verificationSyncedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }

  if (recordLogin) updates.lastLoginAt = serverTimestamp()

  await updateDoc(getUserProfileRef(uid), updates)
  return updates
}

export async function syncUserEmailVerification(uid, emailVerified, authProvider = 'password') {
  return syncUserAuthMetadata(uid, { emailVerified, authProvider })
}

export function getUserEmailVerificationState(user = {}) {
  if (!Object.prototype.hasOwnProperty.call(user, 'emailVerified')) {
    return 'unsynced'
  }

  return user.emailVerified === true ? 'verified' : 'unverified'
}

function normalizeAdminUserRecord(userDoc) {
  const data = userDoc.data()
  return {
    id: userDoc.id,
    ...data,
    uid: data.uid || userDoc.id,
    verificationState: getUserEmailVerificationState(data),
  }
}

function compareAdminUsers(left, right) {
  const leftName = normalizeFullName(left.fullName, left.email)
  const rightName = normalizeFullName(right.fullName, right.email)
  const nameResult = leftName.localeCompare(rightName, 'vi', { sensitivity: 'base' })
  if (nameResult !== 0) return nameResult
  return String(left.uid || left.id).localeCompare(String(right.uid || right.id))
}

function matchesAdminUserFilters(user, filters = {}) {
  if (filters.verificationState) {
    if (getUserEmailVerificationState(user) !== filters.verificationState) return false
  } else if (typeof filters.emailVerified === 'boolean') {
    if (getUserEmailVerificationState(user) !== (filters.emailVerified ? 'verified' : 'unverified')) {
      return false
    }
  }

  if (filters.status && user.status !== String(filters.status)) return false
  if (filters.role && user.role !== String(filters.role)) return false

  if (filters.authProvider) {
    const requestedProvider = String(filters.authProvider)
    const currentProvider = Object.prototype.hasOwnProperty.call(user, 'authProvider')
      ? normalizeAuthProvider(user.authProvider)
      : 'unsynced'
    if (currentProvider !== requestedProvider) return false
  }

  return true
}

function normalizeAdminCursor(cursor) {
  const offset = Number(cursor?.offset ?? cursor ?? 0)
  return Number.isInteger(offset) && offset > 0 ? offset : 0
}

export function invalidateAdminUsersCache() {
  adminUsersCache = {
    expiresAt: 0,
    items: [],
    isCapped: false,
  }
}

async function getAdminUsersSnapshot({ forceRefresh = false } = {}) {
  const now = Date.now()
  if (!forceRefresh && adminUsersCache.expiresAt > now) {
    return adminUsersCache
  }

  // Deliberately avoid dynamic compound filters. This makes
  // all supported filters, including legacy "missing field" filters, work
  // without a large matrix of composite Firestore indexes.
  const snapshot = await getDocs(query(
    getUsersCollectionRef(),
    orderBy(documentId(), 'asc'),
    limit(MAX_ADMIN_USER_SCAN + 1),
  ))

  const isCapped = snapshot.docs.length > MAX_ADMIN_USER_SCAN
  const items = snapshot.docs
    .slice(0, MAX_ADMIN_USER_SCAN)
    .map(normalizeAdminUserRecord)
    .sort(compareAdminUsers)

  adminUsersCache = {
    expiresAt: now + ADMIN_USER_CACHE_TTL_MS,
    items,
    isCapped,
  }

  return adminUsersCache
}

export async function adminListUsersPage({
  pageSize = DEFAULT_ADMIN_USER_PAGE_SIZE,
  cursor = null,
  filters = {},
  forceRefresh = false,
} = {}) {
  const normalizedPageSize = normalizeAdminPageSize(pageSize)
  const snapshot = await getAdminUsersSnapshot({ forceRefresh })
  const filteredItems = snapshot.items.filter((user) => matchesAdminUserFilters(user, filters))
  const startIndex = normalizeAdminCursor(cursor)
  const endIndex = startIndex + normalizedPageSize
  const items = filteredItems.slice(startIndex, endIndex)
  const hasNext = endIndex < filteredItems.length

  return {
    items,
    nextCursor: hasNext ? { offset: endIndex } : null,
    hasNext,
    totalItems: filteredItems.length,
    isCapped: snapshot.isCapped,
  }
}

export async function adminListUsers(options = {}) {
  const page = await adminListUsersPage(options)
  return page.items
}

export async function adminUpdateUserStatus(uid, status) {
  if (!uid) throw new Error('Missing user id.')
  if (![USER_STATUSES.ACTIVE, USER_STATUSES.BLOCKED].includes(status)) {
    throw new Error('Invalid user status.')
  }

  await updateDoc(getUserProfileRef(uid), {
    status,
    updatedAt: serverTimestamp(),
  })

  invalidateAdminUsersCache()
  return { uid, status }
}
