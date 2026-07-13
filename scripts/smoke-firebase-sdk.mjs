import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getDatabase } from 'firebase/database'
import { getFirestore } from 'firebase/firestore'

const envLocalPath = resolve('.env.local')

const requiredKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_DATABASE_URL',
]

function parseEnvFile(filePath) {
  const env = {}
  const content = readFileSync(filePath, 'utf8')

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue

    const separatorIndex = trimmed.indexOf('=')
    if (separatorIndex === -1) continue

    const key = trimmed.slice(0, separatorIndex).trim()
    let value = trimmed.slice(separatorIndex + 1).trim()

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }

    env[key] = value
  }

  return env
}

function run() {
  try {
    const env = parseEnvFile(envLocalPath)
    const missingKeys = requiredKeys.filter((key) => !env[key])

    if (missingKeys.length > 0) {
      throw new Error(`Missing Firebase env keys: ${missingKeys.join(', ')}`)
    }

    const firebaseConfig = {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || undefined,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: env.VITE_FIREBASE_APP_ID,
      measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
      databaseURL: env.VITE_FIREBASE_DATABASE_URL,
    }

    const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
    const auth = getAuth(app)
    const firestore = getFirestore(app)
    const realtimeDb = getDatabase(app, env.VITE_FIREBASE_DATABASE_URL)

    console.log('Firebase SDK smoke test passed.')
    console.log(`App initialized: ${Boolean(app)}`)
    console.log(`Auth ready: ${Boolean(auth)}`)
    console.log(`Firestore ready: ${Boolean(firestore)}`)
    console.log(`Realtime Database ready: ${Boolean(realtimeDb)}`)
    console.log(`Project ID: ${firebaseConfig.projectId}`)
  } catch (error) {
    console.error('Firebase SDK smoke test failed.')
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

run()
