import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const requiredFirebaseKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_APPCHECK_SITE_KEY',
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

const failures = []
let env = {}

try {
  env = parseEnvFile(resolve('.env.local'))
} catch {
  failures.push('.env.local was not found or could not be read.')
}

for (const key of requiredFirebaseKeys) {
  if (!env[key]) failures.push(`${key} is missing in .env.local.`)
}

if (env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_PROJECT_ID !== 'hanyustart-ai') {
  failures.push('Unexpected Firebase project ID for AI verification.')
}

if (failures.length > 0) {
  console.error('AI Logic verification failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('AI Logic source/env verification passed.')
console.log('Firebase AI Logic provider call is intentionally not executed from Node.')
console.log('Manual browser AI Tutor test is required after login.')
