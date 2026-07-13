import assert from 'node:assert/strict'

import {
  PANDA_MONITORING_TIME_SCOPES,
  createAdminPandaMonitoringSummary,
} from '../src/services/ai/hanyu-panda/admin-panda-monitoring-service.js'
import { PANDA_ENGINE, PANDA_SOURCES, PANDA_STATUSES, PANDA_VALIDATION_STATUSES } from '../src/services/ai/hanyu-panda/panda-contract.js'

const now = new Date('2026-07-11T10:00:00.000Z')
const today = '2026-07-11'
const logs = [
  { id: 'official-1', uid: 'u1', engine: PANDA_ENGINE, environment: 'production', mode: 'lookup', intent: 'vocabulary', status: PANDA_STATUSES.SUCCESS, source: PANDA_SOURCES.OFFICIAL_FIRESTORE, dateKey: today, createdAt: now.toISOString() },
  { id: 'fallback-1', uid: 'u2', engine: PANDA_ENGINE, environment: 'production', mode: 'lookup', intent: 'vocabulary', status: PANDA_STATUSES.FALLBACK, source: PANDA_SOURCES.SAFE_FALLBACK, dateKey: today, createdAt: now.toISOString(), knowledgeGapId: 'gap_1' },
  { id: 'rejected-1', uid: 'u1', engine: PANDA_ENGINE, environment: 'production', mode: 'lookup', intent: 'vocabulary', status: PANDA_STATUSES.REJECTED, source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI, externalAiUsed: true, provider: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI, model: '@cf/test', validationStatus: PANDA_VALIDATION_STATUSES.MEANING_MISMATCH, latencyMs: 100, dateKey: today, createdAt: now.toISOString() },
  { id: 'draft-1-log', uid: 'u3', engine: PANDA_ENGINE, environment: 'production', mode: 'lookup', intent: 'vocabulary', status: PANDA_STATUSES.SUCCESS, source: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI, externalAiUsed: true, provider: PANDA_SOURCES.CLOUDFLARE_WORKERS_AI, model: '@cf/test', validationStatus: PANDA_VALIDATION_STATUSES.VALID, draftId: 'draft_1', latencyMs: 300, dateKey: today, createdAt: now.toISOString() },
  { id: 'practice-1', uid: 'u4', engine: PANDA_ENGINE, environment: 'production', mode: 'practice', intent: 'practice', status: PANDA_STATUSES.SUCCESS, source: PANDA_SOURCES.OFFICIAL_FIRESTORE, externalAiUsed: false, dateKey: today, createdAt: now.toISOString() },
  { id: 'preview-1', uid: 'preview-user', engine: PANDA_ENGINE, environment: 'preview', status: PANDA_STATUSES.SUCCESS, source: PANDA_SOURCES.OFFICIAL_FIRESTORE, dateKey: today, createdAt: now.toISOString() },
  { id: 'legacy-1', uid: 'legacy-user', status: PANDA_STATUSES.SUCCESS, source: PANDA_SOURCES.OFFICIAL_FIRESTORE, dateKey: today, createdAt: now.toISOString() },
  { id: 'demo-1', uid: 'demo-user', userName: 'HanyuStart Demo Learner', engine: PANDA_ENGINE, environment: 'production', status: PANDA_STATUSES.SUCCESS, source: PANDA_SOURCES.OFFICIAL_FIRESTORE, dateKey: today, createdAt: now.toISOString() },
]

const drafts = [
  { id: 'draft_1', reviewStatus: 'pending' },
  { id: 'draft_approved', reviewStatus: 'approved', publishedVocabularyId: 'vocab_1' },
]
const knowledgeGaps = [
  { id: 'gap_1', status: 'open' },
  { id: 'gap_2', status: 'resolved' },
]

const summary = createAdminPandaMonitoringSummary({
  logs,
  dailyUsage: [{ uid: 'u1', usedCount: 2, engine: PANDA_ENGINE, environment: 'production', dateKey: today }],
  drafts,
  knowledgeGaps,
  environment: 'production',
  engine: PANDA_ENGINE,
  timeScope: PANDA_MONITORING_TIME_SCOPES.TODAY,
  now,
})

assert.equal(summary.productMetrics.requests, 5, 'production excludes preview, legacy_unknown and demo rows')
assert.equal(summary.productMetrics.activeUsers, 4, 'active users are scoped to canonical production telemetry')
assert.equal(summary.productMetrics.successRate, 60, 'success rate uses status=success denominator')
assert.equal(summary.productMetrics.fallback, 1, 'fallback is counted separately from system errors')
assert.equal(summary.failedToday, 1, 'rejected external output is failure; safe fallback is not system error')
assert.equal(summary.productMetrics.openKnowledgeGaps, 1, 'open knowledge gaps are counted from remote gaps')
assert.equal(summary.productMetrics.pendingDrafts, 1, 'pending drafts use reviewStatus=pending')
assert.equal(summary.sourceDistribution.find((row) => row.source === PANDA_SOURCES.OFFICIAL_FIRESTORE).count, 2)
assert.equal(summary.sourceDistribution.find((row) => row.source === PANDA_SOURCES.CLOUDFLARE_WORKERS_AI).count, 2)
assert.equal(summary.sourceDistribution.find((row) => row.source === PANDA_SOURCES.SAFE_FALLBACK).count, 1)
assert.equal(summary.providerMetrics.externalCalls, 2)
assert.equal(summary.providerMetrics.validOutputs, 1)
assert.equal(summary.providerMetrics.rejectedOutputs, 1)
assert.equal(summary.providerMetrics.averageLatencyMs, 200)
assert.equal(summary.providerMetrics.p95LatencyMs, 300)
assert.equal(summary.qualityFunnel.find((step) => step.key === 'external_request').count, 2)
assert.equal(summary.qualityFunnel.find((step) => step.key === 'valid_output').count, 1)
assert.equal(summary.qualityFunnel.find((step) => step.key === 'pending_draft').count, 1, 'same draft is not double counted')
assert.equal(summary.qualityFunnel.find((step) => step.key === 'published_official').count, 0, 'unlinked global approvals must not enter a scoped funnel')
assert.ok(summary.recentActivity.some((row) => row.label === 'Tra cứu · Câu trả lời giới hạn'), 'fallback activity is not labeled as generic error')
assert.ok(summary.recentActivity.some((row) => row.label === 'AI bổ sung · Output bị từ chối'), 'rejected provider output has explicit label')
assert.ok(summary.recentActivity.some((row) => row.label === 'Luyện tập · Hoàn thành'), 'practice activity is separated from lookup')

const previewSummary = createAdminPandaMonitoringSummary({ logs, environment: 'preview', engine: PANDA_ENGINE, timeScope: PANDA_MONITORING_TIME_SCOPES.TODAY, now })
assert.equal(previewSummary.productMetrics.requests, 1, 'preview filter only includes preview telemetry')
assert.equal(Number.isNaN(summary.productMetrics.successRate), false, 'metrics must not produce NaN')

console.table(summary.sourceDistribution.filter((row) => row.count > 0))
console.log('PASS test:admin-panda-monitoring')