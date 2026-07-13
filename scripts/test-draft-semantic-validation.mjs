import assert from 'node:assert/strict'
import { validateVocabularyCandidate } from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'
const valid = validateVocabularyCandidate({ hanzi: '\u4e0b\u96e8', pinyin: 'xi\u00e0y\u01d4', meaningVi: 'tr\u1eddi m\u01b0a', wordType: 'verb', examples: [{ zh: '\u4eca\u5929\u4e0b\u96e8\u4e86\u3002', pinyin: 'J\u012bnti\u0101n xi\u00e0y\u01d4 le.', vi: 'H\u00f4m nay tr\u1eddi m\u01b0a.' }] }, { query: 'tr\u1eddi m\u01b0a' })
assert.equal(valid.accepted, true)
assert.equal(valid.validation.status, 'valid')
for (const [query, raw] of [
  ['hoa h\u1ed3ng', { hanzi: '\u82b1\u7ea2', pinyin: 'hu\u0101 h\u00f3ng', meaningVi: 'hoa h\u1ed3ng', wordType: 'noun', examples: [{ zh: '\u82b1\u7ea2\u5f88\u7f8e\u3002', pinyin: 'Hu\u0101h\u00f3ng h\u011bn m\u011bi.', vi: 'Hoa h\u1ed3ng r\u1ea5t \u0111\u1eb9p.' }] }],
  ['b\u1ecdsng', { hanzi: '\u5175', pinyin: 'b\u012bng', meaningVi: 'b\u1ecdsng', wordType: 'noun', examples: [{ zh: '\u4ed6\u662f\u58eb\u5175\u3002', pinyin: 'T\u0101 sh\u00ec sh\u00ecb\u012bng.', vi: 'Anh \u1ea5y l\u00e0 binh s\u0129.' }] }],
  ['qu\u1ea3 d\u01b0a', { hanzi: '\u897f\u74dc', pinyin: 'x\u012bgu\u0101', meaningVi: 'd\u01b0a h\u1ea5u', wordType: 'noun', examples: [{ zh: '\u6211\u559c\u6b22\u897f\u74dc\u3002', pinyin: 'W\u01d2 x\u01d0huan x\u012bgu\u0101.', vi: 'T\u00f4i th\u00edch d\u01b0a h\u1ea5u.' }] }],
]) {
  const result = validateVocabularyCandidate(raw, { query })
  assert.equal(result.accepted, false, query)
  assert.equal(['requires_review', 'meaning_mismatch'].includes(result.validation.status), true, query)
  if (result.validation.status === 'requires_review') assert.equal(result.validation.semanticReviewRequired, true, query)
}
console.log('PASS test:draft-semantic-validation')
