import assert from 'node:assert/strict'

import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'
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
  TRUSTED_LOOKUP_STATUSES,
  resolveTrustedVietnameseVocabularyMatch,
} from '../src/services/ai/hanyu-panda/knowledge/panda-knowledge-index.js'
import {
  getCuratedVocabulary,
} from '../src/services/ai/hanyu-panda/knowledge/panda-curated-overrides.js'

function buildCanonical(input) {
  const entities = extractPandaEntities(input)
  const intentResult = classifyPandaIntent(input, entities)
  const canonicalQuery = finalizeCanonicalPandaQuery({
    message: input,
    entities,
    intentResult,
  })

  return { entities, intentResult, canonicalQuery }
}

let fetchCalls = 0
globalThis.fetch = async () => {
  fetchCalls += 1
  throw new Error('Unexpected external AI request')
}

const adapter = {
  officialVocabularyEntries: [],
  firestoreApi: {},
}

const expectedTrustedCases = [
  ['dâu tây', '草莓', 'cǎoméi', 'dâu tây'],
  ['草莓', '草莓', 'cǎoméi', 'dâu tây'],
  ['đau tay', '手疼', 'shǒu téng', 'đau tay'],
  ['tay', '手', 'shǒu', 'tay'],
  ['đậu hũ', '豆腐', 'dòufu', 'đậu hũ'],
  ['đậu hũ chiên', '炸豆腐', 'zhá dòufu', 'đậu hũ chiên'],
  ['dau hu chien', '炸豆腐', 'zhá dòufu', 'đậu hũ chiên'],
  ['hôm kia', '前天', 'qiántiān', 'hôm kia'],
  ['hom kia', '前天', 'qiántiān', 'hôm kia'],
  ['前天', '前天', 'qiántiān', 'hôm kia'],
  ['trời mưa', '下雨', 'xiàyǔ', 'trời mưa'],
  ['troi mua', '下雨', 'xiàyǔ', 'trời mưa'],
  ['có mưa', '下雨', 'xiàyǔ', 'trời mưa'],
  ['下雨', '下雨', 'xiàyǔ', 'trời mưa'],
]

for (const [input, hanzi, pinyin, meaningVi] of expectedTrustedCases) {
  const answer = await askHanyuPanda({ message: input, adapter })
  assert.equal(answer.status, 'success', input)
  assert.equal(answer.source, 'bundled_knowledge', input)
  assert.equal(answer.data?.vocabulary?.hanzi, hanzi, input)
  assert.equal(answer.data?.vocabulary?.pinyin, pinyin, input)
  assert.equal(answer.data?.vocabulary?.meaningVi, meaningVi, input)
  assert.equal(answer.externalAiUsed, false, input)
}

const noToneResolution = resolveTrustedVietnameseVocabularyMatch(
  buildCanonical('dau tay').canonicalQuery,
)

assert.equal(noToneResolution.status, TRUSTED_LOOKUP_STATUSES.CLARIFY)
assert.equal(noToneResolution.reason, 'no_tone_collision')
assert.deepEqual(
  noToneResolution.candidates.map((candidate) => candidate.meaningVi).sort((a, b) => a.localeCompare(b, 'vi')),
  ['đau tay', 'dâu tây'].sort((a, b) => a.localeCompare(b, 'vi')),
)

const clarifyAnswer = await askHanyuPanda({
  message: 'dau tay',
  adapter,
})

assert.equal(clarifyAnswer.ok, false)
assert.equal(clarifyAnswer.status, 'clarify')
assert.equal(clarifyAnswer.type, 'vocabulary_clarification')
assert.equal(clarifyAnswer.fallbackUsed, false)
assert.equal(clarifyAnswer.shouldLogGap, false)
assert.equal(clarifyAnswer.externalAiUsed, false)
assert.equal(clarifyAnswer.clarificationRequired, true)
assert.deepEqual(
  clarifyAnswer.clarification.options.map((option) => option.query).sort((a, b) => a.localeCompare(b, 'vi')),
  ['đau tay', 'dâu tây'].sort((a, b) => a.localeCompare(b, 'vi')),
)

// Official and bundled candidates must be merged for an unaccented query.
// Official strawberry must not hide the bundled "đau tay" candidate.
const officialCollision = buildCanonical('dau tay')
let pendingDraftCalls = 0
let externalAiCalls = 0
let createDraftCalls = 0

const mergedClarify = await answerVocabularyLookupWithAiFallback({
  message: 'dau tay',
  entities: officialCollision.entities,
  canonicalQuery: officialCollision.canonicalQuery,
  userId: 'test-user',
  adapter,
  dependencies: {
    findOfficialVocabulary: async () => [{
      id: 'official-strawberry',
      lessonId: 'lesson-fruit',
      lessonStatus: 'published',
      hanzi: '草莓',
      traditional: '草莓',
      pinyin: 'cǎoméi',
      meaningVi: 'dâu tây',
      aliasesVi: ['dâu tây'],
      aliasesNoTone: ['dau tay'],
      source: 'official_firestore',
      matchMeta: {
        matchType: 'exact_no_tone',
        matchedKey: 'vi_nt:dau tay',
      },
    }],
    findPendingDraft: async () => {
      pendingDraftCalls += 1
      return null
    },
    callExternalVocabularyAi: async () => {
      externalAiCalls += 1
      return { ok: false, error: 'must_not_be_called' }
    },
    createPendingDraft: async () => {
      createDraftCalls += 1
      return null
    },
  },
})

assert.equal(mergedClarify.status, 'clarify')
assert.equal(mergedClarify.clarification.options.length, 2)
assert.equal(pendingDraftCalls, 0)
assert.equal(externalAiCalls, 0)
assert.equal(createDraftCalls, 0)

// Repeated lookups must remain deterministic.
for (let index = 0; index < 3; index += 1) {
  const repeated = await askHanyuPanda({ message: 'dau tay', adapter })
  assert.equal(repeated.status, 'clarify')
  assert.equal(repeated.clarification.options.length, 2)
}

// Existing trusted lookup behavior must stay intact.
const tea = await askHanyuPanda({ message: 'trà', adapter })
assert.equal(tea.data?.vocabulary?.hanzi, '茶')

for (const message of ['cầu vồng', 'trà sữa ít đường']) {
  const answer = await askHanyuPanda({ message, adapter })
  assert.equal(answer.status, 'fallback', message)
  assert.equal(answer.source, 'safe_fallback', message)
  assert.equal(answer.data?.vocabulary?.hanzi || null, null, message)
}

const curatedDump = JSON.stringify(getCuratedVocabulary())
for (const brokenSequence of ['è±', 'ç‚', 'ä½', 'å­', 'æ±', 'nÇ']) {
  assert.equal(curatedDump.includes(brokenSequence), false, brokenSequence)
}

const metadataByHanzi = new Map(
  getCuratedVocabulary().map((entry) => [entry.hanzi, entry]),
)
for (const [hanzi, wordTypes] of [
  ['草莓', ['noun']],
  ['手', ['noun']],
  ['炸豆腐', ['noun', 'phrase']],
  ['前天', ['adverb', 'phrase']],
  ['下雨', ['verb']],
]) {
  assert.ok(wordTypes.includes(metadataByHanzi.get(hanzi)?.wordType), `${hanzi}: wordType`)
}
for (const hanzi of ['炸豆腐', '前天', '下雨']) {
  assert.ok(metadataByHanzi.get(hanzi)?.examples?.length > 0, `${hanzi}: examples`)
}
assert.equal(
  metadataByHanzi.get('下雨')?.aliasesVi.includes('mưa'),
  false,
  'single-word mưa must not map to 下雨',
)
for (const [hanzi, expectedKeys] of [
  ['前天', ['zh:前天', 'vi:hôm kia', 'vi_nt:hom kia', 'py:qiantian']],
  ['下雨', ['zh:下雨', 'vi:trời mưa', 'vi:có mưa', 'vi_nt:troi mua', 'vi_nt:co mua', 'py:xiayu']],
]) {
  for (const key of expectedKeys) {
    assert.ok(metadataByHanzi.get(hanzi)?.lookupKeys.includes(key), `${hanzi}: ${key}`)
  }
}

const rainOnly = await askHanyuPanda({ message: 'mưa', adapter })
assert.equal(rainOnly.status, 'fallback')
assert.equal(rainOnly.data?.vocabulary?.hanzi || null, null)

assert.equal(fetchCalls, 0)

console.table(expectedTrustedCases.map(([input, hanzi, pinyin, meaningVi]) => ({
  input,
  hanzi,
  pinyin,
  meaningVi,
})))

console.log('PASS test:trusted-lookup-ambiguity')
