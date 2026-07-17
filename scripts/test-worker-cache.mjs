import assert from 'node:assert/strict'

import {
  FIXED_AI_MODEL,
  RESPONSE_SCHEMA_VERSION,
  VOCABULARY_PROMPT_VERSION,
  WORKER_CACHE_TTL_SECONDS,
  createWorker,
} from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  VOCABULARY_VALIDATOR_VERSION,
} from '../shared/hanyu-panda/vocabulary-validation-core.js'
import {
  TEST_ORIGIN,
  buildCanonical,
  createMemoryCache,
  createWorkerEnv,
  quietDependencies,
  readJson,
  vocabularyBody,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

const secondOrigin = 'https://hanyustart-ai.web.app'
const cache = createMemoryCache()
const aiCalls = []
const env = createWorkerEnv({
  aiCalls,
  origins: `${TEST_ORIGIN},${secondOrigin}`,
})
const worker = createWorker(quietDependencies({ cache }))

const first = await worker.fetch(vocabularyRequest(), env)
assert.equal(first.status, 200)
assert.equal((await readJson(first)).cache.hit, false)
assert.equal(cache.calls.put.length, 1)
assert.equal(cache.calls.put[0].ttlSeconds, WORKER_CACHE_TTL_SECONDS)

const cacheKey = cache.calls.put[0].key
assert.match(cacheKey, /\/vocabulary/)
assert.match(cacheKey, new RegExp(FIXED_AI_MODEL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
assert.match(cacheKey, new RegExp(VOCABULARY_PROMPT_VERSION))
assert.match(cacheKey, new RegExp(`\\|${RESPONSE_SCHEMA_VERSION}\\|${VOCABULARY_VALIDATOR_VERSION}$`))
assert.doesNotMatch(cacheKey, /learner-1|test\.token|dâu tây|learner@example\.com/u)

const second = await worker.fetch(vocabularyRequest({ origin: secondOrigin }), env)
assert.equal(second.status, 200)
const secondBody = await readJson(second)
assert.equal(secondBody.cache.hit, true)
assert.equal(secondBody.cache.layer, 'worker')
assert.equal(secondBody.externalAiUsed, false)
assert.equal(second.headers.get('access-control-allow-origin'), secondOrigin)
assert.equal(aiCalls.length, 1, 'validated repeat must not call AI')

const invalidCache = createMemoryCache()
const invalidAiCalls = []
const invalidWorker = createWorker(quietDependencies({ cache: invalidCache }))
const invalidResponse = await invalidWorker.fetch(vocabularyRequest(), createWorkerEnv({
  aiCalls: invalidAiCalls,
  aiResult: {
    response: {
      hanzi: '手',
      pinyin: 'shǒu',
      meaningVi: 'tay',
      wordType: 'noun',
      examples: [{ zh: '这是我的手。', pinyin: 'Zhè shì wǒ de shǒu.', vi: 'Đây là tay.' }],
      confidence: 'high',
    },
  },
}))
assert.equal(invalidResponse.status, 422)
assert.equal(invalidCache.calls.put.length, 0)

const reviewCache = createMemoryCache()
const reviewWorker = createWorker(quietDependencies({ cache: reviewCache }))
const unknownCanonical = buildCanonical('món thử nghiệm')
const reviewResponse = await reviewWorker.fetch(vocabularyRequest({
  body: vocabularyBody({ query: unknownCanonical }),
}), createWorkerEnv({
  aiResult: {
    response: {
      hanzi: '测试菜',
      pinyin: 'cèshì cài',
      meaningVi: 'món thử nghiệm',
      wordType: 'noun',
      examples: [{ zh: '这是测试菜。', pinyin: 'Zhè shì cèshì cài.', vi: 'Đây là món thử nghiệm.' }],
      confidence: 'low',
    },
  },
}))
assert.equal(reviewResponse.status, 202)
assert.equal(reviewCache.calls.put.length, 0)

const corruptCache = createMemoryCache()
const corruptAiCalls = []
const corruptWorker = createWorker(quietDependencies({ cache: corruptCache }))
const canonical = buildCanonical()
const syntheticKey = [
  '/vocabulary',
  canonical.queryHash,
  canonical.direction,
  FIXED_AI_MODEL,
  VOCABULARY_PROMPT_VERSION,
  RESPONSE_SCHEMA_VERSION,
  VOCABULARY_VALIDATOR_VERSION,
].join('|')
corruptCache.values.set(syntheticKey, {
  candidate: { hanzi: '伪造', privileged: true },
})
const corruptResponse = await corruptWorker.fetch(vocabularyRequest(), createWorkerEnv({
  aiCalls: corruptAiCalls,
}))
assert.equal(corruptResponse.status, 200)
assert.equal(corruptAiCalls.length, 1, 'corrupt cache value must be ignored')

console.log('PASS test-worker-cache')
