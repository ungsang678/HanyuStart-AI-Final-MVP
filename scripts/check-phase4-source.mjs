import { existsSync, readFileSync } from 'node:fs'

const requiredFiles = [
  'src/services/firestore/progress-service.js',
  'src/services/firestore/quiz-service.js',
  'src/services/learning/answer-evaluator.js',
  'src/stores/progress.store.js',
  'src/stores/quiz.store.js',
  'src/composables/usePracticeSession.js',
  'firestore.rules',
]

const failures = []

for (const file of requiredFiles) {
  if (!existsSync(file)) failures.push(`${file} is missing.`)
}

const rules = existsSync('firestore.rules') ? readFileSync('firestore.rules', 'utf8') : ''
for (const expected of ['progress', 'quizAttempts', 'bestScore >= resource.data.bestScore']) {
  if (!rules.includes(expected)) failures.push(`firestore.rules is missing ${expected}.`)
}

if (failures.length > 0) {
  console.error('Phase 4 source check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Phase 4 source check passed.')
