import { existsSync, readFileSync } from 'node:fs'

const requiredFiles = [
  'src/services/firestore/admin-topic-service.js',
  'src/services/firestore/admin-lesson-service.js',
  'src/services/firestore/admin-vocabulary-service.js',
  'src/services/firestore/admin-sentence-pattern-service.js',
  'src/services/firestore/admin-dialogue-service.js',
  'src/services/firestore/admin-question-service.js',
  'src/services/firestore/notification-service.js',
  'src/stores/admin-cms.store.js',
  'src/stores/notification.store.js',
  'src/components/notifications/NotificationBell.vue',
  'src/views/admin/AdminLessonEditorView.vue',
  'src/views/admin/AdminLessonPreviewView.vue',
  'firestore.rules',
]

const filesThatMustNotUseMocks = [
  'src/views/admin/AdminTopicsView.vue',
  'src/views/admin/AdminLessonsView.vue',
  'src/views/admin/LessonEditorView.vue',
  'src/views/admin/LessonPreviewView.vue',
]

const failures = []

for (const file of requiredFiles) {
  if (!existsSync(file)) failures.push(`${file} is missing.`)
}

for (const file of filesThatMustNotUseMocks) {
  if (existsSync(file) && readFileSync(file, 'utf8').includes('../../mocks/')) {
    failures.push(`${file} still imports mocks.`)
  }
}

const rules = existsSync('firestore.rules') ? readFileSync('firestore.rules', 'utf8') : ''
for (const expected of ['match /topics/{topicId}', 'match /lessons/{lessonId}', 'match /notifications/{notificationId}', 'isActiveAdmin()']) {
  if (!rules.includes(expected)) failures.push(`firestore.rules is missing ${expected}.`)
}

const sourceFiles = [
  ...requiredFiles.filter((file) => file.startsWith('src/')),
  ...filesThatMustNotUseMocks,
]

for (const file of sourceFiles) {
  if (existsSync(file) && readFileSync(file, 'utf8').includes('firebase/storage')) {
    failures.push(`${file} imports Firebase Storage.`)
  }
}

if (failures.length > 0) {
  console.error('Phase 5 source check failed:')
  for (const failure of failures) console.error(`- ${failure}`)
  process.exit(1)
}

console.log('Phase 5 source check passed.')
