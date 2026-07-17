import assert from 'node:assert/strict'

import {
  PANDA_MONITORING_TIME_SCOPES,
  createAdminPandaMonitoringSummary,
} from '../src/services/ai/hanyu-panda/admin-panda-monitoring-service.js'

const now = new Date('2026-07-11T10:00:00.000Z')
const base = {
  engine: 'hanyu_panda',
  environment: 'production',
  intent: 'vocabulary',
  createdAt: now.toISOString(),
  validationStatus: 'not_applicable',
  cacheHit: false,
}
const logs = [
  { ...base, id: 'ai', requestId: 'ai', status: 'success', source: 'cloudflare_workers_ai', externalAiUsed: true, provider: 'cloudflare_workers_ai', model: '@cf/qwen/qwen3-30b-a3b-fp8', queryHash: 'hash-ai', validationStatus: 'valid', draftPersistenceFailed: true, draftPersistenceOperation: 'create_draft_transaction', draftPersistenceErrorCode: 'permission-denied', draftPersistenceErrorMessage: 'Missing or insufficient permissions.' },
  { ...base, id: 'trusted', requestId: 'trusted', status: 'success', source: 'firestore_official', verificationLevel: 'trusted' },
  { ...base, id: 'review', requestId: 'review', status: 'requires_review', source: 'cloudflare_workers_ai', externalAiUsed: true, provider: 'cloudflare_workers_ai', model: '@cf/qwen/qwen3-30b-a3b-fp8', queryHash: 'hash-review', validationStatus: 'requires_review', warnings: ['trusted_evidence_missing'] },
  { ...base, id: 'clarify', requestId: 'clarify', status: 'clarify', source: 'clarification' },
  { ...base, id: 'rejected', requestId: 'rejected', status: 'rejected', source: 'safe_fallback', validationStatus: 'rejected', reasonCodes: ['meaning_mismatch'] },
  { ...base, id: 'timeout', requestId: 'timeout', status: 'timeout', source: 'safe_fallback' },
  { ...base, id: 'rate', requestId: 'rate', status: 'rate_limited', source: 'safe_fallback' },
  { ...base, id: 'offline', requestId: 'offline', status: 'offline', source: 'safe_fallback' },
  { ...base, id: 'duplicate-ai', requestId: 'ai', status: 'success', source: 'cloudflare_workers_ai', externalAiUsed: true, provider: 'cloudflare_workers_ai', model: '@cf/qwen/qwen3-30b-a3b-fp8', queryHash: 'hash-ai', validationStatus: 'valid' },
  { ...base, id: 'development-only', requestId: 'development-only', environment: 'development', status: 'success', source: 'cloudflare_workers_ai', externalAiUsed: true, provider: 'cloudflare_workers_ai', model: '@cf/qwen/qwen3-30b-a3b-fp8', queryHash: 'hash-development', validationStatus: 'valid' },
  { id: 'legacy-review', requestId: 'legacy-review', engine: 'hanyu_panda', environment: 'production', status: 'pending_review', source: 'cloudflare_workers_ai', createdAt: now.toISOString() },
]

const summary = createAdminPandaMonitoringSummary({
  logs,
  environment: 'production',
  timeScope: PANDA_MONITORING_TIME_SCOPES.TODAY,
  now,
})

assert.equal(summary.productMetrics.requests, 9, 'requestId is the analytics deduplication key')
assert.equal(summary.providerMetrics.validOutputs, 1)
assert.equal(summary.productMetrics.trusted, 1)
assert.equal(summary.productMetrics.reviewRequired, 2)
assert.equal(summary.productMetrics.clarification, 1)
assert.equal(summary.productMetrics.hardRejected, 1)
assert.equal(summary.productMetrics.timeout, 1)
assert.equal(summary.productMetrics.rateLimited, 1)
assert.equal(summary.productMetrics.fallback, 4)
assert.equal(summary.productMetrics.draftPersistenceFailed, 1)
assert.equal(summary.rejectionReasonDistribution.length, 1, 'only hard rejected rows contribute rejection reasons')
assert.equal(summary.reviewWarningDistribution[0].reason, 'trusted_evidence_missing')
assert.equal(summary.recentActivity.find((row) => row.requestId === 'review').label, 'Cần kiểm duyệt')
assert.equal(summary.recentActivity.find((row) => row.requestId === 'clarify').label, 'Cần làm rõ')
assert.equal(summary.recentActivity.find((row) => row.requestId === 'timeout').label, 'Quá thời gian')
assert.equal(
  summary.recentActivity.find((row) => row.requestId === 'ai').draftPersistenceOperation,
  'create_draft_transaction',
)

const dashboardToday = summary.totalToday
const monitoringToday = summary.productMetrics.successful
assert.equal(dashboardToday, monitoringToday, 'Dashboard and monitoring share the successful lookup definition')
assert.equal(summary.productMetrics.requests, 9, 'attempted requests remain available as a separate metric')

const developmentSummary = createAdminPandaMonitoringSummary({ logs, environment: 'development', timeScope: PANDA_MONITORING_TIME_SCOPES.TODAY, now })
assert.equal(developmentSummary.productMetrics.requests, 1, 'development telemetry does not leak into production')
assert.equal(summary.productMetrics.hardRejected, 1, 'legacy requires_review is not inferred as rejected')

console.log('PASS test:admin-panda-monitoring')
