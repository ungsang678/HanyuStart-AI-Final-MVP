import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const envLocalPath = resolve('.env.local')
const gitignorePath = resolve('.gitignore')

const firebaseEnvKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_MEASUREMENT_ID',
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

function assert(condition, message, failures) {
  if (!condition) failures.push(message)
}

function run() {
  const failures = []
  let env = {}
  let gitignore = ''

  try {
    env = parseEnvFile(envLocalPath)
  } catch {
    failures.push('.env.local was not found or could not be read.')
  }

  try {
    gitignore = readFileSync(gitignorePath, 'utf8')
  } catch {
    failures.push('.gitignore was not found or could not be read.')
  }

  const missingKeys = firebaseEnvKeys.filter((key) => !env[key])

  assert(missingKeys.length === 0, `Missing Firebase env keys: ${missingKeys.join(', ')}`, failures)
  assert(env.VITE_FIREBASE_PROJECT_ID === 'hanyustart-ai', 'Unexpected Firebase project ID.', failures)
  assert(
    env.VITE_FIREBASE_AUTH_DOMAIN === 'hanyustart-ai.firebaseapp.com',
    'Unexpected Firebase auth domain.',
    failures,
  )
  assert(
    Boolean(env.VITE_FIREBASE_DATABASE_URL) &&
      env.VITE_FIREBASE_DATABASE_URL.includes(
        'hanyustart-ai-default-rtdb.asia-southeast1.firebasedatabase.app',
      ),
    'Realtime Database URL is missing or unexpected.',
    failures,
  )
  assert(
    gitignore.split(/\r?\n/).some((line) => line.trim() === '.env.local'),
    '.gitignore does not explicitly ignore .env.local.',
    failures,
  )
  assert(
    gitignore.split(/\r?\n/).some((line) => line.trim() === '.env.*.local'),
    '.gitignore does not explicitly ignore .env.*.local.',
    failures,
  )

  if (failures.length > 0) {
    console.error('Firebase env verification failed.')
    for (const failure of failures) {
      console.error(`- ${failure}`)
    }
    process.exit(1)
  }

  console.log('Firebase env verification passed.')
  console.log(`Project ID: ${env.VITE_FIREBASE_PROJECT_ID}`)
  console.log(`Auth domain: ${env.VITE_FIREBASE_AUTH_DOMAIN}`)
  console.log('Realtime Database URL: configured')
  console.log('Missing keys: none')
}

run()
