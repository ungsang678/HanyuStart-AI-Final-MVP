import assert from 'node:assert/strict'
import { buildPandaUsagePayload, getPandaDailyUsageDocumentId, logPandaUsage } from '../src/services/ai/hanyu-panda/logging/panda-usage-service.js'
import { getKnowledgeGapId, logPandaKnowledgeGap } from '../src/services/ai/hanyu-panda/logging/panda-knowledge-gap-service.js'

const baseAnswer = {
  mode: 'lookup',
  validation: { status: 'valid', errors: [], warnings: [] },
  meta: { requestId: 'req-test' },
}

const noExternal = buildPandaUsagePayload({
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'bundled_knowledge',
  status: 'success',
  answer: baseAnswer,
  externalAiUsed: false,
  aiProvider: 'cloudflare_workers_ai',
  model: '@cf/model',
})
assert.equal(noExternal.provider, null, 'provider null when externalAiUsed false')
assert.equal(noExternal.model, null, 'model null when externalAiUsed false')
assert.equal(noExternal.engine, 'hanyu_panda', 'engine canonical')
assert.equal(getPandaDailyUsageDocumentId('preview', '2026-07-11'), 'preview_2026-07-11', 'preview daily aggregate is environment-isolated')
assert.equal(getPandaDailyUsageDocumentId('production', '2026-07-11'), 'production_2026-07-11', 'production daily aggregate is environment-isolated')
assert.notEqual(getKnowledgeGapId('vocabulary:qua buoi', 'learner-a'), getKnowledgeGapId('vocabulary:qua buoi', 'learner-b'), 'gap IDs are isolated by learner ownership')

const withExternal = buildPandaUsagePayload({
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'cloudflare_workers_ai',
  status: 'rejected',
  answer: baseAnswer,
  externalAiUsed: true,
  aiProvider: 'cloudflare_workers_ai',
  model: '@cf/model',
  validationStatus: 'meaning_mismatch',
  knowledgeGapId: 'gap-1',
})
assert.equal(withExternal.engine, 'hanyu_panda', 'engine never becomes the provider')
assert.equal(withExternal.provider, 'cloudflare_workers_ai', 'provider set when external used')
assert.equal(withExternal.model, '@cf/model', 'model set when external used')
assert.equal(withExternal.validationStatus, 'meaning_mismatch', 'validation status canonical')
assert.equal(withExternal.knowledgeGapId, 'gap-1', 'knowledge gap id only when supplied')

const persistedDraft = buildPandaUsagePayload({
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'cloudflare_workers_ai',
  status: 'success',
  answer: {
    ...baseAnswer,
    draftId: 'draft-1',
    meta: {
      ...baseAnswer.meta,
      draftCreated: true,
      draftPersistenceAttempted: true,
      draftPersistenceFailed: false,
      draftPersistenceSkipped: false,
    },
  },
  externalAiUsed: true,
  aiProvider: 'cloudflare_workers_ai',
  model: '@cf/qwen/qwen3-30b-a3b-fp8',
})
assert.equal(persistedDraft.draftId, 'draft-1', 'draft id is preserved')
assert.equal(persistedDraft.draftCreated, true, 'created draft is not inferred only from id')
assert.equal(persistedDraft.draftPersistenceFailed, false)

const reusedDraft = buildPandaUsagePayload({
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'pending_draft',
  status: 'success',
  answer: { ...baseAnswer, draftId: 'draft-existing' },
})
assert.equal(reusedDraft.draftId, 'draft-existing')
assert.equal(reusedDraft.draftCreated, false, 'an existing draft id is not counted as newly created')


const cachedLookup = buildPandaUsagePayload({
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'cloudflare_workers_ai',
  status: 'success',
  requestId: 'cache-request-2',
  cacheHit: true,
  cacheLayer: 'client_memory',
  externalAiUsed: false,
  modelAttempted: false,
  attemptCount: 0,
})
assert.equal(cachedLookup.successful, true)
assert.equal(cachedLookup.cacheHit, true)
assert.equal(cachedLookup.modelAttempted, false)
assert.equal(cachedLookup.attemptCount, 0)
assert.equal(cachedLookup.provider, null)
assert.equal(cachedLookup.model, null)

const failedDraft = buildPandaUsagePayload({
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'cloudflare_workers_ai',
  status: 'success',
  answer: {
    ...baseAnswer,
    meta: {
      ...baseAnswer.meta,
      draftCreated: false,
      draftPersistenceAttempted: true,
      draftPersistenceFailed: true,
      draftPersistenceOperation: 'create_draft_transaction\nwith-control',
      draftPersistenceErrorCode: 'permission-denied',
      draftPersistenceErrorMessage: 'Missing or insufficient permissions.',
    },
  },
  externalAiUsed: true,
  aiProvider: 'cloudflare_workers_ai',
  model: '@cf/qwen/qwen3-30b-a3b-fp8',
})
assert.equal(failedDraft.draftCreated, false)
assert.equal(failedDraft.draftPersistenceFailed, true)
assert.equal(failedDraft.draftPersistenceOperation, 'create_draft_transaction with-control')
assert.equal(failedDraft.draftPersistenceErrorCode, 'permission-denied')
assert.equal(
  Object.values(failedDraft).some((value) => value === undefined),
  false,
  'telemetry payload must not contain undefined values',
)

function createFakeAdapter({ fail = false } = {}) {
  const store = new Map()
  return {
    store,
    db: { id: 'fake-db' },
    collections: { knowledgeGaps: 'knowledgeGaps' },
    firestoreApi: {
      doc: (_db, collectionName, id) => ({ id, path: `${collectionName}/${id}` }),
      serverTimestamp: () => new Date('2026-07-11T00:00:00.000Z'),
      runTransaction: async (_db, callback) => {
        if (fail) throw Object.assign(new Error('permission denied'), { code: 'permission-denied' })
        const tx = {
          get: async (ref) => ({ exists: () => store.has(ref.path), data: () => store.get(ref.path) }),
          set: (ref, data) => store.set(ref.path, data),
          update: (ref, data) => store.set(ref.path, { ...(store.get(ref.path) || {}), ...data }),
        }
        return callback(tx)
      },
    },
  }
}

const okAdapter = createFakeAdapter()
const gap = await logPandaKnowledgeGap({
  message: 'tra từ sữa hạt',
  intent: 'vocabulary',
  entities: { vietnameseText: 'sữa hạt', chineseTerms: [] },
  userId: 'learner-a',
  reason: 'vocabulary_missing',
  adapter: okAdapter,
})
assert.equal(gap.ok, true, 'gap remote write succeeds')
assert.equal(gap.skippedRemote, false, 'gap not skipped')
assert.ok(gap.gapId, 'gap id returned')
assert.equal(okAdapter.store.size, 1, 'gap persisted remotely')

const skipped = await logPandaKnowledgeGap({
  message: 'tra từ sữa hạt khác',
  intent: 'vocabulary',
  entities: { vietnameseText: 'sữa hạt khác', chineseTerms: [] },
  userId: 'learner-a',
  reason: 'vocabulary_missing',
  adapter: null,
})
assert.equal(skipped.ok, false, 'missing adapter is not reported as success')
assert.equal(skipped.skippedRemote, true, 'missing adapter skipped remote')


function createFakeUsageAdapter() {
  const store = new Map()
  const refPath = (ref) => ref.path

  return {
    store,
    db: { id: 'fake-usage-db' },
    collections: {
      users: 'users',
      aiUsageLogs: 'aiUsageLogs',
      aiDailyUsage: 'aiDailyUsage',
    },
    firestoreApi: {
      collection: (_db, ...parts) => ({ path: parts.join('/') }),
      doc: (parent, ...parts) => ({
        path: parent?.path
          ? [parent.path, ...parts].join('/')
          : parts.join('/'),
      }),
      serverTimestamp: () => new Date('2026-07-11T00:00:00.000Z'),
      runTransaction: async (_db, callback) => {
        const transaction = {
          get: async (ref) => ({
            exists: () => store.has(refPath(ref)),
            data: () => store.get(refPath(ref)),
          }),
          set: (ref, data) => store.set(refPath(ref), data),
          update: (ref, data) => store.set(refPath(ref), {
            ...(store.get(refPath(ref)) || {}),
            ...data,
          }),
        }
        return callback(transaction)
      },
    },
  }
}

const usageAdapter = createFakeUsageAdapter()
const usageOptions = {
  userId: 'learner-a',
  intent: 'vocabulary',
  source: 'cloudflare_workers_ai',
  status: 'success',
  requestId: 'idempotent-usage-1',
  externalAiUsed: true,
  provider: 'cloudflare_workers_ai',
  model: '@cf/qwen/qwen3-30b-a3b-fp8',
  modelAttempted: true,
  attemptCount: 1,
  successful: true,
  validationStatus: 'valid',
  adapter: usageAdapter,
}
const firstUsageWrite = await logPandaUsage(usageOptions)
const secondUsageWrite = await logPandaUsage({
  ...usageOptions,
  draftId: 'draft-idempotent',
  draftCreated: true,
  draftPersistenceAttempted: true,
})
assert.equal(firstUsageWrite.created, true)
assert.equal(secondUsageWrite.created, false, 'same requestId does not increment quota twice')
const dailyRows = [...usageAdapter.store.entries()]
  .filter(([path]) => path.includes('/aiDailyUsage/'))
assert.equal(dailyRows.length, 1)
assert.equal(dailyRows[0][1].usedCount, 1)
const logRow = [...usageAdapter.store.entries()]
  .find(([path]) => path.endsWith('/aiUsageLogs/idempotent-usage-1'))
assert.ok(logRow)
assert.equal(logRow[1].engine, 'hanyu_panda')
assert.equal(logRow[1].provider, 'cloudflare_workers_ai')
assert.equal(logRow[1].draftId, 'draft-idempotent')

console.table([
  { scenario: 'no external', provider: noExternal.provider, model: noExternal.model, gap: noExternal.knowledgeGapId || null },
  { scenario: 'external rejected', provider: withExternal.provider, model: withExternal.model, gap: withExternal.knowledgeGapId },
  { scenario: 'remote gap write', provider: null, model: null, gap: gap.gapId },
  { scenario: 'gap write skipped', provider: null, model: null, gap: skipped.gapId || null },
])
console.log('PASS test:panda-telemetry')
