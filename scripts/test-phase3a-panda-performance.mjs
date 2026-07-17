import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

import { findVocabularyInFirestore } from '../src/services/ai/hanyu-panda/knowledge/firestore-knowledge-service.js'
import { __test__ as dictionaryTest } from '../src/services/ai/hanyu-panda/panda-dictionary-service.js'
import { __test__ as providerTest } from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'
import {
  __test__ as healthTest,
  getPandaAiHealth,
} from '../src/services/ai/hanyu-panda/panda-health-service.js'

let firestoreReads = 0
const lessonDocs = [
  {
    id: 'lesson-one',
    data: () => ({
      status: 'published',
      titleVi: 'Bài một',
    }),
  },
  {
    id: 'lesson-two',
    data: () => ({
      status: 'published',
      titleVi: 'Bài hai',
    }),
  },
]

const legacyVocabularyDocs = {
  'lesson-one': [
    {
      id: 'tea',
      data: () => ({
        hanzi: '茶',
        pinyin: 'chá',
        meaningVi: 'trà',
      }),
    },
  ],
  'lesson-two': [],
}

const vocabularyDocs = [
  {
    id: 'tea',
    data: () => ({
      hanzi: '\u8336',
      pinyin: 'ch\u00e1',
      meaningVi: 'tr\u00e0',
      lessonStatus: 'published',
      lookupKeys: ['zh:\u8336', 'vi:tr\u00e0', 'vi_nt:tra', 'py:cha'],
    }),
  },
]

const firestoreApi = {
  collectionGroup: (_db, collectionGroup) => ({ collectionGroup }),
  collection: (_db, ...segments) => ({ segments }),
  query: (ref, ...constraints) => ({ ...ref, constraints }),
  where: (fieldPath, op, value) => ({ fieldPath, op, value }),
  limit: (count) => ({ limit: count }),
  getDocs: async (ref) => {
    firestoreReads += 1

    if (ref.collectionGroup === 'vocabularies') {
      const lookupConstraint = (ref.constraints || [])
        .find((constraint) => constraint.fieldPath === 'lookupKeys')
      const statusConstraint = (ref.constraints || [])
        .find((constraint) => constraint.fieldPath === 'lessonStatus')
      const lookupKey = lookupConstraint?.value || ''
      const lessonStatus = statusConstraint?.value || ''

      return {
        docs: vocabularyDocs.filter((doc) => {
          const data = doc.data()
          return data.lessonStatus === lessonStatus
            && (data.lookupKeys || []).includes(lookupKey)
        }),
      }
    }

    if (ref.segments.length === 1) {
      return { docs: lessonDocs }
    }

    return {
      docs: legacyVocabularyDocs[ref.segments[1]] || [],
    }
  },
}

const adapter = {
  db: {},
  firestoreApi,
}

const firstOfficial = await findVocabularyInFirestore({
  adapter,
  keyword: 'trà',
  limit: 1,
})

const readsAfterFirst = firestoreReads

const secondOfficial = await findVocabularyInFirestore({
  adapter,
  keyword: 'trà',
  limit: 1,
})

assert.equal(firstOfficial[0].hanzi, '茶')
assert.equal(secondOfficial[0].hanzi, '茶')
assert.equal(
  firestoreReads,
  readsAfterFirst,
  'repeated official exact lookup uses bounded TTL cache',
)

let pendingReads = 0

const pendingFinder = async () => {
  pendingReads += 1
  return {
    id: 'draft-rain',
    normalizedQuery: 'troi mua',
    reviewStatus: 'pending',
  }
}

const [pendingA, pendingB] = await Promise.all([
  dictionaryTest.findPendingDraftCached(
    pendingFinder,
    'troi mua',
    'troi mua',
  ),
  dictionaryTest.findPendingDraftCached(
    pendingFinder,
    'troi mua',
    'troi mua',
  ),
])

const pendingC = await dictionaryTest.findPendingDraftCached(
  pendingFinder,
  'troi mua',
  'troi mua',
)

assert.equal(pendingA.id, 'draft-rain')
assert.equal(pendingB.id, 'draft-rain')
assert.equal(pendingC.id, 'draft-rain')
assert.equal(
  pendingReads,
  1,
  'pending draft lookup is in-flight deduped and cached',
)

healthTest.resetPandaAiOperationalState()
let healthCalls = 0

const healthFetch = async () => {
  healthCalls += 1

  return new Response(
    JSON.stringify({
      ok: true,
      status: 'healthy',
      bindingConfigured: true,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
      },
    },
  )
}

await getPandaAiHealth({
  fetchImpl: healthFetch,
})

await getPandaAiHealth({
  fetchImpl: healthFetch,
})

assert.equal(
  healthCalls,
  1,
  'health check uses TTL cache',
)

const fixedNow = 10_000

assert.equal(
  providerTest.resolveTimeoutBudget({
    timeoutMs: 8_000,
    deadlineAt: fixedNow + 2_500,
    now: fixedNow,
  }),
  2_500,
  'provider consumes only the remaining overall request budget',
)

assert.equal(
  providerTest.resolveTimeoutBudget({
    timeoutMs: 8_000,
    deadlineAt: fixedNow - 1,
    now: fixedNow,
  }),
  0,
  'expired deadline prevents a new provider request',
)

const viteServer = await createServer({
  logLevel: 'error',
  server: {
    hmr: false,
    middlewareMode: true,
  },
})

try {
  const {
    useAiTutorStore,
    __test__: storeTest,
  } = await viteServer.ssrLoadModule(
    '/src/stores/ai-tutor.store.js',
  )

  const { useAuthStore } = await viteServer.ssrLoadModule(
    '/src/stores/auth.store.js',
  )

  setActivePinia(createPinia())

  const authStore = useAuthStore()
  authStore.firebaseUser = {
    uid: 'learner-performance',
  }
  authStore.profile = {
    uid: 'learner-performance',
    role: 'user',
    status: 'active',
  }

  const aiStore = useAiTutorStore()
  const logUsage = async () => ({ ok: true })
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  function deferred() {
    let resolve
    const promise = new Promise((done) => {
      resolve = done
    })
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

  const firstRequest = aiStore.requestPanda(
    'trà',
    { askPanda: askFirst, logUsage },
  )

  await Promise.resolve()

  const duplicateRequest = aiStore.requestPanda(
    'trà',
    { askPanda: askFirst, logUsage },
  )

  assert.equal(
    requestCalls,
    1,
    'rapid double submit starts one lifecycle',
  )

  firstDeferred.resolve(answer('Trà'))

  const [firstResult, duplicateResult] = await Promise.all([
    firstRequest,
    duplicateRequest,
  ])

  assert.equal(firstResult.title, 'Trà')
  assert.equal(duplicateResult.title, 'Trà')

  const cached = await aiStore.requestPanda(
    'trà',
    {
      askPanda: async () => {
        requestCalls += 1
        return answer('unexpected')
      },
      logUsage,
    },
  )

  assert.equal(cached.title, 'Trà')
  assert.equal(
    requestCalls,
    1,
    'repeated exact success uses response cache',
  )

  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  const requestA = deferred()
  const requestB = deferred()
  let signalA = null

  const staleA = aiStore.requestPanda(
    'query A',
    {
      askPanda: async ({ signal }) => {
        signalA = signal
        return requestA.promise
      },
      logUsage,
    },
  )

  await Promise.resolve()

  const currentB = aiStore.requestPanda(
    'query B',
    {
      askPanda: async () => requestB.promise,
      logUsage,
    },
  )

  assert.equal(
    signalA?.aborted,
    true,
    'new query aborts the previous request',
  )

  requestB.resolve(answer('Result B'))
  await currentB

  requestA.resolve(answer('Result A'))
  assert.equal(await staleA, null)

  assert.equal(
    aiStore.result.title,
    'Result B',
    'stale response cannot overwrite a newer request',
  )
  assert.equal(aiStore.isSending, false)

  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  const timeoutStartedAt = Date.now()
  const timeoutResult = await aiStore.requestPanda(
    'performance timeout',
    {
      timeoutMs: 75,
      askPanda: async () => new Promise(() => {}),
      logUsage,
    },
  )
  const timeoutElapsed = Date.now() - timeoutStartedAt

  assert.equal(timeoutResult.status, 'timeout')
  assert.ok(
    timeoutElapsed < 500,
    `bounded test timeout expected, actual=${timeoutElapsed}ms`,
  )
} finally {
  await viteServer.close()
}

console.log('PASS test:phase3a-panda-performance')
