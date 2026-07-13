import assert from 'node:assert/strict'
import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'
const adapter = { officialVocabularyEntries: [], firestoreApi: {} }
globalThis.fetch = async () => { throw new Error('translation cannot call worker') }
const cases = [
  ['t\u00f4i th\u00edch u\u1ed1ng tr\u00e0', '\u6211\u559c\u6b22\u559d\u8336\u3002'],
  ['h\u00f4m nay t\u00f4i \u0111i h\u1ecdc', '\u4eca\u5929\u6211\u53bb(?:\u5b66\u6821|\u4e0a\u5b66)\u3002'],
  ['t\u00f4i mu\u1ed1n mua n\u01b0\u1edbc', '\u6211\u60f3\u4e70\u6c34\u3002'],
  ['t\u00f4i kh\u00f4ng th\u00edch c\u00e0 ph\u00ea', '\u6211\u4e0d\u559c\u6b22\u5496\u5561\u3002'],
  ['\u4f60\u4eca\u5929\u53bb\u5b66\u6821\u5417\uff1f', 'H\u00f4m nay b\u1ea1n c\u00f3 \u0111i h\u1ecdc kh\u00f4ng?'],
  ['\u6211\u60f3\u4e70\u4e00\u676f\u5976\u8336\u3002', 'T\u00f4i mu\u1ed1n mua m\u1ed9t c\u1ed1c tr\u00e0 s\u1eefa.'],
]
for (const [message, expected] of cases) {
  const answer = await askHanyuPanda({ message, adapter })
  assert.equal(answer.intent, 'translation', message)
  assert.equal(answer.status, 'success', message)
  assert.match(JSON.stringify(answer.cards), new RegExp(expected))
  assert.equal(answer.draftId || null, null)
}
console.log('PASS test:panda-translation-correctness')
