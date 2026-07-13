import { AUTH_ROUTES } from '../../constants/auth'

export function routeRequiresAdmin(route) {
  return route.matched.some((record) => record.meta.requiresAdmin)
}

export function adminGuard(route, authStore) {
  if (!routeRequiresAdmin(route)) return true

  if (!authStore.isAuthenticated || !authStore.isAppReady) {
    return { path: AUTH_ROUTES.LOGIN, query: { redirect: route.fullPath } }
  }

  if (authStore.isBlocked) return { path: AUTH_ROUTES.UNAUTHORIZED }
  if (authStore.isAdmin && authStore.isActive) return true

  return { path: AUTH_ROUTES.UNAUTHORIZED }
}