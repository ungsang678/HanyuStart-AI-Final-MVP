import assert from 'node:assert/strict'
import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'
let calls = 0
globalThis.fetch = async () => { calls += 1; throw new Error('unexpected external call') }
const adapter = { officialVocabularyEntries: [], firestoreApi: {} }
const cases = ['c\u1ea7u v\u1ed3ng', 'tr\u00e0 s\u1eefa \u00edt \u0111\u01b0\u1eddng']
for (const message of cases) {
  const answer = await askHanyuPanda({ message, adapter })
  assert.equal(answer.status, 'fallback', message)
  assert.equal(answer.source, 'safe_fallback', message)
  assert.equal(answer.data?.vocabulary?.hanzi || null, null, message)
}
const tea = await askHanyuPanda({ message: 'tr\u00e0', adapter })
assert.equal(tea.data.vocabulary.hanzi, '\u8336')
assert.equal(calls, 0)
console.log('PASS test:trusted-lookup-correctness')
