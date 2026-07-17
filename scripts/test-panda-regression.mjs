import assert from 'node:assert/strict'
import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

let externalCalls = 0
globalThis.fetch = async () => {
  externalCalls += 1
  throw new Error('External AI must not be called by deterministic regression cases')
}

const adapter = { officialVocabularyEntries: [], firestoreApi: {} }

const cases = [
  { input: 'tra từ trà', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '茶', externalCalls: 0 },
  { input: 'trà', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '茶', externalCalls: 0 },
  { input: '茶', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '茶', externalCalls: 0 },
  { input: 'tra từ 今天', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '今天', externalCalls: 0 },
  { input: 'tra từ 还没', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '还没', externalCalls: 0 },
  { input: 'tra từ 我们', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '我们', answerIncludes: 'chúng', externalCalls: 0 },
  { input: 'tra từ dưa hấu', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '西瓜', externalCalls: 0 },
  { input: 'tra từ đậu đen', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '黑豆', externalCalls: 0 },
  { input: 'sữa đậu nành tiếng Trung là gì', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '豆浆', externalCalls: 0 },
  { input: 'hôm kia', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '前天', externalCalls: 0 },
  { input: '前天', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '前天', externalCalls: 0 },
  { input: 'trời mưa', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '下雨', externalCalls: 0 },
  { input: '下雨', intent: 'vocabulary', source: 'bundled_knowledge', status: 'success', hanzi: '下雨', externalCalls: 0 },
  { input: 'dịch tôi thích uống trà', intent: 'translation', source: 'bundled_knowledge', status: 'success', translated: '我喜欢喝茶。', externalCalls: 0 },
  { input: '我喜欢喝茶 nghĩa là gì', intent: 'translation', source: 'bundled_knowledge', status: 'success', translated: 'Tôi thích uống trà.', externalCalls: 0 },
  { input: 'giải thích mẫu câu 我想 + động từ', intent: 'grammar', source: 'bundled_knowledge', status: 'success', answerIncludes: '我想', notIncludes: '喜欢 dùng để nói', externalCalls: 0 },
  { input: 'hi', intent: 'out_of_scope', status: 'success', externalCalls: 0 },
  { input: 'bóng đá hôm nay thế nào', intent: 'out_of_scope', status: 'fallback', externalCalls: 0 },
  { input: '', intent: 'out_of_scope', status: 'fallback', externalCalls: 0 },
]

function getCardValue(answer, label) {
  return (answer.cards || []).find((card) => card.label === label)?.value || ''
}

const rows = []
for (const item of cases) {
  const before = externalCalls
  const answer = await askHanyuPanda({ message: item.input, userId: null, adapter })
  const after = externalCalls
  const data = answer.data?.vocabulary || answer.data?.draft || {}
  const translated = getCardValue(answer, 'Bản dịch') || answer.data?.translated || ''

  assert.equal(answer.mode, 'lookup', `${item.input}: mode`)
  assert.equal(answer.intent, item.intent, `${item.input}: intent`)
  if (item.source) assert.equal(answer.source, item.source, `${item.input}: source`)
  assert.equal(answer.status, item.status, `${item.input}: status`)
  assert.equal(after - before, item.externalCalls, `${item.input}: external AI call count`)
  if (item.hanzi) assert.equal(data.hanzi, item.hanzi, `${item.input}: hanzi`)
  if (item.translated) assert.equal(translated, item.translated, `${item.input}: translated`)
  if (item.answerIncludes) assert.match(`${answer.answer} ${answer.intro} ${JSON.stringify(answer.cards)}`, new RegExp(item.answerIncludes), `${item.input}: includes`)
  if (item.notIncludes) assert.doesNotMatch(`${answer.answer} ${answer.intro}`, new RegExp(item.notIncludes), `${item.input}: not includes`)
  if (['今天', '还没', '我们'].some((term) => item.input.includes(term))) assert.notEqual(data.hanzi, '茶', `${item.input}: must not return 茶`)

  rows.push({ input: item.input || '(empty)', intent: answer.intent, candidate: answer.meta?.candidate || '', source: answer.source, status: answer.status, externalCalls: after - before })
}

console.table(rows)
console.log('PASS test:panda-regression')
