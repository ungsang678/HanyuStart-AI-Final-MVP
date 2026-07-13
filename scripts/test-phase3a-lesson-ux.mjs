import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const source=readFileSync('src/views/app/LessonDetailView.vue','utf8')
for(const marker of ['lesson-section-nav','lesson-vocabulary','lesson-patterns','lesson-dialogues','lesson-practice','lesson-quiz','Quiz tốt nhất','Lần học gần nhất','Đã luyện']) assert.ok(source.includes(marker),marker+' is rendered')
assert.doesNotMatch(source,/đang đọc từ Firestore|Firestore/i)
console.log('PASS test:phase3a-lesson-ux')
