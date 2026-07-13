import { existsSync } from 'node:fs'
import { dirname, delimiter, join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

const projectId = 'hanyustart-ai'

const javaBinCandidates = [
  'C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.11.10-hotspot\\bin',
  'C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.5.11-hotspot\\bin',
  process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin') : '',
  'C:\\Program Files\\Microsoft\\jdk-17.0.8.101-hotspot\\bin',
  'C:\\Program Files\\Microsoft\\jdk-11.0.16.101-hotspot\\bin',
].filter(Boolean)

const javaBin = javaBinCandidates.find((candidate) => existsSync(join(candidate, process.platform === 'win32' ? 'java.exe' : 'java')))

if (!javaBin) {
  console.error('Java was not found. Install JDK 21 or set JAVA_HOME before running RTDB Emulator tests.')
  process.exit(1)
}

const env = {
  ...process.env,
  JAVA_HOME: dirname(javaBin),
}

const currentPath = env.Path || env.PATH || ''
env.Path = [javaBin, currentPath].filter(Boolean).join(delimiter)
env.PATH = env.Path
delete env.DEBUG
delete env.FIREBASE_DEBUG

const javaCheck = spawnSync('java', ['-version'], {
  env,
  encoding: 'utf8',
})

if (javaCheck.status !== 0) {
  process.stderr.write(javaCheck.stderr || javaCheck.stdout || '')
  console.error(`Java check failed with exit code ${javaCheck.status}.`)
  process.exit(javaCheck.status || 1)
}

const emulatorArgs = [
  'emulators:exec',
  '--project',
  projectId,
  '--only',
  'database',
  process.platform === 'win32'
    ? 'node tests\\rtdb-image-avatar.rules.test.mjs'
    : 'node tests/rtdb-image-avatar.rules.test.mjs',
]

const child = process.platform === 'win32'
  ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'firebase.cmd', ...emulatorArgs], {
      env,
      stdio: 'inherit',
      shell: false,
    })
  : spawn('firebase', emulatorArgs, {
      env,
      stdio: 'inherit',
      shell: false,
    })

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`RTDB Emulator test process exited by signal ${signal}.`)
    process.exit(1)
  }
  process.exit(code || 0)
})
