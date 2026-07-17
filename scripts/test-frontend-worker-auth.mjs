import assert from 'node:assert/strict'

import {
  authenticatedWorkerFetch,
} from '../src/services/ai/hanyu-panda/authenticated-worker-fetch.js'
import {
  callAiVocabularyLookup,
  __test__ as vocabularyProviderTest,
} from '../src/services/ai/hanyu-panda/providers/ai-vocabulary-provider.js'
import {
  requestDailyStudyTip,
} from '../src/services/ai/hanyu-panda/providers/ai-study-tip-provider.js'
import {
  prepareHanyuPandaRequest,
} from '../src/services/ai/hanyu-panda/panda-router-service.js'

function response(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  })
}

function fakeFirebaseUser(tokens = ['token-normal']) {
  const calls = []
  const user = {
    async getIdToken(forceRefresh) {
      calls.push(forceRefresh)
      const index = forceRefresh ? 1 : 0
      return tokens[index] || tokens[0]
    },
  }

  return { calls, user }
}

const normalUser = fakeFirebaseUser()
let normalRequest = null
const normalResponse = await authenticatedWorkerFetch(
  'https://worker.test/vocabulary',
  {
    method: 'POST',
    body: '{"query":"test"}',
  },
  {
    fetchImpl: async (_url, init) => {
      normalRequest = init
      return response({ ok: true })
    },
    getCurrentUser: () => normalUser.user,
    requestId: 'frontend-auth-normal',
    deadlineAt: Date.now() + 2_000,
  },
)

assert.equal(normalResponse.status, 200)
assert.deepEqual(normalUser.calls, [false])
assert.equal(normalRequest.headers.get('Authorization'), 'Bearer token-normal')
assert.equal(normalRequest.headers.get('X-Request-ID'), 'frontend-auth-normal')
assert.equal(normalRequest.body, '{"query":"test"}')

const retryUser = fakeFirebaseUser(['token-stale', 'token-refreshed'])
const retryRequests = []
const sharedSignal = new AbortController().signal
let retryFetchCalls = 0

const retryResponse = await authenticatedWorkerFetch(
  'https://worker.test/vocabulary',
  {
    method: 'POST',
    body: '{"query":"same-body"}',
    signal: sharedSignal,
  },
  {
    fetchImpl: async (_url, init) => {
      retryFetchCalls += 1
      retryRequests.push(init)
      return retryFetchCalls === 1
        ? response({ ok: false, error: 'unauthorized' }, 401)
        : response({ ok: true })
    },
    getCurrentUser: () => retryUser.user,
    requestId: 'frontend-auth-retry',
    deadlineAt: Date.now() + 2_000,
  },
)

assert.equal(retryResponse.status, 200)
assert.deepEqual(retryUser.calls, [false, true])
assert.equal(retryRequests.length, 2)
assert.equal(retryRequests[0].body, retryRequests[1].body)
assert.equal(retryRequests[0].signal, retryRequests[1].signal)
assert.equal(retryRequests[0].headers.get('X-Request-ID'), 'frontend-auth-retry')
assert.equal(retryRequests[1].headers.get('X-Request-ID'), 'frontend-auth-retry')
assert.equal(retryRequests[0].headers.get('Authorization'), 'Bearer token-stale')
assert.equal(retryRequests[1].headers.get('Authorization'), 'Bearer token-refreshed')

const deniedUser = fakeFirebaseUser(['token-stale', 'token-refreshed'])
let deniedCalls = 0
const deniedResponse = await authenticatedWorkerFetch(
  'https://worker.test/vocabulary',
  { method: 'POST', body: '{}' },
  {
    fetchImpl: async () => {
      deniedCalls += 1
      return response({ ok: false, error: 'unauthorized' }, 401)
    },
    getCurrentUser: () => deniedUser.user,
    requestId: 'frontend-auth-denied',
    deadlineAt: Date.now() + 2_000,
  },
)

assert.equal(deniedResponse.status, 401)
assert.equal(deniedCalls, 2, '401 is retried once only')
assert.deepEqual(deniedUser.calls, [false, true])

await assert.rejects(
  authenticatedWorkerFetch(
    'https://worker.test/vocabulary',
    { method: 'POST', body: '{}' },
    {
      fetchImpl: async () => response({ ok: true }),
      getCurrentUser: () => null,
      requestId: 'frontend-auth-missing',
      deadlineAt: Date.now() + 2_000,
    },
  ),
  (error) => error?.code === 'authentication_required',
)

const prepared = prepareHanyuPandaRequest('mặt trời').canonicalQuery
const providerUser = fakeFirebaseUser()
let providerRequest = null
const rateLimited = await callAiVocabularyLookup(prepared, {
  getCurrentUser: () => providerUser.user,
  requestId: 'frontend-provider-rate',
  fetchImpl: async (_url, init) => {
    providerRequest = init
    return response(
      { ok: false, error: 'rate_limited', retryAfterSeconds: 7 },
      429,
      {
        'Retry-After': '7',
        'X-Request-ID': 'worker-rate-id',
      },
    )
  },
})

assert.equal(rateLimited.error, 'rate_limited')
assert.equal(rateLimited.retryAfterSeconds, 7)
assert.equal(rateLimited.requestId, 'worker-rate-id')
assert.equal(providerRequest.headers.get('Authorization'), 'Bearer token-normal')
assert.equal(providerRequest.headers.get('X-Request-ID'), 'frontend-provider-rate')

const outbound = JSON.parse(providerRequest.body)
assert.deepEqual(outbound.query, prepared, 'provider preserves the full Stage 1 canonical query')
assert.equal(
  vocabularyProviderTest.buildCanonicalQuery(prepared).queryHash,
  prepared.queryHash,
)

const rejectedProviderUser = fakeFirebaseUser(['token-stale', 'token-refreshed'])
let rejectedProviderCalls = 0
const authenticationRequired = await callAiVocabularyLookup(prepared, {
  getCurrentUser: () => rejectedProviderUser.user,
  requestId: 'frontend-provider-auth',
  fetchImpl: async () => {
    rejectedProviderCalls += 1
    return response({ ok: false, error: 'invalid_token' }, 401)
  },
})

assert.equal(authenticationRequired.error, 'authentication_required')
assert.equal(rejectedProviderCalls, 2)
assert.deepEqual(rejectedProviderUser.calls, [false, true])

const recommendation = {
  facts: {
    targetLessonId: 'lesson-1',
    targetLessonTitle: 'Bài 1',
    reasonCode: 'review_due',
    weakQuestionCount: 1,
    reviewDueCount: 1,
    recentIncorrectCount: 1,
    recentQuizScore: 70,
    bestScore: 80,
  },
  allowedAction: {
    type: 'open_practice',
    targetId: 'lesson-1',
  },
}
const studyTipUser = fakeFirebaseUser(['tip-stale', 'tip-refreshed'])
let studyTipCalls = 0
const studyTip = await requestDailyStudyTip(recommendation, {
  configuredUrl: 'https://worker.test',
  getCurrentUser: () => studyTipUser.user,
  requestId: 'frontend-study-tip',
  fetchImpl: async (_url, init) => {
    studyTipCalls += 1
    assert.equal(init.headers.get('X-Request-ID'), 'frontend-study-tip')
    return studyTipCalls === 1
      ? response({ ok: false, error: 'unauthorized' }, 401)
      : response({
        ok: true,
        action: 'generate_daily_study_tip',
        data: {
          title: 'Mẹo học hôm nay',
          tipVi: 'Bạn có 1 câu cần củng cố trong Bài 1.',
          reasonVi: 'Hãy luyện lại hôm nay.',
          actionLabel: 'Bắt đầu luyện tập',
          actionType: 'open_practice',
          targetId: 'lesson-1',
        },
        validation: { status: 'valid', errors: [] },
        requestId: 'worker-study-tip',
      })
  },
})

assert.equal(studyTip.ok, true)
assert.equal(studyTipCalls, 2)
assert.deepEqual(studyTipUser.calls, [false, true])
assert.equal(studyTip.meta.requestId, 'worker-study-tip')

console.log('PASS test:frontend-worker-auth')
