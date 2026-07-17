import assert from 'node:assert/strict'

import {
  FIXED_AI_MODEL,
  MODEL_CONFIG_VERSION,
  RESPONSE_SCHEMA_VERSION,
  STUDY_TIP_MAX_TOKENS,
  STUDY_TIP_PROMPT_VERSION,
  VOCABULARY_FIRST_MAX_TOKENS,
  VOCABULARY_MAX_ATTEMPTS,
  VOCABULARY_PROMPT_VERSION,
  VOCABULARY_RETRY_MAX_TOKENS,
  __test__,
  createWorker,
} from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  buildCanonical,
  createWorkerEnv,
  quietDependencies,
  readJson,
  validStrawberryResult,
  vocabularyBody,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

const canonical = buildCanonical('dâu tây')
const firstPayload = __test__.buildVocabularyPayload(canonical, { attempt: 1 })
const retryPayload = __test__.buildVocabularyPayload(canonical, { attempt: 2 })

assert.equal(FIXED_AI_MODEL, '@cf/qwen/qwen3-30b-a3b-fp8')
assert.equal(VOCABULARY_FIRST_MAX_TOKENS, 768)
assert.equal(VOCABULARY_RETRY_MAX_TOKENS, 1024)
assert.equal(VOCABULARY_MAX_ATTEMPTS, 2)

for (const payload of [firstPayload, retryPayload]) {
  assert.equal(payload.temperature, 0)
  assert.equal(payload.top_p, 0.1)
  assert.equal(payload.top_k, 10)
  assert.equal(payload.repetition_penalty, 1.05)
  assert.equal(payload.stream, false)
  assert.equal(payload.messages.length, 2)
  assert.equal(payload.messages[0].role, 'system')
  assert.match(payload.messages[0].content, /\/no_think/u)
  assert.doesNotMatch(payload.messages[0].content, /dâu tây/u)
  assert.equal(payload.response_format.type, 'json_schema')
  assert.equal(payload.response_format.json_schema.type, 'object')
  assert.equal(payload.response_format.json_schema.additionalProperties, false)
  assert.equal(payload.response_format.json_schema.properties.examples.minItems, 0)
  assert.equal(payload.response_format.json_schema.properties.examples.maxItems, 1)
  assert.equal(
    payload.response_format.json_schema.properties.examples.items.additionalProperties,
    false,
  )
}

assert.equal(firstPayload.max_tokens, 768)
assert.equal(retryPayload.max_tokens, 1024)
assert.deepEqual(JSON.parse(firstPayload.messages[1].content), {
  direction: 'vi_to_zh',
  query: 'dâu tây',
  instruction: '/no_think Return only valid JSON.',
})
assert.deepEqual(JSON.parse(retryPayload.messages[1].content), {
  direction: 'vi_to_zh',
  query: 'dâu tây',
  instruction: '/no_think Return only the smallest valid JSON object. Omit examples.',
})

const studyPayload = __test__.buildStudyTipPayload({
  facts: {
    targetLessonId: 'lesson-1',
    targetLessonTitle: 'Gia đình',
    reasonCode: 'weak_questions',
    weakQuestionCount: 2,
    reviewDueCount: 1,
    recentIncorrectCount: 1,
    recentQuizScore: 50,
    bestScore: 75,
  },
  allowedAction: { type: 'open_practice', targetId: 'lesson-1' },
})
assert.equal(STUDY_TIP_PROMPT_VERSION, 'panda-study-tip-qwen-v4')
assert.equal(STUDY_TIP_MAX_TOKENS, 256)
assert.equal(studyPayload.temperature, 0)
assert.equal(studyPayload.top_p, 0.1)
assert.equal(studyPayload.max_tokens, STUDY_TIP_MAX_TOKENS)
assert.match(studyPayload.messages[0].content, /\/no_think/u)
assert.match(studyPayload.messages[1].content, /\/no_think/u)
assert.match(studyPayload.messages[0].content, /Do not use numerals/iu)
assert.match(studyPayload.messages[1].content, /Do not invent numbers/iu)
assert.equal(studyPayload.stream, false)
assert.equal(studyPayload.response_format.type, 'json_schema')

const worker = createWorker(quietDependencies())
const aiCalls = []
const env = createWorkerEnv({ aiCalls })
env.AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
env.WORKER_BUILD_ID = 'test-build'
env.ENVIRONMENT = 'test'

const health = await worker.fetch(new Request('https://worker.test/health', {
  headers: { Origin: 'http://127.0.0.1:5175' },
}), env)
const healthBody = await readJson(health)
assert.equal(health.status, 200)
assert.equal(healthBody.buildId, 'test-build')
assert.equal(healthBody.environment, 'test')
assert.equal(healthBody.contractVersion, RESPONSE_SCHEMA_VERSION)
assert.deepEqual(healthBody.promptVersion, {
  vocabulary: VOCABULARY_PROMPT_VERSION,
  studyTip: STUDY_TIP_PROMPT_VERSION,
})
assert.equal(healthBody.modelConfigVersion, MODEL_CONFIG_VERSION)

const success = await worker.fetch(vocabularyRequest(), env)
const successBody = await readJson(success)
assert.equal(success.status, 200)
assert.equal(aiCalls.length, 1)
assert.equal(aiCalls[0].model, FIXED_AI_MODEL)
assert.equal(aiCalls[0].payload.max_tokens, 768)
assert.equal(successBody.attemptCount, 1)
assert.equal(successBody.retryUsed, false)

const stringCalls = []
const stringEnv = createWorkerEnv({
  aiCalls: stringCalls,
  aiResult: { response: JSON.stringify(validStrawberryResult().response) },
})
assert.equal((await worker.fetch(vocabularyRequest(), stringEnv)).status, 200)
assert.equal(stringCalls.length, 1)

const choicesCalls = []
const choicesEnv = createWorkerEnv({
  aiCalls: choicesCalls,
  aiResult: {
    choices: [{ message: { content: JSON.stringify(validStrawberryResult().response) } }],
  },
})
assert.equal((await worker.fetch(vocabularyRequest(), choicesEnv)).status, 200)
assert.equal(choicesCalls.length, 1)

const retryCalls = []
let retryIndex = 0
const retryEnv = createWorkerEnv({
  aiCalls: retryCalls,
  aiRun: async () => {
    retryIndex += 1
    return retryIndex === 1
      ? {
          response: '{"hanzi":"草莓"',
          choices: [{ finish_reason: 'length' }],
        }
      : validStrawberryResult()
  },
})
const recovered = await worker.fetch(vocabularyRequest(), retryEnv)
const recoveredBody = await readJson(recovered)
assert.equal(recovered.status, 200)
assert.equal(retryCalls.length, 2)
assert.equal(retryCalls[0].payload.max_tokens, 768)
assert.equal(retryCalls[1].payload.max_tokens, 1024)
assert.equal(recoveredBody.attemptCount, 2)
assert.equal(recoveredBody.retryUsed, true)
assert.equal(recoveredBody.firstAttemptError, 'model_output_truncated')

const failedRetryCalls = []
const failedRetryEnv = createWorkerEnv({
  aiCalls: failedRetryCalls,
  aiResult: {
    response: '{"hanzi":"草莓"',
    choices: [{ finish_reason: 'length' }],
  },
})
const failedRetry = await worker.fetch(vocabularyRequest(), failedRetryEnv)
const failedRetryBody = await readJson(failedRetry)
assert.equal(failedRetry.status, 502)
assert.equal(failedRetryCalls.length, 2)
assert.equal(failedRetryBody.providerError, 'model_output_truncated')
assert.equal(failedRetryBody.attemptCount, 2)
assert.equal(failedRetryBody.data, null)

const unsupportedCalls = []
const unsupportedEnv = createWorkerEnv({
  aiCalls: unsupportedCalls,
  aiResult: { text: JSON.stringify(validStrawberryResult().response) },
})
const unsupported = await worker.fetch(vocabularyRequest(), unsupportedEnv)
assert.equal(unsupported.status, 502)
assert.equal(unsupportedCalls.length, 2)
assert.equal((await readJson(unsupported)).data, null)

const modelOverrideCalls = []
const modelOverrideEnv = createWorkerEnv({ aiCalls: modelOverrideCalls })
const modelOverride = await worker.fetch(vocabularyRequest({
  body: vocabularyBody({ model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' }),
}), modelOverrideEnv)
assert.equal(modelOverride.status, 400)
assert.equal(modelOverrideCalls.length, 0)

console.log('PASS test-worker-qwen-contract')
