import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'

import { ASSETS } from '../../constants/assets'
import { USER_ROLES, USER_STATUSES } from '../../constants/roles'
import { firestoreDb } from '../firebase/firebase-app'

const userCollectionName = 'users'
const AVATAR_VARIANTS = new Set(['thumb', 'profile'])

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

export async function createUserProfile({ uid, fullName, email, emailVerified = false }) {
  if (!uid) throw new Error('Missing user id.')

  const normalizedName = normalizeFullName(fullName, email)
  const profileRef = getUserProfileRef(uid)
  const existingSnapshot = await getDoc(profileRef)

  if (existingSnapshot.exists()) {
    const existingProfile = { id: existingSnapshot.id, ...existingSnapshot.data() }

    await updateDoc(profileRef, {
      fullName: normalizedName,
      emailVerified: Boolean(emailVerified),
      updatedAt: serverTimestamp(),
    })

    return {
      ...existingProfile,
      fullName: normalizedName,
      emailVerified: Boolean(emailVerified),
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

export async function ensureUserProfile({ uid, fullName, email, emailVerified = false }) {
  const existingProfile = await getUserProfile(uid)
  if (existingProfile) return existingProfile

  return createUserProfile({ uid, fullName, email, emailVerified })
}

export async function createLearnerProfile(user, { fullName } = {}) {
  return createUserProfile({
    uid: user.uid,
    email: user.email,
    fullName,
    emailVerified: user.emailVerified,
  })
}

export async function ensureLearnerProfile(user, { fullName } = {}) {
  return ensureUserProfile({
    uid: user.uid,
    email: user.email,
    fullName: fullName || user.displayName,
    emailVerified: user.emailVerified,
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

export async function syncUserEmailVerification(uid, emailVerified) {
  if (!uid) throw new Error('Missing user id.')

  await updateDoc(getUserProfileRef(uid), {
    emailVerified: Boolean(emailVerified),
    updatedAt: serverTimestamp(),
  })
}

export async function adminListUsers() {
  const snapshot = await getDocs(getUsersCollectionRef())
  return snapshot.docs
    .map((userDoc) => ({ id: userDoc.id, ...userDoc.data() }))
    .sort((left, right) => (left.fullName || '').localeCompare(right.fullName || ''))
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

  return { uid, status }
}
