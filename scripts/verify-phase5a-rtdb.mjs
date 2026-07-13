import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getDatabase } from 'firebase-admin/database'

import { getSeedEnv, parseEnvFile, SeedSetupError } from './firebase-admin-init.mjs'

function getAppEnv() {
  return existsSync('.env.local') ? parseEnvFile('.env.local') : {}
}

async function main() {
  if (!existsSync('database.rules.json')) {
    throw new Error('database.rules.json is missing.')
  }

  try {
    const env = getSeedEnv()
    const appEnv = getAppEnv()
    const databaseURL = env.FIREBASE_DATABASE_URL || env.VITE_FIREBASE_DATABASE_URL || appEnv.VITE_FIREBASE_DATABASE_URL
    if (!databaseURL) {
      console.log('Phase 5A RTDB verify skipped: FIREBASE_DATABASE_URL or VITE_FIREBASE_DATABASE_URL is missing in .env.seed.local.')
      return
    }
    if (!env.FIREBASE_SERVICE_ACCOUNT_PATH) {
      console.log('Phase 5A RTDB verify skipped: FIREBASE_SERVICE_ACCOUNT_PATH is missing.')
      return
    }

    const serviceAccountPath = resolve(env.FIREBASE_SERVICE_ACCOUNT_PATH)
    const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'))

    const app = getApps().length
      ? getApps()[0]
      : initializeApp({
          credential: cert(serviceAccount),
          projectId: serviceAccount.project_id,
          databaseURL,
        })

    const snapshot = await getDatabase(app).ref('runtimeImages').limitToFirst(1).get()
    console.log(`Phase 5A RTDB verify passed: databaseURL configured, runtimeImagesReadable=${snapshot.exists()}`)
  } catch (error) {
    if (error instanceof SeedSetupError) {
      console.log(`Phase 5A RTDB verify skipped: ${error.message}`)
      return
    }
    throw error
  }
}

main()
  .then(() => {
    process.exit(0)
  })
  .catch((error) => {
    console.error(error.message || String(error))
    process.exit(1)
  })
