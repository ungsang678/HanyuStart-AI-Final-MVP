import { pathToFileURL } from 'node:url'

import {
  getSeedAccounts,
  handleSeedScriptError,
  initializeFirebaseAdmin,
} from './firebase-admin-init.mjs'

const expectedTopicIds = [
  'greetings',
  'numbers',
  'family',
  'food',
  'shopping',
  'travel',
  'classroom',
  'dates-time',
]

const expectedLessonIds = [
  'lesson-greetings-basic',
  'lesson-numbers-1-10',
  'lesson-family-basic',
  'lesson-food-basic',
  'lesson-shopping-basic',
  'lesson-travel-basic',
  'lesson-classroom-phrases',
  'lesson-dates-time-basic',
]

function record(condition, message, failures) {
  if (!condition) failures.push(message)
}

function inspectForForbiddenImagePayload(value, path = 'root', failures = []) {
  if (value == null) return failures

  if (typeof value === 'string') {
    if (value.startsWith('data:image')) {
      failures.push(`${path} contains a data:image payload.`)
    }

    if (value.length > 4000 && /^[A-Za-z0-9+/=]+$/.test(value)) {
      failures.push(`${path} looks like a large base64 payload.`)
    }

    return failures
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => inspectForForbiddenImagePayload(item, `${path}[${index}]`, failures))
    return failures
  }

  if (typeof value === 'object') {
    for (const [key, nestedValue] of Object.entries(value)) {
      if (key === 'imageUrl') {
        failures.push(`${path}.${key} uses legacy imageUrl.`)
      }
      inspectForForbiddenImagePayload(nestedValue, `${path}.${key}`, failures)
    }
  }

  return failures
}

async function verifyAccount(auth, db, account, failures) {
  let user = null
  try {
    user = await auth.getUserByEmail(account.email)
  } catch {
    failures.push(`${account.key} Auth user does not exist.`)
    return
  }

  record(user.emailVerified === true, `${account.key} emailVerified is not true.`, failures)

  const profile = await db.collection('users').doc(user.uid).get()
  record(profile.exists, `${account.key} users/{uid} profile does not exist.`, failures)

  if (profile.exists) {
    const data = profile.data()
    record(data.role === account.role, `${account.key} profile role is not ${account.role}.`, failures)
    record(data.status === account.status, `${account.key} profile status is not ${account.status}.`, failures)
    record(data.fullName === account.fullName, `${account.key} profile fullName is unexpected.`, failures)
  }

  const notifications = await db
    .collection('notifications')
    .where('userId', '==', user.uid)
    .where('isDeleted', '==', false)
    .limit(1)
    .get()
  record(!notifications.empty, `${account.key} notifications do not exist.`, failures)
}

async function verifyLearningData(db, failures) {
  for (const topicId of expectedTopicIds) {
    const topic = await db.collection('topics').doc(topicId).get()
    record(topic.exists, `Topic ${topicId} does not exist.`, failures)
  }

  for (const lessonId of expectedLessonIds) {
    const lesson = await db.collection('lessons').doc(lessonId).get()
    record(lesson.exists, `Lesson ${lessonId} does not exist.`, failures)
  }

  const greetingsRef = db.collection('lessons').doc('lesson-greetings-basic')
  const [vocabularies, sentencePatterns, dialogues, practiceQuestions] = await Promise.all([
    greetingsRef.collection('vocabularies').limit(1).get(),
    greetingsRef.collection('sentencePatterns').limit(1).get(),
    greetingsRef.collection('dialogues').limit(1).get(),
    greetingsRef.collection('practiceQuestions').limit(1).get(),
  ])

  record(!vocabularies.empty, 'lesson-greetings-basic has no vocabularies.', failures)
  record(!sentencePatterns.empty, 'lesson-greetings-basic has no sentence patterns.', failures)
  record(!dialogues.empty, 'lesson-greetings-basic has no dialogues.', failures)
  record(!practiceQuestions.empty, 'lesson-greetings-basic has no practice questions.', failures)
}

async function verifyNoForbiddenImagePayloads(db, failures) {
  const collectionNames = ['users', 'topics', 'lessons', 'notifications']
  for (const collectionName of collectionNames) {
    const snapshot = await db.collection(collectionName).get()
    for (const doc of snapshot.docs) {
      inspectForForbiddenImagePayload(doc.data(), `${collectionName}/${doc.id}`, failures)
    }
  }

  for (const lessonId of expectedLessonIds) {
    const lessonRef = db.collection('lessons').doc(lessonId)
    for (const subcollection of ['vocabularies', 'sentencePatterns', 'dialogues', 'practiceQuestions']) {
      const snapshot = await lessonRef.collection(subcollection).get()
      for (const doc of snapshot.docs) {
        inspectForForbiddenImagePayload(doc.data(), `lessons/${lessonId}/${subcollection}/${doc.id}`, failures)
      }
    }
  }
}

export async function verifySeedData() {
  const { env, auth, db } = initializeFirebaseAdmin()
  const accounts = getSeedAccounts(env)
  const failures = []

  for (const account of accounts) {
    await verifyAccount(auth, db, account, failures)
  }

  await verifyLearningData(db, failures)
  await verifyNoForbiddenImagePayloads(db, failures)

  if (failures.length > 0) {
    console.error('Seed verification failed.')
    for (const failure of failures) {
      console.error(`- ${failure}`)
    }
    process.exit(1)
  }

  console.log('Seed verification passed.')
  console.log('Admin Auth user/profile: verified')
  console.log('Learner Auth user/profile: verified')
  console.log('Blocked learner Auth user/profile: verified')
  console.log(`Topics verified: ${expectedTopicIds.length}`)
  console.log(`Lessons verified: ${expectedLessonIds.length}`)
  console.log('lesson-greetings-basic subcollections: verified')
  console.log('Notifications: verified')
  console.log('Forbidden image payload fields: none found')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  verifySeedData().catch(handleSeedScriptError)
}
