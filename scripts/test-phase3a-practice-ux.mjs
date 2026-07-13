import assert from 'node:assert/strict'
import { selectPracticeSession } from '../src/services/learning/practice-rotation-service.js'
import { practiceMasteryLabel, practiceSelectionLabel } from '../src/services/learning/practice-presentation-service.js'
const questions=[{id:'weak',lessonId:'l',skillType:'vocabulary'},{id:'fresh',lessonId:'l',skillType:'vocabulary'}]
const session=selectPracticeSession({questions,masteryByQuestionId:{weak:{totalAttempts:1,masteryStatus:'weak'}},maxQuestions:2,sessionId:'s'})
assert.equal(session.questions[0].id,'weak');assert.equal(practiceMasteryLabel('weak'),'Đang yếu');assert.equal(practiceSelectionLabel('review_due'),'Cần ôn lại')
const view=await import('node:fs').then(({readFileSync})=>readFileSync('src/views/app/PracticeView.vue','utf8'))
assert.match(view,/Phiên luyện tập/);assert.match(view,/Hoàn thành lượt luyện/);assert.doesNotMatch(view,/PandaPracticePanel|cloudflare_workers_ai|\/vocabulary/)
console.log('PASS test:phase3a-practice-ux')
