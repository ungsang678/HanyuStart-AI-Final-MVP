import { AUTH_ROUTES } from '../../constants/auth'

export function routeRequiresAuth(route) {
  return route.matched.some((record) => record.meta.requiresAuth)
}

export function authGuard(route, authStore) {
  if (!routeRequiresAuth(route)) return true

  if (!authStore.isAuthenticated || !authStore.isAppReady) {
    return {
      path: AUTH_ROUTES.LOGIN,
      query: {
        redirect: route.fullPath,
      },
    }
  }

  return true
}