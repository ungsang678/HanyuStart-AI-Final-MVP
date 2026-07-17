import { defineStore } from 'pinia'

import { AUTH_ROUTES } from '../constants/auth'
import { USER_ROLES, USER_STATUSES } from '../constants/roles'
import {
  applyEmailVerificationCode,
  getCurrentFirebaseUser,
  loginWithEmail,
  logout as firebaseLogout,
  normalizeAuthError,
  recoverEmailWithCode,
  registerWithEmail,
  resendEmailVerification,
  resetPasswordWithCode,
  sendPasswordReset,
  subscribeToAuthState,
  verifyResetCode,
} from '../services/auth/auth-service'
import {
  ensureUserProfile,
  getUserProfile,
  syncUserAuthMetadata,
  updateUserProfile,
} from '../services/firestore/user-service'

function serializeFirebaseUser(user) {
  if (!user) return null

  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: Boolean(user.emailVerified),
    photoURL: user.photoURL,
    authProvider: user.providerData?.[0]?.providerId || 'password',
  }
}

function getDefaultProfileName(user) {
  return user.displayName || user.email?.split('@')[0] || 'HanyuStart Learner'
}

function getStoreErrorMessage(error) {
  return normalizeAuthError(error)
}

function createStoreError(error) {
  const wrappedError = new Error(getStoreErrorMessage(error))
  if (error?.code) wrappedError.code = error.code
  return wrappedError
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    firebaseUser: null,
    user: null,
    profile: null,
    isReady: false,
    isLoading: false,
    isRegistering: false,
    error: '',
    unsubscribeAuth: null,
    initializationPromise: null,
  }),

  getters: {
    initialized: (state) => state.isReady,
    loading: (state) => state.isLoading,
    hasProfile: (state) => Boolean(state.profile?.uid),
    isAuthenticated: (state) => Boolean(state.firebaseUser?.uid),
    isAppReady: (state) => Boolean(state.firebaseUser?.uid && state.profile?.uid),
    isEmailVerified: (state) => Boolean(state.user?.emailVerified),
    role: (state) => state.profile?.role || null,
    status: (state) => state.profile?.status || null,
    isAdmin: (state) => state.profile?.role === USER_ROLES.ADMIN,
    isUser: (state) => state.profile?.role === USER_ROLES.USER,
    isBlocked: (state) => state.profile?.status === USER_STATUSES.BLOCKED,
    isActive: (state) => state.profile?.status === USER_STATUSES.ACTIVE,
    displayName: (state) => state.profile?.fullName || state.user?.displayName || 'HanyuStart Learner',
    homeRouteByRole: (state) => {
      if (!state.profile?.uid) return AUTH_ROUTES.LOGIN
      if (state.profile.status === USER_STATUSES.BLOCKED) return AUTH_ROUTES.UNAUTHORIZED
      return state.profile.role === USER_ROLES.ADMIN ? AUTH_ROUTES.ADMIN_HOME : AUTH_ROUTES.USER_HOME
    },
  },

  actions: {
    clearAuthState() {
      this.firebaseUser = null
      this.user = null
      this.profile = null
    },

    clearError() {
      this.error = ''
    },

    applyFirebaseUser(firebaseUser) {
      this.firebaseUser = firebaseUser
      this.user = serializeFirebaseUser(firebaseUser)
    },

    applyProfile(profile) {
      this.profile = profile
    },

    async clearBrokenSession(error) {
      this.error = getStoreErrorMessage(error)
      this.clearAuthState()

      try {
        await firebaseLogout()
      } catch {
        // Local state has already been cleared; remote sign-out can retry later.
      }
    },

    async hydrateFromFirebaseUser(firebaseUser, knownProfile = null) {
      this.clearError()

      if (!firebaseUser) {
        this.clearAuthState()
        return null
      }

      if (this.isRegistering && !knownProfile) {
        this.applyFirebaseUser(firebaseUser)
        this.applyProfile(null)
        return null
      }

      let profile = knownProfile || await ensureUserProfile({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        fullName: getDefaultProfileName(firebaseUser),
        emailVerified: firebaseUser.emailVerified,
        authProvider: firebaseUser.providerData?.[0]?.providerId || 'password',
      })

      if (!profile?.uid) {
        throw new Error('Không tìm thấy hồ sơ học tập cho tài khoản hiện tại.')
      }

      const authProvider = firebaseUser.providerData?.[0]?.providerId || 'password'
      if (
        profile.emailVerified !== Boolean(firebaseUser.emailVerified)
        || profile.authProvider !== authProvider
      ) {
        try {
          await syncUserAuthMetadata(firebaseUser.uid, {
            emailVerified: firebaseUser.emailVerified,
            authProvider,
          })
          profile = {
            ...profile,
            emailVerified: Boolean(firebaseUser.emailVerified),
            authProvider,
          }
        } catch {
          // Firebase Auth remains the source of truth; Firestore sync can retry later.
        }
      }

      this.applyFirebaseUser(firebaseUser)
      this.applyProfile(profile)
      return profile
    },

    initializeAuthListener() {
      if (this.isReady) return Promise.resolve()
      if (this.initializationPromise) return this.initializationPromise

      this.isLoading = true

      this.initializationPromise = new Promise((resolve) => {
        this.unsubscribeAuth = subscribeToAuthState(
          async (firebaseUser) => {
            try {
              this.isLoading = true
              await this.hydrateFromFirebaseUser(firebaseUser)
            } catch (error) {
              await this.clearBrokenSession(error)
            } finally {
              this.isReady = true
              this.isLoading = false
              resolve()
            }
          },
          async (error) => {
            await this.clearBrokenSession(error)
            this.isReady = true
            this.isLoading = false
            resolve()
          },
        )
      })

      return this.initializationPromise
    },

    initAuth() {
      return this.initializeAuthListener()
    },

    async loadProfile(uid) {
      const profile = await getUserProfile(uid)
      this.applyProfile(profile)
      return profile
    },

    async refreshProfile() {
      if (!this.firebaseUser?.uid) return null
      return this.loadProfile(this.firebaseUser.uid)
    },

    async refreshCurrentUser() {
      const currentUser = getCurrentFirebaseUser()
      if (!currentUser) {
        this.clearAuthState()
        return null
      }

      await currentUser.reload()
      await currentUser.getIdToken(true)
      await this.hydrateFromFirebaseUser(currentUser)
      return this.user
    },

    async register(payload) {
      this.isLoading = true
      this.clearError()
      this.isRegistering = true

      try {
        const { firebaseUser, profile } = await registerWithEmail(payload)
        await this.hydrateFromFirebaseUser(firebaseUser, profile)
        return { firebaseUser: this.user, profile: this.profile }
      } catch (error) {
        this.clearAuthState()
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isRegistering = false
        this.isLoading = false
      }
    },

    async login(payload) {
      this.isLoading = true
      this.clearError()

      try {
        const { firebaseUser, profile } = await loginWithEmail(payload)
        await this.hydrateFromFirebaseUser(firebaseUser, profile)
        return { firebaseUser: this.user, profile: this.profile }
      } catch (error) {
        this.clearAuthState()
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    async logout() {
      this.isLoading = true
      this.clearError()

      try {
        await firebaseLogout()
        this.clearAuthState()
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    async forgotPassword(email) {
      this.isLoading = true
      this.clearError()

      try {
        return await sendPasswordReset(email)
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    requestPasswordReset(email) {
      return this.forgotPassword(email)
    },

    async validatePasswordResetCode(oobCode) {
      this.clearError()

      try {
        return await verifyResetCode(oobCode)
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      }
    },

    async resetPassword({ oobCode, password }) {
      this.isLoading = true
      this.clearError()

      try {
        await resetPasswordWithCode({ oobCode, password })
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    async resendVerificationEmail() {
      this.isLoading = true
      this.clearError()

      try {
        return await resendEmailVerification(getCurrentFirebaseUser())
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    async applyVerificationCode(oobCode) {
      this.isLoading = true
      this.clearError()

      try {
        await applyEmailVerificationCode(oobCode)
        if (getCurrentFirebaseUser()) {
          await this.refreshCurrentUser()
        }
        return this.user
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    async recoverEmail(oobCode) {
      this.isLoading = true
      this.clearError()

      try {
        const result = await recoverEmailWithCode(oobCode)
        if (getCurrentFirebaseUser()) {
          await this.refreshCurrentUser()
        }
        return result
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },

    async updateCurrentProfile(payload) {
      if (!this.isAppReady) throw new Error('Bạn cần đăng nhập để cập nhật hồ sơ.')

      this.isLoading = true
      this.clearError()

      try {
        const updates = await updateUserProfile(this.profile.uid, payload)
        this.profile = {
          ...this.profile,
          ...updates,
        }
        return this.profile
      } catch (error) {
        const storeError = createStoreError(error)
        this.error = storeError.message
        throw storeError
      } finally {
        this.isLoading = false
      }
    },
  },
})
