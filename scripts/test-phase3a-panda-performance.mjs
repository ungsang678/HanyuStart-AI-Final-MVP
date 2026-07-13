import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

import { findVocabularyInFirestore } from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import { __test__ as dictionaryTest } from '../src/services/ai/hanyu-panda/panda-dictionary-service.js'
import {
  __test__ as healthTest,
  getPandaAiHealth,
} from '../src/services/ai/hanyu-panda/panda-health-service.js'

let firestoreReads = 0
const lessonDocs = [
  { id: 'lesson-one', data: () => ({ status: 'published', titleVi: 'Bài một' }) },
  { id: 'lesson-two', data: () => ({ status: 'published', titleVi: 'Bài hai' }) },
]
const vocabularyDocs = {
  'lesson-one': [
    { id: 'tea', data: () => ({ hanzi: '茶', pinyin: 'chá', meaningVi: 'trà' }) },
  ],
  'lesson-two': [],
}
const firestoreApi = {
  collection: (_db, ...segments) => ({ segments }),
  query: (ref) => ref,
  where: () => ({}),
  limit: () => ({}),
  getDocs: async (ref) => {
    firestoreReads += 1
    if (ref.segments.length === 1) return { docs: lessonDocs }
    return { docs: vocabularyDocs[ref.segments[1]] || [] }
  },
}
const adapter = { db: {}, firestoreApi }
const firstOfficial = await findVocabularyInFirestore({ adapter, keyword: 'trà', limit: 1 })
const readsAfterFirst = firestoreReads
const secondOfficial = await findVocabularyInFirestore({ adapter, keyword: 'trà', limit: 1 })
assert.equal(firstOfficial[0].hanzi, '茶')
assert.equal(secondOfficial[0].hanzi, '茶')
assert.equal(firestoreReads, readsAfterFirst, 'repeated official exact lookup uses bounded TTL cache')

let pendingReads = 0
const pendingFinder = async () => {
  pendingReads += 1
  return { id: 'draft-rain', normalizedQuery: 'troi mua', reviewStatus: 'pending' }
}
const [pendingA, pendingB] = await Promise.all([
  dictionaryTest.findPendingDraftCached(pendingFinder, 'troi mua'),
  dictionaryTest.findPendingDraftCached(pendingFinder, 'troi mua'),
])
const pendingC = await dictionaryTest.findPendingDraftCached(pendingFinder, 'troi mua')
assert.equal(pendingA.id, 'draft-rain')
assert.equal(pendingB.id, 'draft-rain')
assert.equal(pendingC.id, 'draft-rain')
assert.equal(pendingReads, 1, 'pending draft lookup is in-flight deduped and cached')

healthTest.resetPandaAiOperationalState()
let healthCalls = 0
const healthFetch = async () => {
  healthCalls += 1
  return new Response(JSON.stringify({ ok: true, status: 'healthy', bindingConfigured: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}
await getPandaAiHealth({ fetchImpl: healthFetch })
await getPandaAiHealth({ fetchImpl: healthFetch })
assert.equal(healthCalls, 1, 'health check uses TTL cache')

const viteServer = await createServer({ logLevel: 'error', server: { middlewareMode: true } })
const { useAiTutorStore, __test__: storeTest } = await viteServer.ssrLoadModule('/src/stores/ai-tutor.store.js')
const { useAuthStore } = await viteServer.ssrLoadModule('/src/stores/auth.store.js')
try {
setActivePinia(createPinia())
const authStore = useAuthStore()
authStore.firebaseUser = { uid: 'learner-performance' }
authStore.profile = { uid: 'learner-performance', role: 'user', status: 'active' }
const aiStore = useAiTutorStore()
storeTest.clearResultCache()

function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
function answer(title) {
  return {
    ok: true,
    mode: 'lookup',
    intent: 'vocabulary',
    status: 'success',
    source: 'bundled_knowledge',
    title,
  }
}

let requestCalls = 0
const firstDeferred = deferred()
const askFirst = async () => {
  requestCalls += 1
  return firstDeferred.promise
}
const firstRequest = aiStore.requestPanda('trà', { askPanda: askFirst })
await Promise.resolve()
const duplicateRequest = aiStore.requestPanda('trà', { askPanda: askFirst })
assert.equal(requestCalls, 1, 'rapid double submit starts one lifecycle')
assert.equal(await duplicateRequest, null)
firstDeferred.resolve(answer('Trà'))
await firstRequest
const cached = await aiStore.requestPanda('trà', {
  askPanda: async () => { requestCalls += 1; return answer('unexpected') },
})
assert.equal(cached.title, 'Trà')
assert.equal(requestCalls, 1, 'repeated exact result uses response cache')

storeTest.clearResultCache()
const requestA = deferred()
const requestB = deferred()
const staleA = aiStore.requestPanda('query A', { askPanda: async () => requestA.promise })
await Promise.resolve()
aiStore.cancelPendingRequest()
const currentB = aiStore.requestPanda('query B', { askPanda: async () => requestB.promise })
requestB.resolve(answer('Result B'))
await currentB
requestA.resolve(answer('Result A'))
await staleA
assert.equal(aiStore.result.title, 'Result B', 'stale response cannot overwrite a newer request')
assert.equal(aiStore.isSending, false, 'loading clears after active request resolves')
} finally {
  await viteServer.close()
}

console.log('PASS test:phase3a-panda-performance')
