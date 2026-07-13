import { storeToRefs } from 'pinia'

import { useAuthStore } from '../stores/auth.store'

export function useAuth() {
  const authStore = useAuthStore()
  const refs = storeToRefs(authStore)

  return {
    ...refs,
    register: authStore.register,
    login: authStore.login,
    logout: authStore.logout,
    forgotPassword: authStore.forgotPassword,
    refreshProfile: authStore.refreshProfile,
    clearError: authStore.clearError,
  }
}