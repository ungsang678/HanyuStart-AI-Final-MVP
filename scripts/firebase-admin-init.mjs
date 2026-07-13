import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const seedEnvPath = resolve('.env.seed.local')

export class SeedSetupError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SeedSetupError'
  }
}

export function parseEnvFile(filePath) {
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

export function getSeedEnv() {
  if (!existsSync(seedEnvPath)) {
    throw new SeedSetupError(
      '.env.seed.local is missing. Copy .env.seed.example to .env.seed.local and fill real demo emails/passwords plus FIREBASE_SERVICE_ACCOUNT_PATH.',
    )
  }

  return parseEnvFile(seedEnvPath)
}

export function requireSeedEnvKeys(env, keys) {
  const missingKeys = keys.filter((key) => !env[key])
  if (missingKeys.length > 0) {
    throw new SeedSetupError(`Missing seed env keys: ${missingKeys.join(', ')}`)
  }
}

export function getSeedAccounts(env = getSeedEnv()) {
  const allPossibleAccounts = [
    {
      key: 'admin',
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
      fullName: env.SEED_ADMIN_FULL_NAME,
      role: 'admin',
      status: 'active',
      requiredKeys: ['SEED_ADMIN_EMAIL', 'SEED_ADMIN_PASSWORD', 'SEED_ADMIN_FULL_NAME'],
    },
    {
      key: 'learner',
      email: env.SEED_USER_EMAIL,
      password: env.SEED_USER_PASSWORD,
      fullName: env.SEED_USER_FULL_NAME,
      role: 'user',
      status: 'active',
      requiredKeys: ['SEED_USER_EMAIL', 'SEED_USER_PASSWORD', 'SEED_USER_FULL_NAME'],
    },
    {
      key: 'blocked',
      email: env.SEED_BLOCKED_USER_EMAIL,
      password: env.SEED_BLOCKED_USER_PASSWORD,
      fullName: env.SEED_BLOCKED_USER_FULL_NAME,
      role: 'user',
      status: 'blocked',
      requiredKeys: ['SEED_BLOCKED_USER_EMAIL', 'SEED_BLOCKED_USER_PASSWORD', 'SEED_BLOCKED_USER_FULL_NAME'],
    },
  ]

  return allPossibleAccounts.filter((account) => {
    if (!account.email) return false
    requireSeedEnvKeys(env, account.requiredKeys)
    return true
  })
}

export function initializeFirebaseAdmin() {
  const env = getSeedEnv()
  requireSeedEnvKeys(env, ['FIREBASE_SERVICE_ACCOUNT_PATH'])

  const serviceAccountPath = resolve(env.FIREBASE_SERVICE_ACCOUNT_PATH)
  if (!existsSync(serviceAccountPath)) {
    throw new SeedSetupError(
      'Firebase service account file was not found. Check FIREBASE_SERVICE_ACCOUNT_PATH in .env.seed.local.',
    )
  }

  const serviceAccount = JSON.parse(readFileSync(serviceAccountPath, 'utf8'))

  if (getApps().length === 0) {
    initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id,
    })
  }

  return {
    env,
    auth: getAuth(),
    db: getFirestore(),
    FieldValue,
  }
}

export function printSeedSetupHelp() {
  console.error('Seed setup required.')
  console.error('1. Create a Firebase service account JSON from Firebase/Google Cloud.')
  console.error('2. Save it locally as an ignored file, for example serviceAccount.local.json.')
  console.error('3. Copy .env.seed.example to .env.seed.local.')
  console.error('4. Set FIREBASE_SERVICE_ACCOUNT_PATH and real demo emails/passwords in .env.seed.local.')
  console.error('5. Re-run the seed command.')
}

export function handleSeedScriptError(error) {
  if (error instanceof SeedSetupError) {
    console.error(error.message)
    printSeedSetupHelp()
    process.exit(1)
  }

  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
