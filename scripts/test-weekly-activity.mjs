import assert from 'node:assert/strict'
import { buildWeeklyLearningActivity, toLearningDateKey } from '../src/services/learning/learning-activity-service.js'
assert.equal(toLearningDateKey('2026-07-11T18:00:00.000Z'), '2026-07-12')
const days = buildWeeklyLearningActivity({ now: new Date('2026-07-12T12:00:00+07:00'), quizAttempts: [{ completedAt: '2026-07-11T18:00:00.000Z' }], practiceAttempts: [{ attemptedAt: '2026-07-11T18:05:00.000Z' }] })
assert.equal(days.find((day) => day.key === '2026-07-12').count, 2)
console.log('PASS test:weekly-activity')
