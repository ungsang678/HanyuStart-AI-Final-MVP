import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  createDashboardActivityTrend7Days,
  createTodayPandaUsageSummary,
  sumDashboardTrend,
} from '../src/services/ai/hanyu-panda/panda-dashboard-trend.js'

const now = new Date('2026-07-17T12:00:00+07:00')
const points = createDashboardActivityTrend7Days({
  now,
  pandaLogs: [
    { id: 'p1', attempted: true, createdAt: '2026-07-11T02:00:00.000Z' },
    { id: 'p2', attempted: true, createdAt: '2026-07-14T03:00:00.000Z' },
    { id: 'p3', attempted: true, createdAt: '2026-07-17T01:00:00.000Z' },
    { id: 'ignored', attempted: false, createdAt: '2026-07-17T02:00:00.000Z' },
  ],
  quizAttempts: [
    { completedAt: '2026-07-16T04:00:00.000Z' },
  ],
  progressRows: [
    { updatedAt: '2026-07-15T05:00:00.000Z' },
  ],
})

assert.equal(points.length, 7)
assert.equal(sumDashboardTrend(points, 'ai'), 3)
assert.equal(sumDashboardTrend(points, 'quiz'), 1)
assert.equal(sumDashboardTrend(points, 'progress'), 1)
assert.deepEqual(points.map((point) => point.key), [
  '2026-07-11',
  '2026-07-12',
  '2026-07-13',
  '2026-07-14',
  '2026-07-15',
  '2026-07-16',
  '2026-07-17',
])


const todaySummary = createTodayPandaUsageSummary({
  logs: [
    { id: 'today-1', attempted: true, successful: true, createdAt: '2026-07-17T01:00:00.000Z', action: 'vocabulary' },
    { id: 'old', attempted: true, successful: true, createdAt: '2026-07-16T01:00:00.000Z', action: 'vocabulary' },
  ],
  productMetrics: { requests: 2, attempted: 2, successful: 2 },
}, now)
assert.equal(todaySummary.attemptedToday, 1)
assert.equal(todaySummary.successfulToday, 1)
assert.equal(todaySummary.productMetrics.requests, 1)

const dashboardSource = readFileSync('src/services/firestore/admin-dashboard-service.js', 'utf8')
assert.match(dashboardSource, /getHanyuPandaSevenDaySummary/u)
assert.match(dashboardSource, /pandaLogs: aiUsage7Days\.logs/u)
assert.match(dashboardSource, /createTodayPandaUsageSummary/u)
assert.match(dashboardSource, /Tổng yêu cầu Hanyu Panda trong ngày/u)
assert.doesNotMatch(dashboardSource, /createActivityTrend7Days\(aiUsageStats/u)

console.log('PASS test:dashboard-analytics-consistency')
