import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const gitignorePath = resolve('.gitignore')

const expectedFirebaseConfig = Object.freeze({
  VITE_FIREBASE_AUTH_DOMAIN: 'hanyustart-ai.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'hanyustart-ai',
  VITE_FIREBASE_STORAGE_BUCKET: 'hanyustart-ai.firebasestorage.app',
  VITE_FIREBASE_DATABASE_URL:
    'https://hanyustart-ai-default-rtdb.asia-southeast1.firebasedatabase.app',
})

const requiredRuntimeKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
]

const expectedWorkerOrigins = Object.freeze({
  development: 'http://127.0.0.1:8787',
  production: 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev',
})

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
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }

    env[key] = value
  }

  return env
}

function loadViteModeEnv(mode) {
  const env = {}
  const fileNames = [
    '.env',
    '.env.local',
    `.env.${mode}`,
    `.env.${mode}.local`,
  ]

  for (const fileName of fileNames) {
    const filePath = resolve(fileName)
    if (existsSync(filePath)) Object.assign(env, parseEnvFile(filePath))
  }

  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('VITE_') && typeof value === 'string') env[key] = value
  }

  return env
}

function isEnabled(value) {
  return ['1', 'true', 'yes', 'on'].includes(String(value || '').trim().toLowerCase())
}

function assert(condition, message, failures) {
  if (!condition) failures.push(message)
}

function verifyModeDefaults(mode, env, failures) {
  for (const [key, expectedValue] of Object.entries(expectedFirebaseConfig)) {
    assert(env[key] === expectedValue, `${mode}: ${key} is missing or targets another Firebase resource.`, failures)
  }

  assert(
    env.VITE_HANYU_PANDA_AI_PROXY_URL === expectedWorkerOrigins[mode],
    `${mode}: Hanyu Panda Worker origin is missing or unexpected.`,
    failures,
  )
  assert(
    isEnabled(env.VITE_HANYU_PANDA_REMOTE_USAGE_LOGGING),
    `${mode}: remote Hanyu Panda usage logging must be enabled.`,
    failures,
  )

  const appCheckEnabled = isEnabled(env.VITE_FIREBASE_APPCHECK_ENABLED)
  assert(
    mode === 'production' ? appCheckEnabled : !appCheckEnabled,
    `${mode}: App Check mode does not match the intended runtime.`,
    failures,
  )
}

function run() {
  const failures = []
  const developmentEnv = loadViteModeEnv('development')
  const productionEnv = loadViteModeEnv('production')
  let gitignore = ''

  try {
    gitignore = readFileSync(gitignorePath, 'utf8')
  } catch {
    failures.push('.gitignore was not found or could not be read.')
  }

  verifyModeDefaults('development', developmentEnv, failures)
  verifyModeDefaults('production', productionEnv, failures)

  const missingRuntimeKeys = requiredRuntimeKeys.filter((key) => !productionEnv[key])
  assert(
    missingRuntimeKeys.length === 0,
    `Production Firebase runtime keys are missing: ${missingRuntimeKeys.join(', ')}`,
    failures,
  )
  assert(
    Boolean(productionEnv.VITE_FIREBASE_APPCHECK_SITE_KEY),
    'Production App Check is enabled but VITE_FIREBASE_APPCHECK_SITE_KEY is missing.',
    failures,
  )

  const ignoredFiles = new Set(
    gitignore
      .split(/\r?\n/)
      .map((line) => line.trim()),
  )
  assert(ignoredFiles.has('.env.local'), '.gitignore does not explicitly ignore .env.local.', failures)
  assert(
    ignoredFiles.has('.env.*.local'),
    '.gitignore does not explicitly ignore .env.*.local.',
    failures,
  )

  if (failures.length > 0) {
    console.error('Firebase env verification failed.')
    for (const failure of failures) console.error(`- ${failure}`)
    process.exit(1)
  }

  console.log('Firebase env verification passed.')
  console.log('Development target: hanyustart-ai + local Worker + App Check disabled')
  console.log('Production target: hanyustart-ai + production Worker + App Check enabled')
  console.log('Required production runtime keys: configured')
  console.log('Optional measurement ID: not required')
}

run()
