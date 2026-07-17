import fs from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'

const PROJECT_ID = 'hanyustart-ai-notification-rules-test'
const FIRESTORE_EMULATOR_PORT = Number(process.env.FIRESTORE_EMULATOR_PORT || 8080)

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    host: '127.0.0.1',
    port: FIRESTORE_EMULATOR_PORT,
    rules: fs.readFileSync('firestore.rules', 'utf8'),
  },
})

function authed(uid) {
  return testEnv.authenticatedContext(uid).firestore()
}

function notificationPayload(id, overrides = {}) {
  return {
    id,
    recipientUserId: 'learner-a',
    userId: 'learner-a',
    recipientUid: 'learner-a',
    roleScope: 'user',
    type: 'lesson_completed',
    title: 'Lesson completed',
    message: 'You completed the lesson.',
    entityTitle: 'Family',
    entityType: 'lesson',
    entityId: 'lesson-family',
    eventKey: `lesson_completed:learner-a:${id}`,
    targetRoute: '/app/lessons/lesson-family',
    isRead: false,
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    readAt: null,
    deletedAt: null,
    source: {
      module: 'quiz',
      entityType: 'lesson',
      entityId: 'lesson-family',
    },
    ...overrides,
  }
}

try {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await Promise.all([
      setDoc(doc(db, 'users/learner-a'), { uid: 'learner-a', role: 'user', status: 'active' }),
      setDoc(doc(db, 'users/learner-b'), { uid: 'learner-b', role: 'user', status: 'active' }),
      setDoc(doc(db, 'users/admin-a'), { uid: 'admin-a', role: 'admin', status: 'active' }),
    ])
  })

  const learnerA = authed('learner-a')
  const learnerB = authed('learner-b')
  const adminA = authed('admin-a')
  const learnerReadRef = doc(learnerA, 'notifications/notif_learner_read')
  const learnerDeleteRef = doc(learnerA, 'notifications/notif_learner_delete')

  await assertSucceeds(setDoc(
    learnerReadRef,
    notificationPayload('notif_learner_read'),
  ))
  await assertSucceeds(setDoc(
    learnerDeleteRef,
    notificationPayload('notif_learner_delete'),
  ))
  await assertSucceeds(getDoc(learnerReadRef))

  // A learner list query must prove both ownership and non-deleted status.
  await assertFails(getDocs(query(
    collection(learnerA, 'notifications'),
    where('recipientUserId', '==', 'learner-a'),
  )))
  await assertSucceeds(getDocs(query(
    collection(learnerA, 'notifications'),
    where('recipientUserId', '==', 'learner-a'),
    where('isDeleted', '==', false),
  )))

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'notifications/notif_legacy_userid'), {
      ...notificationPayload('notif_legacy_userid'),
      recipientUserId: null,
      recipientUid: 'learner-a',
      userId: 'learner-a',
    })
  })
  await assertSucceeds(getDocs(query(
    collection(learnerA, 'notifications'),
    where('userId', '==', 'learner-a'),
    where('isDeleted', '==', false),
    where('recipientUserId', '==', null),
  )))

  await assertFails(setDoc(
    doc(learnerB, 'notifications/notif_cross_user'),
    notificationPayload('notif_cross_user'),
  ))
  await assertFails(setDoc(
    doc(learnerA, 'notifications/notif_system_forged'),
    notificationPayload('notif_system_forged', {
      type: 'system',
      eventKey: 'system:learner-a',
    }),
  ))
  await assertFails(setDoc(
    doc(learnerA, 'notifications/notif_missing_event'),
    notificationPayload('notif_missing_event', {
      eventKey: null,
    }),
  ))

  // FIX REGRESSION: read is a one-way transition with server timestamps.
  await assertSucceeds(updateDoc(learnerReadRef, {
    isRead: true,
    readAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(learnerReadRef, {
    isRead: false,
    readAt: null,
    updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(learnerReadRef, {
    readAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(learnerReadRef, {
    title: 'Tampered',
    updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(doc(learnerB, learnerReadRef.path), {
    isRead: true,
    readAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))

  // FIX REGRESSION: delete is soft-delete only and deletedAt must be request.time.
  await assertFails(updateDoc(learnerDeleteRef, {
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(learnerDeleteRef, {
    isDeleted: true,
    deletedAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(updateDoc(learnerDeleteRef, {
    isDeleted: true,
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))
  await assertFails(deleteDoc(learnerDeleteRef))

  // Admin Bell uses the same mutation contract on admin-scoped rows.
  const adminNotificationRef = doc(adminA, 'notifications/notif_admin_lesson')
  await assertSucceeds(setDoc(
    adminNotificationRef,
    notificationPayload('notif_admin_lesson', {
      recipientUserId: 'admin-a',
      userId: 'admin-a',
      recipientUid: 'admin-a',
      roleScope: 'admin',
      type: 'lesson_published',
      eventKey: null,
      source: {
        module: 'admin_cms',
        entityType: 'lesson',
        entityId: 'lesson-family',
      },
    }),
  ))
  await assertSucceeds(updateDoc(adminNotificationRef, {
    isRead: true,
    readAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(updateDoc(adminNotificationRef, {
    isDeleted: true,
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }))
  await assertFails(deleteDoc(adminNotificationRef))

  console.log('PASS test:firestore-notification-rules')
} finally {
  await testEnv.cleanup()
}
