import assert from 'node:assert/strict'
import worker, { __test__ as workerTest } from '../workers/hanyu-panda-ai-proxy/src/index.js'
import { validateVocabularyCandidate } from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'

const valid = validateVocabularyCandidate({
  hanzi: '豆浆',
  pinyin: 'dòujiāng',
  meaningVi: 'sữa đậu nành',
  partOfSpeech: 'noun',
  examples: [{ zh: '我喝豆浆。', pinyin: 'Wǒ hē dòujiāng.', vi: 'Tôi uống sữa đậu nành.' }],
  confidence: 'high',
}, { query: 'sữa đậu nành' })
assert.equal(valid.accepted, true, 'valid fixture accepted')
assert.equal(valid.validation.status, 'valid', 'valid fixture status')

const invalidFixture = {
  hanzi: '酸奶紫米',
  pinyin: 'sữa đậu nành',
  meaningVi: 'sữa chua nếp cẩm',
  partOfSpeech: 'noun',
  examples: [
    { zh: '我喝酸奶紫米。', pinyin: 'sữa đậu nành', vi: 'Tôi uống sữa chua nếp cẩm.' },
    { zh: '我喝酸奶紫米。', pinyin: 'sữa đậu nành', vi: 'Tôi uống sữa chua nếp cẩm.' },
  ],
  confidence: 'high',
}

const invalid = validateVocabularyCandidate(invalidFixture, { query: 'sữa đậu nành' })
assert.equal(invalid.accepted, false, 'invalid fixture rejected')
assert.ok(invalid.validation.errors.includes('invalid_pinyin'), 'invalid pinyin detected')
assert.ok(invalid.validation.errors.includes('meaning_mismatch'), 'meaning mismatch detected')
assert.ok(invalid.validation.errors.includes('duplicate_examples'), 'duplicate examples detected')

const workerInvalid = workerTest.validateVocabularyCandidate(invalidFixture, 'sữa đậu nành')
assert.equal(workerInvalid.accepted, false, 'worker validator rejects invalid fixture')
assert.ok(workerInvalid.validation.errors.includes('invalid_pinyin'), 'worker invalid pinyin')

let inferenceCalls = 0
const healthResponse = await worker.fetch(new Request('https://hanyu-panda-ai-proxy.hanyustart.workers.dev/health', { method: 'GET' }), {
  AI: { run: async () => { inferenceCalls += 1; return '{}' } },
})
assert.equal(healthResponse.status, 200, 'health status 200')
const healthJson = await healthResponse.json()
assert.equal(healthJson.ok, true, 'health ok')
assert.equal(healthJson.status, 'healthy', 'health status payload')
assert.equal(healthJson.service, 'hanyu-panda-ai-proxy', 'health service')
assert.equal(healthJson.provider, 'cloudflare_workers_ai', 'health provider')
assert.equal(healthJson.bindingConfigured, true, 'health binding configured')
assert.equal(inferenceCalls, 0, 'health inference call count')

const modelText = JSON.stringify(invalidFixture)
const parsedInvalid = workerTest.parseModelOutput(modelText, 'sữa đậu nành')
assert.equal(parsedInvalid.ok, false, 'worker parse rejects semantically invalid output')
assert.equal(parsedInvalid.error, 'invalid_model_response', 'worker invalid error')

console.table([
  { fixture: 'valid soy milk', accepted: valid.accepted, errors: valid.validation.errors.join(',') },
  { fixture: 'invalid observed-like output', accepted: invalid.accepted, errors: invalid.validation.errors.join(',') },
  { fixture: 'worker /health', accepted: healthResponse.status === 200, errors: `inferenceCalls=${inferenceCalls}` },
])
console.log('PASS test:ai-validation')
