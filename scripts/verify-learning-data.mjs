import { pathToFileURL } from 'node:url'

import { handleSeedScriptError, initializeFirebaseAdmin } from './firebase-admin-init.mjs'

const requiredTopics = [
  'topic-beginner-foundation',
  'topic-everyday-basics',
  'topic-family-introduction',
]

const requiredLessons = [
  'lesson-greetings-basic',
  'lesson-numbers-1-10',
  'lesson-my-family',
]

const requiredLessonFields = [
  'status',
  'sortOrder',
  'titleVi',
  'titleHanzi',
  'pinyin',
  'topicId',
]

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const forbiddenContentTerms = [
  ['S', 'ang'].join(''),
  ['s', 'ang@example.com'].join(''),
  ['Ung Ngọc ', 'S', 'ang'].join(''),
  ['xiè', ' xie'].join(''),
  ['Xiè', ' xie'].join(''),
]

const forbiddenContentPatterns = forbiddenContentTerms.map((term) => new RegExp(escapeRegExp(term), 'u'))

function record(condition, message, failures) {
  if (!condition) failures.push(message)
}

function inspectForForbiddenImagePayload(value, path = 'root', failures = []) {
  if (value == null) return failures

  if (typeof value === 'string') {
    if (value.startsWith('data:image')) failures.push(`${path} contains a data:image payload.`)
    if (value.startsWith('blob:')) failures.push(`${path} contains a blob URL.`)
    if (value.length > 4000 && /^[A-Za-z0-9+/=]+$/.test(value)) failures.push(`${path} looks like a large base64 payload.`)
    return failures
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => inspectForForbiddenImagePayload(item, `${path}[${index}]`, failures))
    return failures
  }

  if (typeof value === 'object') {
    for (const [key, nestedValue] of Object.entries(value)) {
      inspectForForbiddenImagePayload(nestedValue, `${path}.${key}`, failures)
    }
  }

  return failures
}

function inspectForForbiddenContent(value, path = 'root', failures = []) {
  if (value == null) return failures

  if (typeof value === 'string') {
    for (const pattern of forbiddenContentPatterns) {
      if (pattern.test(value)) failures.push(`${path} contains forbidden sample text: ${pattern.source}`)
    }
    return failures
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => inspectForForbiddenContent(item, `${path}[${index}]`, failures))
    return failures
  }

  if (typeof value === 'object') {
    for (const [key, nestedValue] of Object.entries(value)) {
      inspectForForbiddenContent(nestedValue, `${path}.${key}`, failures)
    }
  }

  return failures
}

async function countSubcollection(lessonRef, name) {
  const snapshot = await lessonRef.collection(name).get()
  return snapshot.size
}

async function verifyTopic(db, topicId, failures) {
  const snapshot = await db.collection('topics').doc(topicId).get()
  record(snapshot.exists, `Topic ${topicId} does not exist.`, failures)

  if (snapshot.exists) {
    const data = snapshot.data()
    record(data.status === 'published', `Topic ${topicId} is not published.`, failures)
    record(typeof data.sortOrder === 'number', `Topic ${topicId} sortOrder is missing.`, failures)
    inspectForForbiddenImagePayload(data, `topics/${topicId}`, failures)
    inspectForForbiddenContent(data, `topics/${topicId}`, failures)
  }
}

function verifyDisplayText(data, path, failures) {
  if (!data) return

  if (data.hanzi && data.pinyin) {
    record(data.displayText === `${data.hanzi} [${data.pinyin}]`, `${path}.displayText must use Hanzi [pinyin].`, failures)
  }

  if (data.patternHanzi && data.patternPinyin) {
    record(data.displayText === `${data.patternHanzi} [${data.patternPinyin}]`, `${path}.displayText must use Hanzi [pinyin].`, failures)
  }

  if (data.lineHanzi && data.linePinyin) {
    record(data.lineDisplayText === `${data.lineHanzi} [${data.linePinyin}]`, `${path}.lineDisplayText must use Hanzi [pinyin].`, failures)
  }

  if (data.promptHanzi && data.promptPinyin) {
    record(data.promptDisplayText === `${data.promptHanzi} [${data.promptPinyin}]`, `${path}.promptDisplayText must use Hanzi [pinyin].`, failures)
  }
}

async function verifyGreetingThanksVocabulary(lessonRef, failures) {
  const thanksSnapshot = await lessonRef.collection('vocabularies').doc('vocab-xie-xie').get()
  record(thanksSnapshot.exists, 'Greeting lesson vocab-xie-xie does not exist.', failures)

  if (!thanksSnapshot.exists) return

  const data = thanksSnapshot.data()
  record(data.hanzi === '谢谢', 'vocab-xie-xie.hanzi must be 谢谢.', failures)
  record(data.pinyin === 'xièxie', 'vocab-xie-xie.pinyin must be xièxie.', failures)
  record(data.displayText === '谢谢 [xièxie]', 'vocab-xie-xie.displayText must be 谢谢 [xièxie].', failures)
}

async function verifyLesson(db, lessonId, failures, summary) {
  const lessonRef = db.collection('lessons').doc(lessonId)
  const snapshot = await lessonRef.get()
  record(snapshot.exists, `Lesson ${lessonId} does not exist.`, failures)

  if (!snapshot.exists) return

  const data = snapshot.data()
  for (const field of requiredLessonFields) {
    record(data[field] !== undefined && data[field] !== null && data[field] !== '', `Lesson ${lessonId}.${field} is missing.`, failures)
  }
  record(data.status === 'published', `Lesson ${lessonId} is not published.`, failures)
  inspectForForbiddenImagePayload(data, `lessons/${lessonId}`, failures)
  inspectForForbiddenContent(data, `lessons/${lessonId}`, failures)

  const counts = {
    vocabularies: await countSubcollection(lessonRef, 'vocabularies'),
    sentencePatterns: await countSubcollection(lessonRef, 'sentencePatterns'),
    dialogues: await countSubcollection(lessonRef, 'dialogues'),
    practiceQuestions: await countSubcollection(lessonRef, 'practiceQuestions'),
  }

  record(counts.vocabularies >= 8, `Lesson ${lessonId} has fewer than 8 vocabularies.`, failures)
  record(counts.sentencePatterns >= 4, `Lesson ${lessonId} has fewer than 4 sentencePatterns.`, failures)
  record(counts.dialogues >= 4, `Lesson ${lessonId} has fewer than 4 dialogues.`, failures)
  record(counts.practiceQuestions >= 6, `Lesson ${lessonId} has fewer than 6 practiceQuestions.`, failures)

  summary.vocabularies += counts.vocabularies
  summary.sentencePatterns += counts.sentencePatterns
  summary.dialogues += counts.dialogues
  summary.practiceQuestions += counts.practiceQuestions

  for (const subcollection of Object.keys(counts)) {
    const subSnapshot = await lessonRef.collection(subcollection).get()
    for (const doc of subSnapshot.docs) {
      const subcollectionPath = `lessons/${lessonId}/${subcollection}/${doc.id}`
      const subcollectionData = doc.data()
      inspectForForbiddenImagePayload(subcollectionData, subcollectionPath, failures)
      inspectForForbiddenContent(subcollectionData, subcollectionPath, failures)
      verifyDisplayText(subcollectionData, subcollectionPath, failures)
    }
  }

  if (lessonId === 'lesson-greetings-basic') {
    await verifyGreetingThanksVocabulary(lessonRef, failures)
  }
}

export async function verifyLearningData() {
  const { db } = initializeFirebaseAdmin()
  const failures = []
  const summary = {
    topics: requiredTopics.length,
    lessons: requiredLessons.length,
    vocabularies: 0,
    sentencePatterns: 0,
    dialogues: 0,
    practiceQuestions: 0,
  }

  for (const topicId of requiredTopics) {
    await verifyTopic(db, topicId, failures)
  }

  for (const lessonId of requiredLessons) {
    await verifyLesson(db, lessonId, failures, summary)
  }

  if (failures.length > 0) {
    console.error('Learning data verification failed.')
    for (const failure of failures) console.error(`- ${failure}`)
    process.exit(1)
  }

  console.log('Learning data verification passed.')
  console.log(`Topics verified: ${summary.topics}`)
  console.log(`Lessons verified: ${summary.lessons}`)
  console.log(`Vocabularies found: ${summary.vocabularies}`)
  console.log(`Sentence patterns found: ${summary.sentencePatterns}`)
  console.log(`Dialogues found: ${summary.dialogues}`)
  console.log(`Practice questions found: ${summary.practiceQuestions}`)
  console.log('Forbidden image payload fields: none found')
  console.log('Forbidden sample text fields: none found')
  console.log('Hanzi [pinyin] display fields: verified')
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  verifyLearningData().catch(handleSeedScriptError)
}