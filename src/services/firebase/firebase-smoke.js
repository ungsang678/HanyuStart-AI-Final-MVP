import { firebaseEnv, getFirebaseEnvStatus } from './firebase-env'
import {
  firebaseApp,
  firebaseAuth,
  firebaseConnectionStatus,
  firestoreDb,
  realtimeDb,
} from './firebase-app'

function getDatabaseRegionHint() {
  if (!firebaseEnv.databaseURL) return null

  try {
    const hostname = new URL(firebaseEnv.databaseURL).hostname
    return hostname.includes('asia-southeast1') ? 'asia-southeast1' : null
  } catch {
    return null
  }
}

export function getFirebaseSmokeReport() {
  const envStatus = getFirebaseEnvStatus()
  const warnings = [
    'Firebase Storage bucket exists in config, but Storage is intentionally not used in MVP.',
    'Analytics measurement ID exists, but Analytics is intentionally not initialized in Phase 1.1.',
    'Firestore may deny reads/writes until rules are implemented in Phase 2/3.',
    'Realtime Database may deny reads/writes until RTDB rules are implemented in Phase 5A.',
  ]

  return {
    envReady: envStatus.ready,
    appInitialized: Boolean(firebaseApp),
    authReady: Boolean(firebaseAuth),
    firestoreReady: Boolean(firestoreDb),
    realtimeDatabaseReady: Boolean(realtimeDb),
    projectId: firebaseConnectionStatus.projectId || null,
    databaseRegionHint: getDatabaseRegionHint(),
    missingEnvKeys: envStatus.missingKeys,
    warnings,
  }
}
