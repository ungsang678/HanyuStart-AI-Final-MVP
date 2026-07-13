import assert from 'node:assert/strict'

import { answerVocabularyLookupWithAiFallback } from '../src/services/ai/hanyu-panda/panda-dictionary-service.js'
import { callAiVocabularyLookup } from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'

let capturedRequest = null
const providerResult = await callAiVocabularyLookup('mặt trời', {
  fetchImpl: async (url, options) => {
    capturedRequest = { url, options }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        provider: 'cloudflare_workers_ai',
        model: 'test-model',
        requestId: 'worker-test-request',
        externalAiUsed: true,
        latencyMs: 5,
        data: {
          hanzi: '太阳',
          pinyin: 'tài yáng',
          meaningVi: 'mặt trời',
          wordType: 'noun',
          examples: [{ zh: '今天有太阳。', pinyin: 'Jīntiān yǒu tàiyáng.', vi: 'Hôm nay có mặt trời.' }],
          confidence: 'high',
        },
      }),
    }
  },
})

assert.equal(providerResult.ok, true, 'valid Worker payload reaches frontend validator')
assert.equal(providerResult.validation.status, 'valid')
assert.equal(providerResult.requestId, 'worker-test-request')
assert.equal(providerResult.externalAiUsed, true)
assert.match(capturedRequest.url, /\/vocabulary$/, 'frontend provider resolves the vocabulary endpoint exactly once')
assert.equal(capturedRequest.options.method, 'POST')
assert.equal(JSON.parse(capturedRequest.options.body).type, 'vocabulary_lookup')

let workerCalls = 0
let draftWrites = 0
const answer = await answerVocabularyLookupWithAiFallback({
  message: 'mặt trời',
  entities: { vietnameseText: 'mặt trời', primaryChineseTerm: '' },
  userId: 'learner-1',
  dependencies: {
    findOfficialVocabulary: async () => { throw Object.assign(new Error('read denied'), { code: 'permission-denied' }) },
    findPendingDraft: async () => { throw Object.assign(new Error('cache unavailable'), { code: 'unavailable' }) },
    callExternalVocabularyAi: async () => {
      workerCalls += 1
      return providerResult
    },
    createPendingDraft: async (payload) => {
      draftWrites += 1
      return {
        id: 'draft-mat-troi',
        query: payload.query,
        normalizedQuery: payload.normalizedQuery,
        ...payload.aiResult,
        confidence: 'high',
        validation: payload.validation,
      }
    },
  },
})

assert.equal(workerCalls, 1, 'preflight errors do not hide a valid eligible Worker call')
assert.equal(draftWrites, 1, 'accepted external output creates one pending draft')
assert.equal(answer.source, 'pending_draft')
assert.equal(answer.status, 'pending_review')
assert.equal(answer.meta.externalAiUsed, true)
assert.equal(answer.meta.requestId, 'worker-test-request')

let invalidDraftWrites = 0
const invalid = await answerVocabularyLookupWithAiFallback({
  message: 'mặt trời',
  entities: { vietnameseText: 'mặt trời', primaryChineseTerm: '' },
  userId: 'learner-1',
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
    createPendingDraft: async () => { invalidDraftWrites += 1 },
  },
})

assert.equal(invalid.status, 'rejected', 'invalid output is not shown as a trusted result')
assert.equal(invalidDraftWrites, 0, 'invalid output does not create a valid draft')

console.log('PASS verify:ai-vocabulary-proxy')
