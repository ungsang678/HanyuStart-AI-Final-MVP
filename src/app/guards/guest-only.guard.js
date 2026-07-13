import { AUTH_ROUTES } from '../../constants/auth'

export function routeIsGuestOnly(route) {
  return route.matched.some((record) => record.meta.guestOnly)
}

export function guestGuard(route, authStore) {
  if (!routeIsGuestOnly(route)) return true
  if (!authStore.isAuthenticated || !authStore.isAppReady) return true

  if (authStore.isBlocked) {
    return { path: AUTH_ROUTES.UNAUTHORIZED }
  }

  return { path: authStore.homeRouteByRole }
}