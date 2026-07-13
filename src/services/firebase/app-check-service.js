import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'

import { firebaseEnv } from './firebase-env'

let appCheckInstance = null
let initializationAttempted = false

function canUseBrowserAppCheck() {
  return typeof window !== 'undefined' && typeof self !== 'undefined'
}

function warnAppCheck(message, error = null) {
  if (!import.meta.env.DEV && !import.meta.env.PROD) return

  if (error) {
    console.warn(`[Firebase App Check] ${message}`, error)
  } else {
    console.warn(`[Firebase App Check] ${message}`)
  }
}

function configureDebugToken() {
  if (!import.meta.env.DEV || !firebaseEnv.appCheckDebugToken || typeof self === 'undefined') return

  self.FIREBASE_APPCHECK_DEBUG_TOKEN = firebaseEnv.appCheckDebugToken === 'true'
    ? true
    : firebaseEnv.appCheckDebugToken
}

export function initializeFirebaseAppCheck(firebaseApp) {
  if (appCheckInstance || initializationAttempted) return appCheckInstance

  initializationAttempted = true

  if (!canUseBrowserAppCheck()) return null

  if (!firebaseEnv.appCheckEnabled) {
    if (import.meta.env.PROD) {
      warnAppCheck('VITE_FIREBASE_APPCHECK_ENABLED disabled App Check in production mode.')
    }
    return null
  }

  if (!firebaseEnv.appCheckSiteKey) {
    warnAppCheck('VITE_FIREBASE_APPCHECK_SITE_KEY is missing; App Check was skipped.')
    return null
  }

  configureDebugToken()

  try {
    appCheckInstance = initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaEnterpriseProvider(firebaseEnv.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    })
    return appCheckInstance
  } catch (error) {
    warnAppCheck('Could not initialize App Check. Existing Firebase services will continue to initialize.', error)
    return null
  }
}

export function getFirebaseAppCheckStatus() {
  return {
    enabled: firebaseEnv.appCheckEnabled,
    initialized: Boolean(appCheckInstance),
    hasSiteKey: Boolean(firebaseEnv.appCheckSiteKey),
    debugTokenConfigured: Boolean(import.meta.env.DEV && firebaseEnv.appCheckDebugToken),
  }
}
