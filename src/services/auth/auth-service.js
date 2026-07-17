import {
  applyActionCode,
  browserLocalPersistence,
  browserSessionPersistence,
  checkActionCode,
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
import {
  createUserProfile,
  ensureUserProfile,
  syncUserAuthMetadata,
} from '../firestore/user-service'

const REGISTER_PROFILE_PERMISSION_MESSAGE = 'Không thể tạo hồ sơ học tập. Cần kiểm tra Firestore Rules.'
const DEFAULT_AUTH_LANGUAGE = 'vi'

function getActionCodeSettings(path) {
  if (typeof window === 'undefined') return undefined

  return {
    url: new URL(path, window.location.origin).toString(),
    handleCodeInApp: false,
  }
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

function getDisplayName(user, fallbackEmail) {
  return user.displayName || fallbackEmail?.split('@')[0] || 'HanyuStart Learner'
}

function getAuthProvider(user) {
  return user?.providerData?.[0]?.providerId || 'password'
}

function createServiceError(message, code) {
  const error = new Error(message)
  if (code) error.code = code
  return error
}

function setVietnameseAuthLanguage() {
  firebaseAuth.languageCode = DEFAULT_AUTH_LANGUAGE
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
  const normalizedEmail = normalizeEmail(email)

  try {
    credential = await createUserWithEmailAndPassword(
      firebaseAuth,
      normalizedEmail,
      password,
    )
    await updateProfile(credential.user, { displayName: fullName })
    await credential.user.getIdToken(true)

    const profile = await createUserProfile({
      uid: credential.user.uid,
      email: credential.user.email,
      fullName,
      emailVerified: credential.user.emailVerified,
      authProvider: getAuthProvider(credential.user),
    })

    // Email verification is intentionally optional. The learner enters the app
    // immediately and can request a real verification email from Profile.
    return {
      firebaseUser: credential.user,
      profile,
    }
  } catch (error) {
    await rollbackCreatedUser(credential?.user)

    if (error?.code === 'permission-denied') {
      throw createServiceError(REGISTER_PROFILE_PERMISSION_MESSAGE, error.code)
    }

    throw error
  }
}

export async function loginWithEmail({ email, password, remember = true }) {
  const normalizedEmail = normalizeEmail(email)
  await setPersistence(
    firebaseAuth,
    remember ? browserLocalPersistence : browserSessionPersistence,
  )

  const credential = await signInWithEmailAndPassword(
    firebaseAuth,
    normalizedEmail,
    password,
  )
  await credential.user.getIdToken(true)

  const authProvider = getAuthProvider(credential.user)
  const profile = await ensureUserProfile({
    uid: credential.user.uid,
    email: credential.user.email,
    fullName: getDisplayName(credential.user, normalizedEmail),
    emailVerified: credential.user.emailVerified,
    authProvider,
  })

  await syncUserAuthMetadata(credential.user.uid, {
    emailVerified: credential.user.emailVerified,
    authProvider,
    recordLogin: true,
  })

  return {
    firebaseUser: credential.user,
    profile: {
      ...profile,
      emailVerified: Boolean(credential.user.emailVerified),
      authProvider,
    },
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
  const normalizedEmail = normalizeEmail(email)
  if (!normalizedEmail) {
    throw createServiceError('Vui lòng nhập email.', 'auth/missing-email')
  }

  setVietnameseAuthLanguage()

  try {
    await sendPasswordResetEmail(
      firebaseAuth,
      normalizedEmail,
      getActionCodeSettings('/login'),
    )
  } catch (error) {
    // Keep the response neutral when Email Enumeration Protection is disabled.
    if (error?.code !== 'auth/user-not-found') throw error
  }

  return { email: normalizedEmail }
}

export async function resendEmailVerification(user = firebaseAuth.currentUser) {
  if (!user) {
    throw createServiceError(
      'Bạn cần đăng nhập để gửi email xác minh.',
      'auth/no-current-user',
    )
  }

  if (user.emailVerified) {
    return {
      email: user.email,
      alreadyVerified: true,
    }
  }

  setVietnameseAuthLanguage()
  await sendEmailVerification(
    user,
    getActionCodeSettings('/app/profile?verification=sent'),
  )

  return {
    email: user.email,
    alreadyVerified: false,
  }
}

export async function applyEmailVerificationCode(oobCode) {
  if (!oobCode) {
    throw createServiceError(
      'Liên kết xác minh thiếu mã xác thực.',
      'auth/missing-action-code',
    )
  }

  await applyActionCode(firebaseAuth, oobCode)
}

export async function inspectEmailActionCode(oobCode) {
  if (!oobCode) {
    throw createServiceError(
      'Liên kết thao tác thiếu mã xác thực.',
      'auth/missing-action-code',
    )
  }

  return checkActionCode(firebaseAuth, oobCode)
}

export async function recoverEmailWithCode(oobCode) {
  const actionInfo = await inspectEmailActionCode(oobCode)
  await applyActionCode(firebaseAuth, oobCode)

  return {
    email: actionInfo?.data?.email || '',
  }
}

export async function verifyResetCode(oobCode) {
  if (!oobCode) {
    throw createServiceError(
      'Liên kết đặt lại mật khẩu thiếu mã xác thực.',
      'auth/missing-action-code',
    )
  }

  return verifyPasswordResetCode(firebaseAuth, oobCode)
}

export async function resetPasswordWithCode({ oobCode, password }) {
  if (!oobCode) {
    throw createServiceError(
      'Liên kết đặt lại mật khẩu thiếu mã xác thực.',
      'auth/missing-action-code',
    )
  }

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
