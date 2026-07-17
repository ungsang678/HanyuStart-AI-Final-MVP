import assert from 'node:assert/strict'

import {
  LEARNER_NOTIFICATION_TYPES,
  NOTIFICATION_ROLE_SCOPES,
  createNotificationEventId,
  createQuizProgressNotificationEvents,
} from '../src/services/firestore/notification-events.js'

const lesson = {
  id: 'lesson-family',
  titleVi: 'Gia đình',
}

const firstCompletionEvents = createQuizProgressNotificationEvents({
  uid: 'learner-1',
  lesson,
  attemptId: 'quiz__attempt_1',
  score: 80,
  existingProgress: { status: 'in_progress', bestScore: 50 },
})

assert.equal(firstCompletionEvents.length, 2)
assert.deepEqual(
  firstCompletionEvents.map((event) => event.type),
  [
    LEARNER_NOTIFICATION_TYPES.LESSON_COMPLETED,
    LEARNER_NOTIFICATION_TYPES.QUIZ_PERSONAL_BEST,
  ],
)
assert.ok(firstCompletionEvents.every((event) => event.roleScope === NOTIFICATION_ROLE_SCOPES.USER))
assert.ok(firstCompletionEvents.every((event) => event.recipientUserId === 'learner-1'))
assert.ok(firstCompletionEvents.every((event) => event.eventKey.includes('learner-1')))
assert.equal(firstCompletionEvents[0].entityType, 'lesson')
assert.equal(firstCompletionEvents[1].entityType, 'quizAttempt')

const replayId = createNotificationEventId(firstCompletionEvents[0].eventKey)
assert.equal(replayId, createNotificationEventId(firstCompletionEvents[0].eventKey))
assert.notEqual(replayId, createNotificationEventId(firstCompletionEvents[1].eventKey))

const completedNoBestEvents = createQuizProgressNotificationEvents({
  uid: 'learner-1',
  lesson,
  attemptId: 'quiz__attempt_2',
  score: 75,
  existingProgress: { status: 'completed', bestScore: 80 },
})
assert.deepEqual(completedNoBestEvents, [])

const newBestOnlyEvents = createQuizProgressNotificationEvents({
  uid: 'learner-1',
  lesson,
  attemptId: 'quiz__attempt_3',
  score: 95,
  existingProgress: { status: 'completed', bestScore: 80 },
})
assert.equal(newBestOnlyEvents.length, 1)
assert.equal(newBestOnlyEvents[0].type, LEARNER_NOTIFICATION_TYPES.QUIZ_PERSONAL_BEST)
assert.equal(newBestOnlyEvents[0].targetRoute, '/app/quiz-results/quiz__attempt_3')

console.log('PASS test:notification-lifecycle')
