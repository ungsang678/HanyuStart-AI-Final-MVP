import { createRouter, createWebHistory } from 'vue-router'

import { adminGuard } from '../guards/admin-guard'
import { authGuard, routeRequiresAuth } from '../guards/auth-guard'
import { blockedGuard } from '../guards/blocked-guard'
import { guestGuard, routeIsGuestOnly } from '../guards/guest-only.guard'
import { routes } from './routes'
import { useAuthStore } from '../../stores/auth.store'
import { useToastStore } from '../../stores/toast.store'

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition

    if (to.hash) {
      return {
        el: to.hash,
        top: 96,
        behavior: 'smooth',
      }
    }

    return { top: 0 }
  },
})

function routeNeedsAuthDecision(route) {
  return routeRequiresAuth(route) || routeIsGuestOnly(route)
}

router.beforeEach(async (to) => {
  const authStore = useAuthStore()
  const toast = useToastStore()
  const needsAuthDecision = routeNeedsAuthDecision(to)

  if (needsAuthDecision) {
    await authStore.initializeAuthListener()
  } else if (!authStore.initialized && !authStore.initializationPromise) {
    authStore.initializeAuthListener()
  }

  if (!needsAuthDecision) return true

  const guestResult = guestGuard(to, authStore)
  if (guestResult !== true) return guestResult

  const authResult = authGuard(to, authStore)
  if (authResult !== true) {
    toast.warning('Cần đăng nhập', 'Phiên truy cập đã hết hạn hoặc bạn chưa đăng nhập.')
    return authResult
  }

  const blockedResult = blockedGuard(to, authStore)
  if (blockedResult !== true) {
    toast.error('Tài khoản bị giới hạn', 'Tài khoản của bạn hiện không thể mở khu vực này.')
    return blockedResult
  }

  const adminResult = adminGuard(to, authStore)
  if (adminResult !== true) {
    toast.error('Không có quyền truy cập', 'Tài khoản của bạn không có quyền mở trang quản trị.')
    return adminResult
  }

  return true
})