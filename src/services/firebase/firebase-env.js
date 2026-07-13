const readEnvValue = (key) => {
  const value = import.meta.env?.[key]
  return typeof value === 'string' ? value.trim() : ''
}

const readBooleanEnv = (key, defaultValue = false) => {
  const value = readEnvValue(key).toLowerCase()
  if (!value) return defaultValue
  return ['1', 'true', 'yes', 'on'].includes(value)
}

export const requiredFirebaseEnvKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
]

export const firebaseEnv = {
  apiKey: readEnvValue('VITE_FIREBASE_API_KEY'),
  authDomain: readEnvValue('VITE_FIREBASE_AUTH_DOMAIN'),
  projectId: readEnvValue('VITE_FIREBASE_PROJECT_ID'),
  storageBucket: readEnvValue('VITE_FIREBASE_STORAGE_BUCKET'),
  messagingSenderId: readEnvValue('VITE_FIREBASE_MESSAGING_SENDER_ID'),
  appId: readEnvValue('VITE_FIREBASE_APP_ID'),
  measurementId: readEnvValue('VITE_FIREBASE_MEASUREMENT_ID'),
  databaseURL: readEnvValue('VITE_FIREBASE_DATABASE_URL'),
  appCheckEnabled: readBooleanEnv('VITE_FIREBASE_APPCHECK_ENABLED', Boolean(import.meta.env.PROD)),
  appCheckSiteKey: readEnvValue('VITE_FIREBASE_APPCHECK_SITE_KEY'),
  appCheckDebugToken: import.meta.env.DEV ? readEnvValue('VITE_FIREBASE_APPCHECK_DEBUG_TOKEN') : '',
}

const firebaseEnvByKey = {
  VITE_FIREBASE_API_KEY: firebaseEnv.apiKey,
  VITE_FIREBASE_AUTH_DOMAIN: firebaseEnv.authDomain,
  VITE_FIREBASE_PROJECT_ID: firebaseEnv.projectId,
  VITE_FIREBASE_STORAGE_BUCKET: firebaseEnv.storageBucket,
  VITE_FIREBASE_MESSAGING_SENDER_ID: firebaseEnv.messagingSenderId,
  VITE_FIREBASE_APP_ID: firebaseEnv.appId,
  VITE_FIREBASE_MEASUREMENT_ID: firebaseEnv.measurementId,
  VITE_FIREBASE_DATABASE_URL: firebaseEnv.databaseURL,
  VITE_FIREBASE_APPCHECK_ENABLED: firebaseEnv.appCheckEnabled,
  VITE_FIREBASE_APPCHECK_SITE_KEY: firebaseEnv.appCheckSiteKey,
  VITE_FIREBASE_APPCHECK_DEBUG_TOKEN: firebaseEnv.appCheckDebugToken,
}

export function getMissingFirebaseEnvKeys() {
  return requiredFirebaseEnvKeys.filter((key) => !firebaseEnvByKey[key])
}

export function isFirebaseEnvReady() {
  return getMissingFirebaseEnvKeys().length === 0
}

export function getFirebaseEnvStatus() {
  return {
    ready: isFirebaseEnvReady(),
    projectId: firebaseEnv.projectId || null,
    authDomain: firebaseEnv.authDomain || null,
    hasDatabaseUrl: Boolean(firebaseEnv.databaseURL),
    hasMeasurementId: Boolean(firebaseEnv.measurementId),
    appCheckEnabled: firebaseEnv.appCheckEnabled,
    hasAppCheckSiteKey: Boolean(firebaseEnv.appCheckSiteKey),
    hasAppCheckDebugToken: Boolean(import.meta.env.DEV && firebaseEnv.appCheckDebugToken),
    missingKeys: getMissingFirebaseEnvKeys(),
  }
}
