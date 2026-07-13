import assert from 'node:assert/strict'
import { buildPandaUsagePayload, getPandaDailyUsageDocumentId } from '../src/services/ai/hanyu-panda/logging/panda-usage-service.js'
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
assert.equal(withExternal.provider, 'cloudflare_workers_ai', 'provider set when external used')
assert.equal(withExternal.model, '@cf/model', 'model set when external used')
assert.equal(withExternal.validationStatus, 'meaning_mismatch', 'validation status canonical')
assert.equal(withExternal.knowledgeGapId, 'gap-1', 'knowledge gap id only when supplied')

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

console.table([
  { scenario: 'no external', provider: noExternal.provider, model: noExternal.model, gap: noExternal.knowledgeGapId || null },
  { scenario: 'external rejected', provider: withExternal.provider, model: withExternal.model, gap: withExternal.knowledgeGapId },
  { scenario: 'remote gap write', provider: null, model: null, gap: gap.gapId },
  { scenario: 'gap write skipped', provider: null, model: null, gap: skipped.gapId || null },
])
console.log('PASS test:panda-telemetry')
