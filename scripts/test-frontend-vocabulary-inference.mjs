import assert from 'node:assert/strict'

import { answerVocabularyLookupWithAiFallback } from '../src/services/ai/hanyu-panda/panda-dictionary-service.js'
import { callAiVocabularyLookup } from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'

const WORKER_ORIGIN = 'https://hanyu-panda-ai-proxy.hanyustart.workers.dev'
const TEST_ORIGIN = 'http://127.0.0.1:5175'
const PREVIEW_ORIGIN = 'https://hanyustart-ai--phase2-ai-final.web.app'

async function readJson(response) {
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`Expected Worker JSON; status=${response.status}; body=${text.slice(0, 160)}`)
  }
}

const healthResponse = await fetch(`${WORKER_ORIGIN}/health`, {
  headers: { Origin: TEST_ORIGIN },
})
assert.equal(healthResponse.status, 200, 'live Worker health')
assert.equal(healthResponse.headers.get('access-control-allow-origin'), TEST_ORIGIN, 'test-origin CORS')
const health = await readJson(healthResponse)
assert.equal(health.ok, true)
assert.equal(health.bindingConfigured, true, 'live AI binding configured')
assert.ok(health.requestId)

const previewPreflight = await fetch(`${WORKER_ORIGIN}/vocabulary`, {
  method: 'OPTIONS',
  headers: { Origin: PREVIEW_ORIGIN },
})
assert.equal(previewPreflight.status, 204, 'strict project preview origin allowed')
assert.equal(previewPreflight.headers.get('access-control-allow-origin'), PREVIEW_ORIGIN)

const denied = await fetch(`${WORKER_ORIGIN}/health`, {
  headers: { Origin: 'https://unrelated-project--phase2-ai-final.web.app' },
})
assert.equal(denied.status, 403, 'foreign preview origin denied')

const providerResult = await callAiVocabularyLookup('mặt trời')
assert.equal(providerResult.ok, true, 'real frontend provider accepts the live Worker result')
assert.equal(providerResult.externalAiUsed, true, 'only validated live inference is marked external')
assert.equal(providerResult.provider, 'cloudflare_workers_ai')
assert.equal(providerResult.validation?.status, 'valid')
assert.ok(providerResult.requestId, 'provider returns Worker requestId')
assert.ok(Number.isFinite(providerResult.latencyMs) && providerResult.latencyMs >= 0, 'provider returns measured latency')
assert.match(providerResult.data?.hanzi || '', /[\u4e00-\u9fff]/, 'validated Hanzi present')
assert.equal(providerResult.data?.hanzi, '太阳', 'known beginner term must align with its Hanzi')
assert.equal(providerResult.data?.confidence, 'medium', 'external draft confidence is capped pending review')
assert.ok(providerResult.data?.pinyin)
assert.ok(providerResult.data?.meaningVi)

let providerCalls = 0
let draftCreates = 0
const answer = await answerVocabularyLookupWithAiFallback({
  message: 'mặt trời',
  entities: { vietnameseText: 'mặt trời', primaryChineseTerm: '' },
  userId: 'runtime-evidence-user',
  dependencies: {
    findOfficialVocabulary: async () => { throw Object.assign(new Error('firestore temporarily unavailable'), { code: 'permission-denied' }) },
    findPendingDraft: async () => { throw Object.assign(new Error('draft cache temporarily unavailable'), { code: 'unavailable' }) },
    callExternalVocabularyAi: async () => {
      providerCalls += 1
      return providerResult
    },
    createPendingDraft: async (payload) => {
      draftCreates += 1
      return {
        id: 'draft-runtime-evidence',
        query: payload.query,
        normalizedQuery: payload.normalizedQuery,
        ...payload.aiResult,
        validation: payload.validation,
        confidence: payload.aiResult.confidence || 'medium',
      }
    },
  },
})

assert.equal(providerCalls, 1, 'Firestore preflight/cache failure does not suppress eligible live inference')
assert.equal(draftCreates, 1, 'accepted result creates one pending draft in the controlled write boundary')
assert.equal(answer.source, 'pending_draft')
assert.equal(answer.status, 'pending_review')
assert.equal(answer.meta.externalAiUsed, true)
assert.equal(answer.meta.provider, 'cloudflare_workers_ai')
assert.equal(answer.meta.requestId, providerResult.requestId)

let shortCircuitCalls = 0
const noCall = async () => {
  shortCircuitCalls += 1
  throw new Error('Worker must not be called by a trusted hit')
}
const official = await answerVocabularyLookupWithAiFallback({
  message: 'măng cụt',
  entities: { vietnameseText: 'măng cụt', primaryChineseTerm: '' },
  userId: 'runtime-evidence-user',
  dependencies: {
    findOfficialVocabulary: async () => [{
      id: 'official-mang-cut',
      hanzi: '山竹',
      pinyin: 'shānzhú',
      meaningVi: 'măng cụt',
      wordType: 'noun',
    }],
    findPendingDraft: async () => null,
    callExternalVocabularyAi: noCall,
    createPendingDraft: async () => { throw new Error('not reached') },
  },
})
assert.equal(official.source, 'official_firestore')
assert.equal(shortCircuitCalls, 0, 'official hit makes zero Worker calls')

const bundled = await answerVocabularyLookupWithAiFallback({
  message: 'trà',
  entities: { vietnameseText: 'trà', primaryChineseTerm: '' },
  userId: 'runtime-evidence-user',
  dependencies: {
    findOfficialVocabulary: async () => [],
    findPendingDraft: async () => null,
    callExternalVocabularyAi: noCall,
    createPendingDraft: async () => { throw new Error('not reached') },
  },
})
assert.equal(bundled.source, 'bundled_knowledge')
assert.equal(shortCircuitCalls, 0, 'bundled hit makes zero Worker calls')

const pending = await answerVocabularyLookupWithAiFallback({
  message: 'mặt trăng',
  entities: { vietnameseText: 'mặt trăng', primaryChineseTerm: '' },
  userId: 'runtime-evidence-user',
  dependencies: {
    findOfficialVocabulary: async () => [],
    findPendingDraft: async () => ({
      id: 'draft-moon',
      hanzi: '月亮',
      pinyin: 'yuèliang',
      meaningVi: 'mặt trăng',
      wordType: 'noun',
      reviewStatus: 'pending',
      examples: [],
    }),
    callExternalVocabularyAi: noCall,
    createPendingDraft: async () => { throw new Error('not reached') },
  },
})
assert.equal(pending.source, 'pending_draft')
assert.equal(shortCircuitCalls, 0, 'pending draft hit makes zero Worker calls')

let invalidDraftCreates = 0
const invalid = await answerVocabularyLookupWithAiFallback({
  message: 'mặt trời',
  entities: { vietnameseText: 'mặt trời', primaryChineseTerm: '' },
  userId: 'runtime-evidence-user',
  dependencies: {
    findOfficialVocabulary: async () => [],
    findPendingDraft: async () => null,
    callExternalVocabularyAi: async () => ({
      ok: false,
      error: 'invalid_response',
      requestAttempted: true,
      externalAiUsed: true,
      validation: { status: 'invalid_schema', errors: ['invalid_schema'], warnings: [] },
    }),
    createPendingDraft: async () => { invalidDraftCreates += 1 },
  },
})
assert.equal(invalid.status, 'rejected', 'invalid Worker output becomes rejected safe fallback')
assert.equal(invalidDraftCreates, 0, 'invalid Worker output creates no valid draft')


const rainProviderResult = await callAiVocabularyLookup('tr\u1eddi m\u01b0a')
assert.equal(rainProviderResult.ok, true, 'real frontend provider accepts the live rain result')
assert.equal(rainProviderResult.validation?.status, 'valid', 'rain result passes semantic validation')
assert.match(rainProviderResult.data?.hanzi || '', /\u4e0b\u96e8/, 'rain result aligns with 下雨')
const normalizedRainMeaning = String(rainProviderResult.data?.meaningVi || '')
  .normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
assert.match(normalizedRainMeaning, /mua/, 'rain result meaning remains semantically aligned')
assert.ok(Array.isArray(rainProviderResult.data?.examples) && rainProviderResult.data.examples.length >= 1, 'rain result includes a validated example')

const draftWriteFailure = await answerVocabularyLookupWithAiFallback({
  message: 'm\u1eb7t tr\u1eddi',
  entities: { vietnameseText: 'm\u1eb7t tr\u1eddi', primaryChineseTerm: '' },
  userId: 'runtime-evidence-user',
  dependencies: {
    findOfficialVocabulary: async () => [],
    findPendingDraft: async () => null,
    callExternalVocabularyAi: async () => providerResult,
    createPendingDraft: async () => {
      const error = new Error('draft persistence unavailable')
      error.code = 'permission-denied'
      throw error
    },
  },
})
assert.equal(draftWriteFailure.ok, true, 'validated Worker result stays visible if optional draft persistence fails')
assert.equal(draftWriteFailure.source, 'cloudflare_workers_ai')
assert.equal(draftWriteFailure.status, 'success')
assert.equal(draftWriteFailure.aiDraft, true)
assert.equal(draftWriteFailure.draftId, null)
assert.equal(draftWriteFailure.validation?.status, 'valid')
assert.equal(draftWriteFailure.externalAiUsed, true)

console.log(`PASS test:frontend-vocabulary-inference requestId=${providerResult.requestId} latencyMs=${providerResult.latencyMs}`)
