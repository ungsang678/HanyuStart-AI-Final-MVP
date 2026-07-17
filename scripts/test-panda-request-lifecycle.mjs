import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

function deferred() {
  let resolve
  let reject

  const promise = new Promise((done, fail) => {
    resolve = done
    reject = fail
  })

  return {
    promise,
    resolve,
    reject,
  }
}

function successAnswer(title, requestId = null) {
  return {
    ok: true,
    mode: 'lookup',
    type: 'vocabulary',
    intent: 'vocabulary',
    status: 'success',
    source: 'bundled_knowledge',
    title,
    meta: {
      requestId,
    },
  }
}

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
    uid: 'learner-lifecycle',
  }
  authStore.profile = {
    uid: 'learner-lifecycle',
    role: 'user',
    status: 'active',
  }

  const aiStore = useAiTutorStore()

  // Case 1: rapid duplicate submission creates one logical request.
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  const duplicateDeferred = deferred()
  let duplicateCalls = 0

  const duplicateAsk = ({ requestId }) => {
    duplicateCalls += 1
    return duplicateDeferred.promise.then(() =>
      successAnswer('Dâu tây', requestId))
  }

  const duplicateA = aiStore.requestPanda(
    'dâu tây',
    { askPanda: duplicateAsk },
  )

  await Promise.resolve()

  const duplicateB = aiStore.requestPanda(
    'dâu tây',
    { askPanda: duplicateAsk },
  )

  assert.equal(
    duplicateCalls,
    1,
    'double submit starts one logical request',
  )

  duplicateDeferred.resolve()

  const [duplicateResultA, duplicateResultB] = await Promise.all([
    duplicateA,
    duplicateB,
  ])

  assert.equal(duplicateResultA.title, 'Dâu tây')
  assert.equal(duplicateResultB.title, 'Dâu tây')
  assert.equal(aiStore.result.title, 'Dâu tây')

  // Case 2: a sequential trusted-source cache hit is a fresh lookup without a model attempt.
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  let sequentialAiCalls = 0
  const cacheTelemetryCalls = []
  const sequentialAsk = ({ requestId }) => {
    sequentialAiCalls += 1

    return Promise.resolve({
      ...successAnswer('Chồng', requestId),
      externalAiUsed: false,
      modelAttempted: false,
      attemptCount: 0,
      draftCreated: false,
      draftPersistenceAttempted: false,
      meta: {
        requestId,
        externalAiUsed: false,
        modelAttempted: false,
        attemptCount: 0,
        draftCreated: false,
        draftPersistenceAttempted: false,
      },
    })
  }
  const captureCacheTelemetry = (payload) => {
    cacheTelemetryCalls.push(payload)
    return Promise.resolve({ ok: true })
  }

  const sequentialFirst = await aiStore.requestPanda(
    'chồng',
    {
      askPanda: sequentialAsk,
      logUsage: captureCacheTelemetry,
    },
  )
  const sequentialSecond = await aiStore.requestPanda(
    'chồng',
    {
      askPanda: sequentialAsk,
      logUsage: captureCacheTelemetry,
    },
  )

  assert.equal(sequentialAiCalls, 1, 'cache hit does not call AI again')
  assert.notEqual(
    sequentialFirst.meta.requestId,
    sequentialSecond.meta.requestId,
    'each sequential submit receives a fresh requestId',
  )
  assert.equal(cacheTelemetryCalls.length, 1, 'cache hit writes one logical usage event')
  assert.equal(cacheTelemetryCalls[0].requestId, sequentialSecond.meta.requestId)
  assert.equal(cacheTelemetryCalls[0].cacheHit, true)
  assert.equal(cacheTelemetryCalls[0].cacheLayer, 'client_memory')
  assert.equal(cacheTelemetryCalls[0].externalAiUsed, false)
  assert.equal(cacheTelemetryCalls[0].modelAttempted, false)
  assert.equal(cacheTelemetryCalls[0].attemptCount, 0)
  assert.equal(cacheTelemetryCalls[0].retryUsed, false)
  assert.equal(cacheTelemetryCalls[0].draftCreated, false)
  assert.equal(cacheTelemetryCalls[0].draftPersistenceAttempted, false)
  assert.equal(cacheTelemetryCalls[0].draftPersistenceFailed, false)
  assert.equal(cacheTelemetryCalls[0].draftPersistenceSkipped, false)
  assert.equal(cacheTelemetryCalls[0].draftId, null)
  assert.equal(sequentialSecond.cacheHit, true)
  assert.equal(sequentialSecond.cacheLayer, 'client_memory')
  assert.equal(sequentialSecond.externalAiUsed, false)
  assert.equal(sequentialSecond.modelAttempted, false)
  assert.equal(sequentialSecond.attemptCount, 0)
  assert.equal(sequentialSecond.draftCreated, false)
  assert.equal(sequentialFirst.draftCreated, false, 'cached clone does not mutate original result')

  // Case 2b: external AI and pending-draft results stay out of client cache so
  // a newly approved official vocabulary is not hidden by stale UI memory.
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  let externalAiCalls = 0
  const externalAsk = ({ requestId }) => {
    externalAiCalls += 1

    return Promise.resolve({
      ...successAnswer('AI draft husband', requestId),
      source: 'cloudflare_workers_ai',
      externalAiUsed: true,
      modelAttempted: true,
      attemptCount: 1,
      draftId: 'draft-husband',
      draftCreated: true,
      draftPersistenceAttempted: true,
      meta: {
        requestId,
        externalAiUsed: true,
        modelAttempted: true,
        attemptCount: 1,
        draftId: 'draft-husband',
        draftCreated: true,
        draftPersistenceAttempted: true,
      },
    })
  }

  const externalFirst = await aiStore.requestPanda(
    'AI draft husband',
    { askPanda: externalAsk },
  )
  const externalSecond = await aiStore.requestPanda(
    'AI draft husband',
    { askPanda: externalAsk },
  )

  assert.equal(externalAiCalls, 2, 'external AI answer is not client cached')
  assert.notEqual(
    externalFirst.meta.requestId,
    externalSecond.meta.requestId,
    'non-cached external AI submits each receive a fresh requestId',
  )
  assert.notEqual(externalSecond.cacheHit, true)
  assert.equal(externalSecond.draftCreated, true)

  // Case 3: Query B aborts Query A and only B can commit.
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  const requestADeferred = deferred()
  const requestBDeferred = deferred()
  const observedSignals = new Map()

  const switchingAsk = ({ message, signal, requestId }) => {
    observedSignals.set(message, signal)

    if (message === 'query A') {
      return requestADeferred.promise.then(() =>
        successAnswer('Result A', requestId))
    }

    return requestBDeferred.promise.then(() =>
      successAnswer('Result B', requestId))
  }

  const requestA = aiStore.requestPanda(
    'query A',
    { askPanda: switchingAsk },
  )

  await Promise.resolve()

  const requestB = aiStore.requestPanda(
    'query B',
    { askPanda: switchingAsk },
  )

  assert.equal(
    observedSignals.get('query A')?.aborted,
    true,
    'Query B aborts Query A signal',
  )

  requestBDeferred.resolve()
  const resultB = await requestB

  requestADeferred.resolve()
  const staleResultA = await requestA

  assert.equal(staleResultA, null, 'aborted Query A resolves without UI error')
  assert.equal(resultB.title, 'Result B')
  assert.equal(aiStore.result.title, 'Result B')
  assert.equal(aiStore.isSending, false)

  // Case 4: manual cancel aborts the active request silently.
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  const cancelDeferred = deferred()
  let cancelSignal = null

  const cancelRequest = aiStore.requestPanda(
    'manual cancel',
    {
      askPanda: ({ signal }) => {
        cancelSignal = signal
        return cancelDeferred.promise
      },
    },
  )

  await Promise.resolve()

  const cancelled = aiStore.cancelPendingRequest('cancelled')

  assert.equal(cancelled, true)
  assert.equal(cancelSignal?.aborted, true)
  assert.equal(await cancelRequest, null)
  assert.equal(aiStore.requestState, 'idle')
  assert.equal(aiStore.error, '')

  // Case 5: overall timeout stops a dependency that ignores AbortSignal.
  storeTest.clearResultCache()
  storeTest.clearLifecycle(aiStore)

  const timeoutStartedAt = Date.now()

  const timeoutResult = await aiStore.requestPanda(
    'timeout query',
    {
      timeoutMs: 60,
      askPanda: () => new Promise(() => {}),
    },
  )

  const timeoutElapsed = Date.now() - timeoutStartedAt

  assert.equal(timeoutResult.status, 'timeout')
  assert.equal(timeoutResult.ok, false)
  assert.equal(aiStore.requestState, 'timeout')
  assert.equal(aiStore.isSending, false)
  assert.equal(aiStore.error, '')
  assert.ok(
    timeoutElapsed < 500,
    `test timeout must complete quickly, actual=${timeoutElapsed}ms`,
  )

  console.table([
    {
      case: 'duplicate submit',
      pass: duplicateCalls === 1,
    },
    {
      case: 'sequential cache submit',
      pass: sequentialAiCalls === 1
        && cacheTelemetryCalls.length === 1
        && sequentialFirst.meta.requestId !== sequentialSecond.meta.requestId,
    },
    {
      case: 'external AI not cached',
      pass: externalAiCalls === 2,
    },
    {
      case: 'A superseded by B',
      pass: aiStore.result?.status === 'timeout'
        || resultB.title === 'Result B',
    },
    {
      case: 'manual cancel',
      pass: cancelSignal?.aborted === true,
    },
    {
      case: 'overall timeout',
      pass: timeoutResult.status === 'timeout',
    },
  ])

  console.log('PASS test:panda-request-lifecycle')
} finally {
  await viteServer.close()
}
