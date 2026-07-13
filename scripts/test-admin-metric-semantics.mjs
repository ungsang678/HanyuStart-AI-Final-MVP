import assert from 'node:assert/strict'
import { createAdminPandaMonitoringSummary } from '../src/services/ai/hanyu-panda/admin-panda-monitoring-service.js'
const now = new Date('2026-07-12T12:00:00Z')
const logs = [
 { id: 'l1', uid: 'u1', engine: 'hanyu_panda', environment: 'production', createdAt: now, status: 'success', source: 'bundled_knowledge', intent: 'vocabulary' },
 { id: 'l2', uid: 'u2', engine: 'hanyu_panda', environment: 'preview', createdAt: now, status: 'success', source: 'official_firestore', intent: 'vocabulary' },
 { id: 'l3', uid: 'demo', userName: 'HanyuStart Demo Learner', engine: 'hanyu_panda', environment: 'production', createdAt: now, status: 'success', source: 'official_firestore', intent: 'vocabulary' },
]
const summary = createAdminPandaMonitoringSummary({ logs, dailyUsage: [{ usedCount: 99, engine: 'hanyu_panda', environment: 'production', createdAt: now }], now })
assert.equal(summary.productMetrics.requests, 1)
assert.equal(summary.sourceDistribution.reduce((total, row) => total + row.count, 0), summary.productMetrics.requests)
assert.equal(summary.productMetrics.activeUsers, 1)
console.log('PASS test:admin-metric-semantics')
