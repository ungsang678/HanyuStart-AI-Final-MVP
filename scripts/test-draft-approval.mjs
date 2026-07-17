import assert from 'node:assert/strict'
import {
  getOfficialVocabularyId,
  getVocabularyDraftId,
  normalizeVocabularyKey,
  __test__ as draftTest,
} from '../src/services/firestore/ai-vocabulary-draft-service.js'
import { validateVocabularyCandidate } from '../src/services/ai/hanyu-panda/panda-vocabulary-validation.js'
import { findVocabularyInFirestore } from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import { askHanyuPanda } from '../src/services/ai/hanyu-panda/panda-router-service.js'

const canonicalKey = draftTest.normalizeCanonicalQuery('sữa đậu nành')
const key = normalizeVocabularyKey(canonicalKey)
assert.match(key, /^v2\|vi_to_zh\|a:sữa đậu nành\|nt:sua dau nanh\|q:q2_[0-9a-f]{8}$/, 'canonical draft key')

const draftIds = [
  getVocabularyDraftId(canonicalKey),
  getVocabularyDraftId({ ...canonicalKey }),
]
assert.equal(new Set(draftIds).size, 1, '2 concurrent identical requests resolve to one deterministic draft id')

const officialIds = [getOfficialVocabularyId(key), getOfficialVocabularyId(key)]
assert.equal(new Set(officialIds).size, 1, 'retry approval resolves to one deterministic official id')

const normalizedExamples = draftTest.normalizeApprovalExamples([
  { zh: '我喝豆浆。', pinyin: 'Wǒ hē dòujiāng.', vi: 'Tôi uống sữa đậu nành.' },
  { zh: '豆浆很好喝。', pinyin: 'Dòujiāng hěn hǎo hē.', vi: 'Sữa đậu nành rất ngon.' },
  { zh: '第三个例子。', pinyin: 'Dì sān gè lìzi.', vi: 'Ví dụ thứ ba.' },
])
assert.equal(normalizedExamples.length, 2, 'approval examples capped at 2')

const invalid = validateVocabularyCandidate({
  hanzi: '酸奶紫米',
  pinyin: 'sữa đậu nành',
  meaningVi: 'sữa chua nếp cẩm',
  partOfSpeech: 'noun',
  examples: [],
  confidence: 'high',
}, { query: 'sữa đậu nành' })
assert.equal(invalid.accepted, false, 'invalid AI output cannot become a valid pending draft')

const officialAdapter = {
  officialVocabularyEntries: [
    { lessonId: 'lesson-published', lessonStatus: 'published', hanzi: '豆浆', pinyin: 'dòujiāng', meaningVi: 'sữa đậu nành', wordType: 'noun' },
    { lessonId: 'lesson-draft', lessonStatus: 'draft', hanzi: '草莓', pinyin: 'cǎoméi', meaningVi: 'dâu tây', wordType: 'noun' },
  ],
  firestoreApi: {},
}

const officialMatches = await findVocabularyInFirestore({ adapter: officialAdapter, keyword: 'sữa đậu nành', limit: 5 })
assert.equal(officialMatches.length, 1, 'published Firestore vocabulary is official')
assert.equal(officialMatches[0].hanzi, '豆浆', 'official hanzi')

const unpublishedMatches = await findVocabularyInFirestore({ adapter: officialAdapter, keyword: 'dâu tây', limit: 5 })
assert.equal(unpublishedMatches.length, 0, 'draft/unpublished lesson is not official')

let workerCalls = 0
globalThis.fetch = async () => {
  workerCalls += 1
  throw new Error('Worker must not be called when official source exists')
}
const answer = await askHanyuPanda({ message: 'sữa đậu nành tiếng Trung là gì', userId: 'learner-a', adapter: officialAdapter })
assert.equal(answer.source, 'official_firestore', 'lookup after approval returns official source')
assert.equal(answer.status, 'success', 'official lookup status')
assert.equal(answer.data?.vocabulary?.hanzi, '豆浆', 'official lookup data')
assert.equal(workerCalls, 0, 'Worker calls after official approval')

console.table([
  { scenario: 'concurrent identical draft', officialCount: 0, draftState: draftIds[0], workerCalls: 0, result: 'dedupe-id-stable' },
  { scenario: 'retry approval', officialCount: 1, draftState: 'approved-id-stable', workerCalls: 0, result: officialIds[0] },
  { scenario: 'lookup after approval', officialCount: 1, draftState: 'approved', workerCalls, result: answer.source },
])
console.log('PASS test:draft-approval')
