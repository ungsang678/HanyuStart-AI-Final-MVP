import assert from 'node:assert/strict'

import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'
import { isExternalVocabularyEligible } from '../src/services/ai/hanyu-panda/panda-external-ai-eligibility.js'
import { PANDA_INTENTS_CANONICAL, PANDA_SOURCES } from '../src/services/ai/hanyu-panda/panda-contract.js'

const WORKER_ORIGIN = 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev'
const WORKER_VOCABULARY_URL = `${WORKER_ORIGIN}/vocabulary`
const WORKER_HEALTH_URL = `${WORKER_ORIGIN}/health`
const HEALTH_TIMEOUT_MS = 10000
const VOCABULARY_TIMEOUT_MS = 30000

async function fetchWithTimeout(url, options = {}, timeoutMs = HEALTH_TIMEOUT_MS) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

async function readJson(response) {
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`Expected JSON response from ${response.url}; status=${response.status}; body=${text.slice(0, 200)}`)
  }
}

const healthResponse = await fetchWithTimeout(WORKER_HEALTH_URL, {
  method: 'GET',
  headers: { Origin: 'https://hanyustart-ai.web.app' },
})
assert.equal(healthResponse.status, 200, 'GET /health status')
const health = await readJson(healthResponse)
assert.equal(health.ok, true, 'health ok')
assert.equal(health.service, 'hanyu-panda-ai-proxy')
assert.equal(health.provider, PANDA_SOURCES.CLOUDFLARE_WORKERS_AI)
assert.equal(typeof health.bindingConfigured, 'boolean', 'health bindingConfigured boolean')
assert.ok(health.requestId, 'health requestId present')
assert.equal(Object.prototype.hasOwnProperty.call(health, 'accountId'), false, 'health must not expose account ID')
assert.equal(Object.prototype.hasOwnProperty.call(health, 'secret'), false, 'health must not expose secrets')

const vocabularyResponse = await fetchWithTimeout(WORKER_VOCABULARY_URL, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Origin: 'https://hanyustart-ai.web.app',
  },
  body: JSON.stringify({ type: 'vocabulary_lookup', query: '咖啡' }),
}, VOCABULARY_TIMEOUT_MS)
const vocabulary = await readJson(vocabularyResponse)
assert.ok([200, 422].includes(vocabularyResponse.status), `unexpected /vocabulary status ${vocabularyResponse.status}`)
assert.equal(vocabulary.provider, PANDA_SOURCES.CLOUDFLARE_WORKERS_AI, 'vocabulary provider contract')
assert.ok(vocabulary.requestId, 'vocabulary requestId present')
if (vocabularyResponse.status === 200) {
  assert.equal(vocabulary.ok, true, 'valid Worker output ok')
  assert.ok(vocabulary.data?.hanzi, 'valid output has hanzi')
  assert.equal(vocabulary.validation?.status, 'valid', 'valid output semantic validation')
} else {
  assert.equal(vocabulary.ok, false, 'invalid provider output is not success')
  assert.ok(vocabulary.error, 'invalid provider output has error')
}

let localWorkerCalls = 0
globalThis.fetch = async (url) => {
  if (String(url).includes('/vocabulary')) localWorkerCalls += 1
  throw new Error('Local short-circuit case must not call Worker')
}

const adapter = {
  officialVocabularyEntries: [
    { lessonId: 'lesson-official', lessonStatus: 'published', hanzi: '山竹', pinyin: 'shānzhú', meaningVi: 'măng cụt', wordType: 'noun' },
  ],
  firestoreApi: {},
}

const shortCircuitCases = [
  { input: 'măng cụt', source: PANDA_SOURCES.OFFICIAL_FIRESTORE, label: 'official hit' },
  { input: 'trà', source: PANDA_SOURCES.BUNDLED_KNOWLEDGE, label: 'bundled hit' },
  { input: 'dịch tôi thích uống trà', intent: PANDA_INTENTS_CANONICAL.TRANSLATION, label: 'translation' },
  { input: 'giải thích mẫu câu 我想 + động từ', intent: PANDA_INTENTS_CANONICAL.GRAMMAR, label: 'grammar' },
  { input: 'ôn tập hôm nay', mode: 'practice', label: 'practice/review' },
  { input: '', label: 'empty' },
]

for (const item of shortCircuitCases) {
  const before = localWorkerCalls
  const answer = await askHanyuPanda({ message: item.input, userId: null, adapter })
  assert.equal(localWorkerCalls - before, 0, `${item.label}: Worker call count`)
  if (item.source) assert.equal(answer.source, item.source, `${item.label}: source`)
  if (item.intent) assert.equal(answer.intent, item.intent, `${item.label}: intent`)
  if (item.mode) assert.equal(answer.mode, item.mode, `${item.label}: mode`)
}

assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.VOCABULARY, candidate: 'sầu riêng', officialHit: true }).eligible, false, 'official hit blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.VOCABULARY, candidate: 'sầu riêng', bundledHit: true }).eligible, false, 'bundled hit blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.VOCABULARY, candidate: 'sầu riêng', pendingDraftHit: true }).eligible, false, 'pending draft blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.TRANSLATION, candidate: 'tôi thích uống trà' }).eligible, false, 'translation blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.GRAMMAR, candidate: '我想 + động từ' }).eligible, false, 'grammar blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.PRACTICE, candidate: 'ôn tập' }).eligible, false, 'practice blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.VOCABULARY, candidate: '' }).eligible, false, 'empty blocks Worker')
assert.equal(isExternalVocabularyEligible({ intent: PANDA_INTENTS_CANONICAL.VOCABULARY, candidate: 'sầu riêng' }).eligible, true, 'eligible miss can call Worker at most once')

console.log('PASS test:ai-connectivity')