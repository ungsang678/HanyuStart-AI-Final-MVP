import assert from 'node:assert/strict'

import {
  createWorker,
} from '../workers/hanyu-panda-ai-proxy/src/index.js'
import {
  answerVocabularyLookupWithAiFallback,
} from '../src/services/ai/hanyu-panda/panda-dictionary-service.js'
import {
  extractPandaEntities,
  finalizeCanonicalPandaQuery,
} from '../src/services/ai/hanyu-panda/panda-entity-service.js'
import {
  classifyPandaIntent,
} from '../src/services/ai/hanyu-panda/panda-intent-service.js'
import {
  callAiVocabularyLookup,
} from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'
import {
  validateVocabularyCandidate,
  VOCABULARY_VALIDATOR_VERSION,
} from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'

import {
  __test__ as draftTest,
} from '../src/services/firestore/ai-vocabulary-draft-service.js'
import {
  buildVocabularyLookupPatch,
  needsVocabularyLookupBackfill,
} from './backfill-panda-vocabulary-lookup-keys.mjs'

const getTestFirebaseUser = () => ({
  getIdToken: async () => 'test.token.signature',
})

const LOCAL_ORIGIN = 'http://127.0.0.1:5175'
const worker = createWorker({
  tokenVerifier: {
    verify: async () => ({
      ok: true,
      uid: 'task2-3-test-user',
      emailVerified: true,
    }),
  },
  rateLimiter: async () => ({ ok: true }),
  cache: null,
  logger: () => {},
  hashUid: async () => 'task2-3-test-hash',
})

function prepare(input) {
  const entities = extractPandaEntities(input)
  const intentResult = classifyPandaIntent(input, entities)
  const canonicalQuery = finalizeCanonicalPandaQuery({
    message: input,
    entities,
    intentResult,
  })

  return { entities, canonicalQuery }
}

function vocabularyOf(answer) {
  return answer.data?.vocabulary || answer.data?.draft || null
}

function createCounters() {
  return {
    officialLookupCalls: 0,
    bundledResolutions: 0,
    pendingDraftLookupCalls: 0,
    workerCalls: 0,
    draftCreationCalls: 0,
    observedReviewCacheHits: 0,
    successCacheWrites: 0,
  }
}

function createWorkerFetch(modelOutputFactory, counters) {
  return async (url, init = {}) => {
    const headers = new Headers(init.headers || {})
    headers.set('Origin', LOCAL_ORIGIN)

    return worker.fetch(
      new Request(url, { ...init, headers }),
      {
        ALLOWED_ORIGINS: LOCAL_ORIGIN,
        FIREBASE_PROJECT_ID: 'hanyustart-ai',
        REQUIRE_VERIFIED_EMAIL: 'false',
        AI: {
          run: async () => ({
            response: typeof modelOutputFactory === 'function'
              ? modelOutputFactory()
              : modelOutputFactory,
          }),
        },
      },
    )
  }
}

function createDependencies({ counters, modelOutput = null } = {}) {
  const findPendingDraft = async () => {
    counters.pendingDraftLookupCalls += 1
    return null
  }

  return {
    findOfficialVocabulary: async () => {
      counters.officialLookupCalls += 1
      return []
    },
    findPendingDraft,
    callExternalVocabularyAi: async (canonicalQuery, options = {}) => {
      counters.workerCalls += 1
      assert.notEqual(modelOutput, null, 'unexpected Worker call')
      return callAiVocabularyLookup(canonicalQuery, {
        ...options,
        getCurrentUser: getTestFirebaseUser,
        fetchImpl: createWorkerFetch(modelOutput, counters),
      })
    },
    createPendingDraft: async (payload) => {
      counters.draftCreationCalls += 1
      const localValidation = validateVocabularyCandidate(payload.aiResult, {
        canonicalQuery: payload.canonicalQuery,
        validationMode: 'draft',
      })
      assert.equal(localValidation.eligibleForDraft, true)

      return {
        id: `draft-${payload.canonicalQuery.queryHash}`,
        query: payload.query,
        normalizedQuery: payload.canonicalQuery.normalizedAccented,
        canonicalQuery: payload.canonicalQuery,
        queryHash: payload.canonicalQuery.queryHash,
        ...localValidation.data,
        reviewStatus: localValidation.validation.status === 'requires_review'
          ? 'requires_review'
          : 'pending',
        validationStatus: localValidation.validation.status,
        validatorVersion: localValidation.validation.validatorVersion,
        localValidation: localValidation.validation,
      }
    },
  }
}

async function runDictionary(input, dependencies, userId = 'learner-task2-3') {
  const { entities, canonicalQuery } = prepare(input)
  return answerVocabularyLookupWithAiFallback({
    message: input,
    entities,
    canonicalQuery,
    userId,
    adapter: { officialVocabularyEntries: [], firestoreApi: {} },
    dependencies,
    requestId: `test-${canonicalQuery.queryHash}`,
  })
}

const rows = []
const backfillPatch = buildVocabularyLookupPatch({
  hanzi: '前天',
  pinyin: 'qiántiān',
  meaningVi: 'hôm kia',
  wordType: 'adverb',
})
assert.ok(backfillPatch.lookupKeys.includes('zh:前天'))
assert.ok(backfillPatch.lookupKeys.includes('vi:hôm kia'))
assert.ok(backfillPatch.lookupKeys.includes('vi_nt:hom kia'))
assert.ok(backfillPatch.lookupKeys.includes('py:qiantian'))
assert.equal(needsVocabularyLookupBackfill({}, backfillPatch), true)
assert.equal(needsVocabularyLookupBackfill(backfillPatch, backfillPatch), false)

const trustedCounters = createCounters()
const trustedDependencies = createDependencies({ counters: trustedCounters })
const trustedCases = [
  ['dâu tây', '草莓', 'cǎoméi', 'dâu tây'],
  ['草莓', '草莓', 'cǎoméi', 'dâu tây'],
  ['tay', '手', 'shǒu', 'tay'],
  ['đậu hũ chiên', '炸豆腐', 'zhá dòufu', 'đậu hũ chiên'],
  ['hôm kia', '前天', 'qiántiān', 'hôm kia'],
  ['前天', '前天', 'qiántiān', 'hôm kia'],
  ['trời mưa', '下雨', 'xiàyǔ', 'trời mưa'],
  ['下雨', '下雨', 'xiàyǔ', 'trời mưa'],
]

for (const [input, hanzi, pinyin, meaningVi] of trustedCases) {
  const before = { ...trustedCounters }
  const answer = await runDictionary(input, trustedDependencies)
  const vocabulary = vocabularyOf(answer)
  assert.equal(answer.status, 'success', input)
  assert.equal(answer.source, 'bundled_knowledge', input)
  assert.equal(vocabulary?.hanzi, hanzi, input)
  assert.equal(vocabulary?.pinyin, pinyin, input)
  assert.equal(vocabulary?.meaningVi, meaningVi, input)
  assert.equal(trustedCounters.pendingDraftLookupCalls - before.pendingDraftLookupCalls, 0, input)
  assert.equal(trustedCounters.workerCalls - before.workerCalls, 0, input)
  assert.equal(trustedCounters.draftCreationCalls - before.draftCreationCalls, 0, input)
  trustedCounters.bundledResolutions += 1
  rows.push({
    case: input,
    status: answer.status,
    source: answer.source,
    official: trustedCounters.officialLookupCalls - before.officialLookupCalls,
    bundled: 1,
    pending: 0,
    worker: 0,
    draft: 0,
  })
}

const clarifyBefore = { ...trustedCounters }
const clarify = await runDictionary('dau tay', trustedDependencies)
assert.equal(clarify.status, 'clarify')
assert.deepEqual(
  clarify.clarification.options.map((option) => option.query).sort((a, b) => a.localeCompare(b, 'vi')),
  ['dâu tây', 'đau tay'].sort((a, b) => a.localeCompare(b, 'vi')),
)
assert.equal(trustedCounters.pendingDraftLookupCalls - clarifyBefore.pendingDraftLookupCalls, 0)
assert.equal(trustedCounters.workerCalls - clarifyBefore.workerCalls, 0)
rows.push({ case: 'dau tay', status: 'clarify', source: clarify.source, official: 1, bundled: 1, pending: 0, worker: 0, draft: 0 })

for (const [label, query, expectedHanzi] of [
  ['select dâu tây', 'dâu tây', '草莓'],
  ['select đau tay', 'đau tay', '手疼'],
]) {
  const before = { ...trustedCounters }
  const selected = await runDictionary(query, trustedDependencies)
  assert.equal(selected.status, 'success', label)
  assert.equal(vocabularyOf(selected)?.hanzi, expectedHanzi, label)
  assert.equal(selected.meta?.candidate, query, `${label}: exact accented query`)
  assert.equal(trustedCounters.pendingDraftLookupCalls - before.pendingDraftLookupCalls, 0, label)
  assert.equal(trustedCounters.workerCalls - before.workerCalls, 0, label)
  rows.push({ case: label, status: selected.status, source: selected.source, official: 1, bundled: 1, pending: 0, worker: 0, draft: 0 })
}

assert.equal(trustedCounters.workerCalls, 0)
assert.equal(trustedCounters.pendingDraftLookupCalls, 0)
assert.equal(trustedCounters.draftCreationCalls, 0)

const wrongHeadwordOutput = JSON.stringify({
  hanzi: '手',
  pinyin: 'shǒu',
  meaningVi: 'tay',
  wordType: 'noun',
  examples: [
    { zh: '这是我的手。', pinyin: 'Zhè shì wǒ de shǒu.', vi: 'Đây là tay của tôi.' },
  ],
  confidence: 'high',
})
const directWrongHeadword = await callAiVocabularyLookup(prepare('dâu tây').canonicalQuery, {
  getCurrentUser: getTestFirebaseUser,
  fetchImpl: createWorkerFetch(wrongHeadwordOutput, createCounters()),
})
assert.equal(directWrongHeadword.ok, false)
assert.equal(directWrongHeadword.eligibleForDraft, false)
assert.equal(directWrongHeadword.validation.status, 'rejected')
assert.ok(directWrongHeadword.validation.reasonCodes.includes('query_mismatch'))

const wrongPinyinOutput = JSON.stringify({
  hanzi: '草莓',
  pinyin: 'shǒu',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '我喜欢吃草莓。', pinyin: 'Wǒ xǐhuān chī shǒu.', vi: 'Tôi thích ăn dâu tây.' },
  ],
  confidence: 'high',
})
const directWrongPinyin = await callAiVocabularyLookup(prepare('dâu tây').canonicalQuery, {
  getCurrentUser: getTestFirebaseUser,
  fetchImpl: createWorkerFetch(wrongPinyinOutput, createCounters()),
})
assert.equal(directWrongPinyin.ok, false)
assert.equal(directWrongPinyin.eligibleForDraft, false)
assert.equal(directWrongPinyin.validation.status, 'rejected')
assert.ok(directWrongPinyin.validation.reasonCodes.includes('pinyin_alignment_mismatch'))

const rejectedCounters = createCounters()
const rejectedDependencies = createDependencies({
  counters: rejectedCounters,
  modelOutput: wrongHeadwordOutput,
})
for (let attempt = 0; attempt < 2; attempt += 1) {
  const rejected = await runDictionary('món chưa biết', rejectedDependencies)
  assert.equal(rejected.status, 'rejected')
  assert.equal(rejected.ok, false)
  assert.equal(rejected.data, null)
  assert.equal(rejected.cards.length, 0)
}
assert.equal(rejectedCounters.workerCalls, 2, 'rejected output must not enter a success cache')
assert.equal(rejectedCounters.draftCreationCalls, 0)
assert.equal(rejectedCounters.successCacheWrites, 0)
rows.push({ case: 'wrong AI headword', status: 'rejected', source: 'safe_fallback', official: 2, bundled: 0, pending: rejectedCounters.pendingDraftLookupCalls, worker: 2, draft: 0 })

const reviewOutput = JSON.stringify({
  hanzi: '测试菜',
  pinyin: 'cèshì cài',
  meaningVi: 'món thử nghiệm',
  wordType: 'noun',
  examples: [
    { zh: '这是测试菜。', pinyin: 'Zhè shì cèshì cài.', vi: 'Đây là món thử nghiệm.' },
  ],
  confidence: 'medium',
})
const reviewCounters = createCounters()
const reviewDependencies = createDependencies({
  counters: reviewCounters,
  modelOutput: reviewOutput,
})
const review = await runDictionary('món thử nghiệm', reviewDependencies)
assert.equal(review.status, 'pending_review')
assert.equal(review.ok, false)
assert.equal(review.data, null)
assert.equal(review.cards.length, 0)
assert.equal(reviewCounters.workerCalls, 1)
assert.equal(reviewCounters.draftCreationCalls, 0)

const cachedReview = await runDictionary('món thử nghiệm', reviewDependencies)
assert.equal(cachedReview.status, 'pending_review')
assert.equal(cachedReview.ok, false)
assert.equal(cachedReview.data, null)
assert.equal(cachedReview.cards.length, 0)
assert.equal(reviewCounters.workerCalls, 2, 'requires_review must not enter the success cache')
assert.equal(reviewCounters.draftCreationCalls, 0)
rows.push({ case: 'requires review', status: review.status, source: review.source, official: 2, bundled: 0, pending: reviewCounters.pendingDraftLookupCalls, worker: 2, draft: 0 })

const malformedCounters = createCounters()
const malformedDependencies = createDependencies({
  counters: malformedCounters,
  modelOutput: '{not-json',
})
const malformed = await runDictionary('món dữ liệu lỗi', malformedDependencies)
assert.equal(malformed.status, 'rejected')
assert.equal(malformed.ok, false)
assert.equal(malformed.data, null)
assert.equal(malformed.cards.length, 0)
assert.equal(malformed.validation.status, 'rejected')
assert.ok(malformed.validation.reasonCodes.includes('invalid_schema'))
assert.equal(malformedCounters.draftCreationCalls, 0)
rows.push({ case: 'malformed AI output', status: malformed.status, source: malformed.source, official: 1, bundled: 0, pending: 1, worker: 1, draft: 0 })

const forgedCandidate = {
  query: 'dâu tây',
  canonicalQuery: prepare('dâu tây').canonicalQuery,
  hanzi: '手',
  pinyin: 'shǒu',
  meaningVi: 'dâu tây',
  wordType: 'noun',
  examples: [
    { zh: '这是我的手。', pinyin: 'Zhè shì wǒ de shǒu.', vi: 'Đây là dâu tây.' },
  ],
  validationStatus: 'valid',
  localValidation: { status: 'valid', validatorVersion: VOCABULARY_VALIDATOR_VERSION },
}
const forgedValidation = draftTest.getEffectiveDraftValidation(forgedCandidate)
assert.equal(forgedValidation.status, 'rejected')
assert.equal(forgedValidation.acceptedForLearner, false)
assert.equal(forgedValidation.eligibleForDraft, false)
assert.ok(forgedValidation.reasonCodes.includes('reverse_lookup_mismatch'))
rows.push({ case: 'forged validation', status: forgedValidation.status, source: 'local_revalidation', official: 0, bundled: 0, pending: 0, worker: 0, draft: 0 })

console.table(rows)
console.log('PASS test:task2-3-runtime-regression')
