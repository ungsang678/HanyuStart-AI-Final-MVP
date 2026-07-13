import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askHanyuPanda, previewHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'
const view=readFileSync('src/views/app/AiTutorView.vue','utf8')
assert.doesNotMatch(view,/PandaModeSwitch|PandaPracticePanel|activeMode/)
assert.match(view,/PandaLookupPanel/)
const trusted=await previewHanyuPanda({message:'trà',userId:'test',context:{},adapter:null})
assert.equal(trusted.intent,'vocabulary');assert.equal(trusted.externalAiUsed,false)
const translation=await askHanyuPanda({message:'dịch tôi thích uống trà',adapter:{officialVocabularyEntries:[],firestoreApi:{}}})
assert.equal(translation.intent,'translation');assert.equal(translation.externalAiUsed,false)
console.log('PASS test:phase3a-ai-simplification')
