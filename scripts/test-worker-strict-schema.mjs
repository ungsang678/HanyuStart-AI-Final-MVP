import assert from 'node:assert/strict'

import { createWorker } from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  buildCanonical,
  createMemoryCache,
  createWorkerEnv,
  quietDependencies,
  readJson,
  validStrawberryResult,
  vocabularyBody,
  vocabularyRequest,
} from './test-worker-helpers.mjs'

async function runWithAiResult(aiResult, { body = vocabularyBody() } = {}) {
  const aiCalls = []
  const cache = createMemoryCache()
  const worker = createWorker(quietDependencies({ cache }))
  const response = await worker.fetch(
    vocabularyRequest({ body }),
    createWorkerEnv({ aiResult, aiCalls }),
  )
  return { response, body: await readJson(response), aiCalls, cache }
}

const extraCanonical = buildCanonical()
extraCanonical.attackerField = true
const extraCanonicalResponse = await runWithAiResult(validStrawberryResult(), {
  body: vocabularyBody({ query: extraCanonical }),
})
assert.equal(extraCanonicalResponse.response.status, 400)
assert.equal(extraCanonicalResponse.body.error, 'canonical_contract_mismatch')
assert.equal(extraCanonicalResponse.aiCalls.length, 0)

const legacyString = await runWithAiResult(validStrawberryResult(), {
  body: vocabularyBody({ query: 'dâu tây' }),
})
assert.equal(legacyString.response.status, 400)
assert.equal(legacyString.aiCalls.length, 0)

const validatorOverride = await runWithAiResult(validStrawberryResult(), {
  body: { ...vocabularyBody(), validation: { status: 'valid' } },
})
assert.equal(validatorOverride.response.status, 400)
assert.equal(validatorOverride.aiCalls.length, 0)

const fenced = await runWithAiResult({
  response: `\`\`\`json\n${JSON.stringify(validStrawberryResult().response)}\n\`\`\``,
})
assert.equal(fenced.response.status, 200)
assert.equal(fenced.body.data.hanzi, '草莓')
assert.equal(fenced.cache.calls.put.length, 1)

const broadAliases = await runWithAiResult({
  response: {
    chinese: '草莓',
    romanization: 'cǎoméi',
    meaning: 'dâu tây',
    partOfSpeech: 'noun',
    confidence: 'high',
  },
})
assert.equal(broadAliases.response.status, 200)
assert.equal(broadAliases.body.data.hanzi, '草莓')
assert.deepEqual(broadAliases.body.data.examples, [])

const nestedExtra = validStrawberryResult()
nestedExtra.response.examples[0].lessonId = 'forged-lesson'
const nestedExtraResponse = await runWithAiResult(nestedExtra)
assert.equal(nestedExtraResponse.response.status, 200)
assert.equal(nestedExtraResponse.body.data.examples[0].lessonId, undefined)

const withoutExamples = await runWithAiResult({
  response: {
    hanzi: '草莓',
    pinyin: 'cǎoméi',
    meaningVi: 'dâu tây',
    wordType: 'noun',
    confidence: 'high',
  },
})
assert.equal(withoutExamples.response.status, 200)
assert.deepEqual(withoutExamples.body.data.examples, [])

const emptyExamples = await runWithAiResult({
  response: {
    hanzi: '草莓',
    pinyin: 'cǎoméi',
    meaningVi: 'dâu tây',
    wordType: 'noun',
    examples: [],
    confidence: 'high',
  },
})
assert.equal(emptyExamples.response.status, 200)
assert.deepEqual(emptyExamples.body.data.examples, [])

const directObject = await runWithAiResult({
  hanzi: '草莓',
  pinyin: 'cǎoméi',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  confidence: 'high',
})
assert.equal(directObject.response.status, 200)

const semanticMismatch = await runWithAiResult({
  response: {
    hanzi: '手',
    pinyin: 'shǒu',
    meaningVi: 'tay',
    wordType: 'noun',
    examples: [],
    confidence: 'high',
  },
})
assert.equal(semanticMismatch.response.status, 422)
assert.equal(semanticMismatch.body.data, null)
assert.equal(semanticMismatch.body.validation.status, 'rejected')
assert.ok(semanticMismatch.body.validation.reasonCodes.includes('query_mismatch'))
assert.equal(semanticMismatch.cache.calls.put.length, 0)
assert.doesNotMatch(
  JSON.stringify(semanticMismatch.body.validation.evidence),
  /returnedHanzi|returnedMeaningVi|手/u,
  'rejected model content must not leak through validation evidence',
)

const unknownQuery = buildCanonical('món thử nghiệm')
const runtimeAccepted = await runWithAiResult({
  response: {
    hanzi: '测试菜',
    pinyin: 'cèshì cài',
    meaningVi: 'món dùng để thử',
    wordType: 'noun',
    examples: [],
    confidence: 'medium',
  },
}, { body: vocabularyBody({ query: unknownQuery }) })
assert.equal(runtimeAccepted.response.status, 200)
assert.equal(runtimeAccepted.body.status, 'success')
assert.equal(runtimeAccepted.body.validation.status, 'valid')
assert.equal(runtimeAccepted.body.validation.verificationLevel, 'ai_generated')
assert.equal(runtimeAccepted.body.eligibleForDraft, true)
assert.equal(runtimeAccepted.body.data.hanzi, '测试菜')
assert.ok(runtimeAccepted.body.validation.warnings.includes('trusted_evidence_missing'))
assert.equal(runtimeAccepted.cache.calls.put.length, 1)

const lowConfidenceReview = await runWithAiResult({
  response: {
    hanzi: '测试菜',
    pinyin: 'cèshì cài',
    meaningVi: 'món thử nghiệm',
    wordType: 'noun',
    examples: [],
    confidence: 'low',
  },
}, { body: vocabularyBody({ query: unknownQuery }) })
assert.equal(lowConfidenceReview.response.status, 202)
assert.equal(lowConfidenceReview.body.status, 'requires_review')
assert.equal(lowConfidenceReview.body.validation.status, 'requires_review')
assert.equal(lowConfidenceReview.body.eligibleForDraft, true)
assert.equal(lowConfidenceReview.body.data.hanzi, '测试菜')
assert.doesNotMatch(
  JSON.stringify(lowConfidenceReview.body),
  /systemPrompt|rawOutput|promptText|promptMessages/iu,
  'requires_review response may expose only the strict sanitized candidate',
)
assert.equal(lowConfidenceReview.cache.calls.put.length, 0)


function studyTipBody(requestId = 'study-tip-strict-test') {
  return {
    action: 'generate_daily_study_tip',
    locale: 'vi',
    facts: {
      targetLessonId: 'lesson-family',
      targetLessonTitle: 'Gia đình của tôi',
      reasonCode: 'weak_questions',
      weakQuestionCount: 2,
      reviewDueCount: 1,
      recentIncorrectCount: 1,
      recentQuizScore: 50,
      bestScore: 75,
    },
    allowedAction: {
      type: 'open_practice',
      targetId: 'lesson-family',
    },
    requestId,
  }
}

function studyTipRequest(body = studyTipBody()) {
  return new Request('https://worker.test/study-tip', {
    method: 'POST',
    headers: {
      Origin: 'http://127.0.0.1:5175',
      Authorization: 'Bearer test.token.signature',
      'Content-Type': 'application/json',
      'X-Request-ID': body.requestId,
    },
    body: JSON.stringify(body),
  })
}

async function runStudyTipWithAiResult(aiResult, requestId) {
  const aiCalls = []
  const worker = createWorker(quietDependencies())
  const response = await worker.fetch(
    studyTipRequest(studyTipBody(requestId)),
    createWorkerEnv({ aiResult, aiCalls }),
  )
  return { response, body: await readJson(response), aiCalls }
}

const validStudyTip = await runStudyTipWithAiResult({
  response: {
    tipVi: 'Bạn có 3 câu cần củng cố trong bài Gia đình của tôi.',
    reasonVi: 'Hãy luyện lại một lượt ngắn trước khi làm Quiz.',
  },
}, 'study-tip-valid')
assert.equal(validStudyTip.response.status, 200)
assert.equal(validStudyTip.aiCalls.length, 1)
assert.equal(validStudyTip.body.validation.status, 'valid')

const extraStudyField = await runStudyTipWithAiResult({
  response: {
    tipVi: 'Bạn có 3 câu cần củng cố trong bài Gia đình của tôi.',
    reasonVi: 'Hãy luyện lại một lượt ngắn trước khi làm Quiz.',
    targetId: 'forged-target',
  },
}, 'study-tip-extra-field')
assert.equal(extraStudyField.response.status, 422)
assert.equal(extraStudyField.body.validation.errors[0], 'invalid_model_schema')
assert.equal(extraStudyField.aiCalls.length, 1)

const inventedMetricStudyTip = await runStudyTipWithAiResult({
  response: {
    tipVi: 'Hãy học trong 5 phút trước khi làm Quiz.',
    reasonVi: 'Hoạt động này phù hợp với bài Gia đình của tôi.',
  },
}, 'study-tip-invented-metric')
assert.equal(inventedMetricStudyTip.response.status, 200)
assert.equal(inventedMetricStudyTip.aiCalls.length, 1, 'semantic fallback must not retry the model')
assert.equal(inventedMetricStudyTip.body.ok, true)
assert.equal(inventedMetricStudyTip.body.status, 'fallback')
assert.equal(inventedMetricStudyTip.body.fallbackUsed, true)
assert.equal(inventedMetricStudyTip.body.source, 'deterministic_fallback')
assert.equal(inventedMetricStudyTip.body.externalAiUsed, true)
assert.equal(inventedMetricStudyTip.body.validation.status, 'fallback')
assert.ok(inventedMetricStudyTip.body.validation.errors.includes('study_tip_invented_metric'))
assert.doesNotMatch(
  `${inventedMetricStudyTip.body.data.tipVi} ${inventedMetricStudyTip.body.data.reasonVi}`,
  /\b5\b/u,
)

const truncatedStudyTip = await runStudyTipWithAiResult({
  response: '{"tipVi":"Bạn có 3 câu',
  choices: [{ finish_reason: 'length' }],
}, 'study-tip-truncated')
assert.equal(truncatedStudyTip.response.status, 422)
assert.equal(truncatedStudyTip.body.validation.errors[0], 'model_output_truncated')
assert.equal(truncatedStudyTip.aiCalls.length, 1, 'study-tip must not retry inside the 8s frontend budget')


console.log('PASS test-worker-strict-schema')
