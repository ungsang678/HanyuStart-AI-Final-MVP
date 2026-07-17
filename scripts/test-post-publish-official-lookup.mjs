import assert from 'node:assert/strict'
import {
  findVocabularyInFirestore,
} from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'

function docSnapshot(id, data) {
  return { id, data: () => data }
}

function createApi(getDocsImpl, { includeCollectionGroup = true } = {}) {
  return {
    ...(includeCollectionGroup ? { collectionGroup: (_db, name) => ({ name }) } : {}),
    query: (base, ...constraints) => ({ base, constraints }),
    where: (field, op, value) => ({ field, op, value }),
    limit: (value) => ({ limit: value }),
    getDocs: getDocsImpl,
  }
}

const officialDoc = docSnapshot('vocab-saozi', {
  lessonId: 'lesson-my-family',
  hanzi: '嫂子',
  pinyin: 'sǎozi',
  meaningVi: 'chị dâu; vợ của anh trai',
  wordType: 'noun',
  lessonStatus: 'published',
  lookupKeys: [
    'zh:嫂子',
    'vi:chị dâu',
    'vi:vợ của anh trai',
    'vi_nt:chi dau',
    'vi_nt:vo cua anh trai',
    'py:saozi',
  ],
})

function queryLookupKey(queryValue = {}) {
  return (queryValue.constraints || [])
    .find((constraint) => constraint.field === 'lookupKeys' && constraint.op === 'array-contains')
    ?.value || ''
}

function queryOfficialDoc(queryValue) {
  const lookupKey = queryLookupKey(queryValue)
  return officialDoc.data().lookupKeys.includes(lookupKey)
    ? { docs: [officialDoc] }
    : { docs: [] }
}

// Case 1: a real miss must not be negative-cached. The second call can see a
// vocabulary published after the first lookup in the same browser session.
let readsAfterMiss = 0
let publishVisible = false
const postPublishAdapter = {
  db: {},
  firestoreApi: createApi(async (queryValue) => {
    readsAfterMiss += 1
    if (!publishVisible) return { docs: [] }
    return queryOfficialDoc(queryValue)
  }),
}

const beforePublish = await findVocabularyInFirestore({
  adapter: postPublishAdapter,
  keyword: 'chị dâu',
})
assert.equal(beforePublish.length, 0)
const readsAfterFirstMiss = readsAfterMiss
publishVisible = true

const afterPublish = await findVocabularyInFirestore({
  adapter: postPublishAdapter,
  keyword: 'chị dâu',
})
assert.ok(readsAfterMiss > readsAfterFirstMiss)
assert.equal(afterPublish.length, 1)
assert.equal(afterPublish[0].source, 'official_firestore')
assert.equal(afterPublish[0].hanzi, '嫂子')

// Case 2: incomplete adapter is an infrastructure error, not a cacheable miss.
let repairedReads = 0
const repairedAdapter = {
  db: {},
  firestoreApi: createApi(async (queryValue) => {
    repairedReads += 1
    return queryOfficialDoc(queryValue)
  }, { includeCollectionGroup: false }),
}

const brokenResult = await findVocabularyInFirestore({
  adapter: repairedAdapter,
  keyword: 'chị dâu',
})
assert.equal(brokenResult.length, 0)
assert.equal(repairedReads, 0)

repairedAdapter.firestoreApi.collectionGroup = (_db, name) => ({ name })
const repairedResult = await findVocabularyInFirestore({
  adapter: repairedAdapter,
  keyword: 'chị dâu',
})
assert.ok(repairedReads >= 1)
assert.equal(repairedResult.length, 1)
assert.equal(repairedResult[0].source, 'official_firestore')

for (const keyword of ['sǎozi', 'saozi', 'vợ của anh trai', 'vo cua anh trai']) {
  const result = await findVocabularyInFirestore({
    adapter: {
      db: {},
      firestoreApi: createApi(queryOfficialDoc),
    },
    keyword,
  })
  assert.equal(result.length, 1, `${keyword} should resolve official vocabulary`)
  assert.equal(result[0].hanzi, '嫂子')
}

console.log('PASS test:post-publish-official-lookup')
