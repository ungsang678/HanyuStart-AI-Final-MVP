import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const files = [
  'src/components/ai/panda/PandaPracticePanel.vue',
  'src/views/app/LessonDetailView.vue',
  'src/views/app/ProgressView.vue',
  'src/views/admin/AdminAiUsageView.vue',
]
for (const file of files) {
  const content = readFileSync(file, 'utf8')
  assert.equal(/[\u00c3\u00c2\ufffd]/.test(content), false, file + ': mojibake label')
  assert.equal(content.includes('đang đọc từ Firestore'), false, file + ': implementation detail leaked')
}
console.log('PASS check:utf8-labels')
