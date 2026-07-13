import { AUTH_ROUTES } from '../../constants/auth'
import { routeRequiresAuth } from './auth-guard'

export function blockedGuard(route, authStore) {
  if (!routeRequiresAuth(route)) return true
  if (!authStore.isAppReady) return true
  if (!authStore.isBlocked) return true

  return { path: AUTH_ROUTES.UNAUTHORIZED }
}