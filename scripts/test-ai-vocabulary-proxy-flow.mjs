import assert from 'node:assert/strict'

import { answerVocabularyLookupWithAiFallback } from '../src/services/ai/hanyu-panda/panda-dictionary-service.js'
import { callAiVocabularyLookup } from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'

let capturedRequest = null
const providerResult = await callAiVocabularyLookup('mặt trời', {
  getCurrentUser: () => ({
    getIdToken: async () => 'test-firebase-id-token',
  }),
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
          pinyin: 'tàiyáng',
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
assert.equal(
  capturedRequest.options.headers.get('X-Request-ID'),
  JSON.parse(capturedRequest.options.body).requestId,
)
assert.equal(JSON.parse(capturedRequest.options.body).type, 'vocabulary_lookup')

let workerCalls = 0
let draftWrites = 0
let capturedDraftPayload = null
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
      capturedDraftPayload = payload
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
assert.equal(draftWrites, 1, 'accepted external output schedules one admin review draft')
assert.equal(capturedDraftPayload.aiProvider, 'cloudflare_workers_ai')
assert.equal(capturedDraftPayload.engine, 'cloudflare_workers_ai')
assert.equal(answer.ok, true)
assert.equal(answer.source, 'cloudflare_workers_ai')
assert.equal(answer.status, 'success')
assert.equal(answer.validation.status, 'valid')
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

let failedAdapterAttempts = 0
const adapterFailureAnswer = await answerVocabularyLookupWithAiFallback({
  message: 'mặt trời',
  entities: { vietnameseText: 'mặt trời', primaryChineseTerm: '' },
  userId: 'learner-1',
  dependencies: {
    findOfficialVocabulary: async () => [],
    findPendingDraft: async () => null,
    callExternalVocabularyAi: async () => providerResult,
    createPendingDraft: async () => {
      failedAdapterAttempts += 1
      throw Object.assign(
        new Error('Missing or insufficient permissions.'),
        {
          code: 'permission-denied',
          operation: 'create_draft_transaction',
        },
      )
    },
  },
})

// Draft persistence is intentionally non-blocking for the learner response.
// Wait one macrotask so the fire-and-forget adapter promise can reject and be handled.
await new Promise((resolve) => setTimeout(resolve, 0))
assert.equal(failedAdapterAttempts, 1, 'the real persistence adapter path is attempted once')
assert.equal(adapterFailureAnswer.ok, true, 'draft persistence failure must not downgrade a valid learner result')
assert.equal(adapterFailureAnswer.source, 'cloudflare_workers_ai')
assert.equal(adapterFailureAnswer.status, 'success')
assert.equal(adapterFailureAnswer.meta.draftPersistenceFailed, true)
assert.equal(adapterFailureAnswer.meta.draftPersistenceOperation, 'create_draft_transaction')
assert.equal(adapterFailureAnswer.meta.draftPersistenceErrorCode, 'permission-denied')
assert.match(
  adapterFailureAnswer.meta.draftPersistenceErrorMessage,
  /Missing or insufficient permissions/,
)

let reviewDraftWrites = 0
const reviewAnswer = await answerVocabularyLookupWithAiFallback({
  message: 'chị dâu',
  entities: { vietnameseText: 'chị dâu', primaryChineseTerm: '' },
  userId: 'learner-1',
  dependencies: {
    findOfficialVocabulary: async () => [],
    findPendingDraft: async () => null,
    callExternalVocabularyAi: async () => ({
      ...providerResult,
      ok: false,
      status: 'requires_review',
      eligibleForDraft: true,
      data: {
        hanzi: '嫂子',
        pinyin: 'sǎozi',
        meaningVi: 'vợ của anh trai',
        wordType: 'noun',
        examples: [],
        confidence: 'medium',
      },
      validation: {
        status: 'requires_review',
        errors: [],
        warnings: ['trusted_evidence_missing', 'examples_missing'],
        reasonCodes: ['trusted_evidence_missing', 'examples_missing', 'requires_review'],
      },
    }),
    createPendingDraft: async (payload) => {
      reviewDraftWrites += 1
      return { id: 'draft-chi-dau', ...payload.aiResult }
    },
  },
})
await new Promise((resolve) => setTimeout(resolve, 0))
assert.equal(reviewDraftWrites, 1, 'requires-review candidate is retained through the persistence adapter')
assert.equal(reviewAnswer.status, 'pending_review')
assert.equal(reviewAnswer.source, 'cloudflare_workers_ai')

console.log('PASS verify:ai-vocabulary-proxy')
