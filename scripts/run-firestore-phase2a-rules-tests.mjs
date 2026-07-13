import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const jdkCandidates = [
  'C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.11.10-hotspot',
  process.env.JAVA_HOME,
].filter(Boolean)

const javaHome = jdkCandidates.find((candidate) => existsSync(`${candidate}\\bin\\java.exe`))
if (!javaHome) {
  console.error('BLOCKED BY ENVIRONMENT: JDK 21+ not found for Firestore Emulator.')
  process.exit(1)
}

const childEnv = { ...process.env, JAVA_HOME: javaHome, PATH: `${javaHome}\\bin;${process.env.PATH || ''}` }
// Firebase CLI treats DEBUG as a request to print child process environments.
// The rule test only needs Java and PATH, never caller secrets or diagnostics.
delete childEnv.DEBUG
delete childEnv.FIREBASE_DEBUG

const result = spawnSync('cmd.exe', [
  '/c',
  'firebase.cmd',
  'emulators:exec',
  '--only',
  'firestore',
  'node tests/firestore-panda-phase2a.rules.test.mjs',
], {
  stdio: 'inherit',
  shell: false,
  env: childEnv,
})

if (result.error) {
  console.error(result.error)
}
process.exit(result.status ?? 1)




