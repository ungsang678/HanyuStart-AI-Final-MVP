import {
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
} from 'firebase/auth'

import { mapAuthError } from '../../constants/auth'
import { firebaseAuth } from '../firebase/firebase-auth'
import { createUserProfile, ensureUserProfile } from '../firestore/user-service'

const REGISTER_PROFILE_PERMISSION_MESSAGE = 'Không thể tạo hồ sơ học tập. Cần kiểm tra Firestore Rules.'

function getActionCodeSettings(path) {
  if (typeof window === 'undefined') return undefined

  return {
    url: window.location.origin + path,
    handleCodeInApp: false,
  }
}

function getDisplayName(user, fallbackEmail) {
  return user.displayName || fallbackEmail?.split('@')[0] || 'HanyuStart Learner'
}

function createServiceError(message, code) {
  const error = new Error(message)
  if (code) error.code = code
  return error
}

export function normalizeAuthError(error) {
  if (error?.message && !error?.code) return error.message
  return mapAuthError(error)
}

async function rollbackCreatedUser(user) {
  if (!user) return

  try {
    await deleteUser(user)
  } catch {
    try {
      await signOut(firebaseAuth)
    } catch {
      // The auth store still clears local state; rollback is best-effort cleanup.
    }
  }
}

export async function registerWithEmail({ fullName, email, password }) {
  let credential = null

  try {
    credential = await createUserWithEmailAndPassword(firebaseAuth, email, password)
    await updateProfile(credential.user, { displayName: fullName })
    await credential.user.getIdToken(true)

    const profile = await createUserProfile({
      uid: credential.user.uid,
      email: credential.user.email,
      fullName,
      emailVerified: credential.user.emailVerified,
    })

    try {
      await sendEmailVerification(credential.user, getActionCodeSettings('/login'))
    } catch {
      // Registration must not become a false failure if the verification email is throttled.
    }

    return {
      firebaseUser: credential.user,
      profile,
    }
  } catch (error) {
    await rollbackCreatedUser(credential?.user)

    if (error?.code === 'permission-denied') {
      throw createServiceError(REGISTER_PROFILE_PERMISSION_MESSAGE)
    }

    throw error
  }
}

export async function loginWithEmail({ email, password, remember = true }) {
  await setPersistence(firebaseAuth, remember ? browserLocalPersistence : browserSessionPersistence)
  const credential = await signInWithEmailAndPassword(firebaseAuth, email, password)
  await credential.user.getIdToken(true)
  const profile = await ensureUserProfile({
    uid: credential.user.uid,
    email: credential.user.email,
    fullName: getDisplayName(credential.user, email),
    emailVerified: credential.user.emailVerified,
  })

  return {
    firebaseUser: credential.user,
    profile,
  }
}

export async function registerLearner(payload) {
  const { firebaseUser } = await registerWithEmail(payload)
  return firebaseUser
}

export async function logout() {
  await signOut(firebaseAuth)
}

export async function sendPasswordReset(email) {
  await sendPasswordResetEmail(firebaseAuth, email, getActionCodeSettings('/reset-password'))
}

export async function resendEmailVerification(user = firebaseAuth.currentUser) {
  if (!user) throw new Error('No authenticated user is available.')
  await sendEmailVerification(user, getActionCodeSettings('/login'))
}

export async function verifyResetCode(oobCode) {
  return verifyPasswordResetCode(firebaseAuth, oobCode)
}

export async function resetPasswordWithCode({ oobCode, password }) {
  await confirmPasswordReset(firebaseAuth, oobCode, password)
}

export function subscribeToAuthState(callback, onError) {
  return onAuthStateChanged(firebaseAuth, callback, onError)
}

export function watchAuthState(callback, onError) {
  return subscribeToAuthState(callback, onError)
}

export function getCurrentFirebaseUser() {
  return firebaseAuth.currentUser
}

export function getCurrentAuthUser() {
  return getCurrentFirebaseUser()
}
