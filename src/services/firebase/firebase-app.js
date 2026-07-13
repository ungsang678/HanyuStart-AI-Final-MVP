import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getDatabase } from 'firebase/database'
import { getFirestore } from 'firebase/firestore'

import { firebaseEnv, getMissingFirebaseEnvKeys } from './firebase-env'
import { initializeFirebaseAppCheck } from './app-check-service'

const missingEnvKeys = getMissingFirebaseEnvKeys()

if (missingEnvKeys.length > 0) {
  throw new Error(`Firebase env is missing required keys: ${missingEnvKeys.join(', ')}`)
}

export const firebaseConfig = {
  apiKey: firebaseEnv.apiKey,
  authDomain: firebaseEnv.authDomain,
  projectId: firebaseEnv.projectId,
  storageBucket: firebaseEnv.storageBucket || undefined,
  messagingSenderId: firebaseEnv.messagingSenderId,
  appId: firebaseEnv.appId,
  measurementId: firebaseEnv.measurementId || undefined,
  databaseURL: firebaseEnv.databaseURL || undefined,
}

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig)
export const firebaseAppCheck = initializeFirebaseAppCheck(firebaseApp)
export const firebaseAuth = getAuth(firebaseApp)
export const firestoreDb = getFirestore(firebaseApp)
export const realtimeDb = firebaseEnv.databaseURL ? getDatabase(firebaseApp, firebaseEnv.databaseURL) : null

function getDatabaseURLHost() {
  if (!firebaseEnv.databaseURL) return null

  try {
    return new URL(firebaseEnv.databaseURL).hostname
  } catch {
    return null
  }
}

export const firebaseConnectionStatus = {
  appInitialized: true,
  authReady: true,
  firestoreReady: true,
  realtimeDatabaseReady: Boolean(realtimeDb),
  appCheckReady: Boolean(firebaseAppCheck),
  projectId: firebaseConfig.projectId,
  databaseURLHost: getDatabaseURLHost(),
}
