import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'

const PROJECT_ID = 'hanyustart-ai-phase2a-test'

const testEnv = await initializeTestEnvironment({
  projectId: PROJECT_ID,
  firestore: {
    host: '127.0.0.1',
    port: 8080,
    rules: fs.readFileSync('firestore.rules', 'utf8'),
  },
})

function authed(uid) {
  return testEnv.authenticatedContext(uid).firestore()
}

function usagePayload(uid, logId, overrides = {}) {
  return {
    id: logId,
    requestId: `req-${logId}`,
    uid,
    engine: 'hanyu_panda',
    engineVersion: 'phase2a-test',
    environment: 'production',
    mode: 'lookup',
    intent: 'vocabulary',
    status: 'success',
    source: 'bundled_knowledge',
    externalAiUsed: false,
    provider: null,
    model: null,
    validationStatus: 'valid',
    draftId: null,
    knowledgeGapId: null,
    latencyMs: 12,
    errorCode: null,
    dateKey: '2026-07-11',
    createdAt: serverTimestamp(),
    action: 'explain_vocabulary',
    messagePreview: 'tra từ trà',
    responsePreview: '茶 nghĩa là trà',
    legacyStatus: 'success',
    pandaStatus: 'success',
    fallbackUsed: false,
    gapLogged: false,
    geminiUsed: false,
    aiProvider: null,
    ...overrides,
  }
}

function dailyPayload(uid, dateKey, overrides = {}) {
  return {
    uid,
    dateKey,
    engine: 'hanyu_panda',
    environment: 'production',
    usedCount: 1,
    fallbackCount: 0,
    externalAiCount: 0,
    rejectedExternalAiCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  }
}

function gapPayload(uid, gapId, overrides = {}) {
  return {
    id: gapId,
    normalizedKey: 'vocabulary:sua hat',
    originalQuerySample: 'tra từ sữa hạt',
    intent: 'vocabulary',
    status: 'open',
    occurrenceCount: 1,
    extractedTerms: [],
    topic: null,
    reason: 'vocabulary_missing',
    uid,
    sourceEnvironment: 'production',
    firstSeenAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    resolvedAt: null,
    resolvedBy: null,
    officialVocabularyId: null,
    ...overrides,
  }
}

function draftPayload(uid, overrides = {}) {
  return {
    query: 'sữa đậu nành',
    normalizedQuery: 'sua dau nanh',
    hanzi: '豆浆',
    pinyin: 'dòujiāng',
    meaningVi: 'sữa đậu nành',
    wordType: 'noun',
    partOfSpeech: 'noun',
    suggestedTopicId: 'food_drinks',
    suggestedLessonId: null,
    examples: [{ zh: '我喝豆浆。', pinyin: 'Wǒ hē dòujiāng.', vi: 'Tôi uống sữa đậu nành.' }],
    confidence: 'high',
    reviewStatus: 'pending',
    requestedBy: uid,
    createdBy: 'external_ai',
    aiProvider: 'cloudflare_workers_ai',
    aiModel: '@cf/test',
    validationStatus: 'valid',
    validationErrors: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    approvedBy: null,
    approvedAt: null,
    publishedLessonId: null,
    publishedVocabularyId: null,
    ...overrides,
  }
}


function practiceAttemptPayload(uid, attemptId, overrides = {}) {
  return {
    id: attemptId, uid, lessonId: 'lesson-published', questionId: 'question-1', questionType: 'multiple_choice',
    isCorrect: false, selectedAnswer: 'A', sessionId: 'practice-session-1', attemptNumber: 1, responseTimeMs: 1200,
    sourceVersion: 'phase2c', createdAt: serverTimestamp(), attemptedAt: serverTimestamp(), ...overrides,
  }
}

function practiceMasteryPayload(uid, attemptId, overrides = {}) {
  return {
    uid, lessonId: 'lesson-published', questionId: 'question-1', questionType: 'multiple_choice',
    totalAttempts: 1, correctAttempts: 0, incorrectAttempts: 1, consecutiveCorrect: 0, masteryStatus: 'weak',
    nextReviewAt: null, lastCorrectAt: null, lastIncorrectAt: serverTimestamp(), lastAttemptId: attemptId,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides,
  }
}


function progressPayload(uid, lessonId, overrides = {}) {
  return {
    uid, lessonId, lessonTitle: 'Published lesson', topicId: 'topic-1', status: 'in_progress', progressPercent: 12,
    practiceAnsweredCount: 1, practiceCorrectCount: 1, quizAttemptCount: 0, bestScore: 0, lastScore: null,
    lastQuizAttemptId: null, lastPracticeQuestionId: 'question-2', lastPracticedAt: serverTimestamp(),
    lastQuizCompletedAt: null, lastStudiedAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides,
  }
}

try {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'users', 'learner-a'), { uid: 'learner-a', role: 'user', status: 'active' })
    await setDoc(doc(db, 'users', 'learner-b'), { uid: 'learner-b', role: 'user', status: 'active' })
    await setDoc(doc(db, 'users', 'admin-a'), { uid: 'admin-a', role: 'admin', status: 'active' })
    await setDoc(doc(db, 'users', 'admin-inactive'), { uid: 'admin-inactive', role: 'admin', status: 'inactive' })
    await setDoc(doc(db, 'lessons', 'lesson-published'), { status: 'published', titleVi: 'Published lesson' })
    await setDoc(doc(db, 'lessons', 'lesson-published', 'practiceQuestions', 'question-1'), { type: 'multiple_choice' })
    await setDoc(doc(db, 'lessons', 'lesson-published', 'practiceQuestions', 'question-2'), { type: 'multiple_choice' })
  })

  const learnerA = authed('learner-a')
  const learnerB = authed('learner-b')
  const admin = authed('admin-a')

  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/aiUsageLogs/log-ok'), usagePayload('learner-a', 'log-ok')))
  await assertFails(setDoc(doc(learnerA, 'users/learner-b/aiUsageLogs/log-cross'), usagePayload('learner-b', 'log-cross')))
  await assertFails(setDoc(doc(learnerA, 'users/learner-a/aiUsageLogs/log-bad-provider'), usagePayload('learner-a', 'log-bad-provider', {
    externalAiUsed: false,
    provider: 'cloudflare_workers_ai',
  })))
  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/preview_2026-07-11'), dailyPayload('learner-a', '2026-07-11', { environment: 'preview' })))
  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/production_2026-07-11'), dailyPayload('learner-a', '2026-07-11')))
  await assertSucceeds(updateDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/production_2026-07-11'), { usedCount: 2, updatedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/preview_2026-07-11'), dailyPayload('learner-a', '2026-07-11')))
  await assertSucceeds(getDocs(query(collectionGroup(admin, 'aiUsageLogs'))))


  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/practiceAttempts/attempt-1'), practiceAttemptPayload('learner-a', 'attempt-1')))
  await assertFails(setDoc(doc(learnerA, 'users/learner-b/practiceAttempts/attempt-cross'), practiceAttemptPayload('learner-b', 'attempt-cross')))
  await assertFails(updateDoc(doc(learnerA, 'users/learner-a/practiceAttempts/attempt-1'), { selectedAnswer: 'B' }))
  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/practiceMastery/lesson-published__question-1'), practiceMasteryPayload('learner-a', 'attempt-1')))
  await assertFails(updateDoc(doc(learnerB, 'users/learner-a/practiceMastery/lesson-published__question-1'), { totalAttempts: 2, updatedAt: serverTimestamp() }))
  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/practiceAttempts/attempt-2'), practiceAttemptPayload('learner-a', 'attempt-2', { isCorrect: true, selectedAnswer: 'B', attemptNumber: 2 })))
  await assertSucceeds(updateDoc(doc(learnerA, 'users/learner-a/practiceMastery/lesson-published__question-1'), {
    totalAttempts: 2, correctAttempts: 1, incorrectAttempts: 1, consecutiveCorrect: 1, masteryStatus: 'review_due',
    lastCorrectAt: serverTimestamp(), lastAttemptId: 'attempt-2', updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(getDocs(query(collectionGroup(admin, 'practiceAttempts'))))
  await assertSucceeds(getDocs(query(collectionGroup(admin, 'practiceMastery'))))

  const atomicBatch = writeBatch(learnerA)
  atomicBatch.set(doc(learnerA, 'users/learner-a/practiceAttempts/attempt-atomic'), practiceAttemptPayload('learner-a', 'attempt-atomic', { questionId: 'question-2', isCorrect: true, selectedAnswer: 'B' }))
  atomicBatch.set(doc(learnerA, 'users/learner-a/practiceMastery/lesson-published__question-2'), practiceMasteryPayload('learner-a', 'attempt-atomic', {
    questionId: 'question-2', correctAttempts: 1, incorrectAttempts: 0, consecutiveCorrect: 1, masteryStatus: 'learning', lastCorrectAt: serverTimestamp(), lastIncorrectAt: null,
  }))
  atomicBatch.set(doc(learnerA, 'users/learner-a/progress/lesson-published'), progressPayload('learner-a', 'lesson-published'))
  await assertSucceeds(atomicBatch.commit())

  await assertSucceeds(setDoc(doc(learnerA, 'knowledgeGaps/gap-ok'), gapPayload('learner-a', 'gap-ok')))
  await assertSucceeds(getDoc(doc(learnerA, 'knowledgeGaps/gap-ok')))
  await assertSucceeds(getDoc(doc(learnerA, 'knowledgeGaps/gap-missing')))
  await assertFails(getDoc(doc(learnerB, 'knowledgeGaps/gap-ok')))
  await assertSucceeds(updateDoc(doc(learnerA, 'knowledgeGaps/gap-ok'), {
    occurrenceCount: 2,
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    originalQuerySample: 'tra từ sữa hạt',
    sourceEnvironment: 'production',
  }))
  await assertFails(setDoc(doc(learnerA, 'knowledgeGaps/gap-cross'), gapPayload('learner-b', 'gap-cross')))
  await assertFails(getDocs(collection(learnerB, 'knowledgeGaps')))
  await assertFails(getDocs(collection(authed('admin-inactive'), 'knowledgeGaps')))
  await assertSucceeds(getDocs(query(collection(admin, 'knowledgeGaps'), orderBy('lastSeenAt', 'desc'))))

  await assertSucceeds(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-ok'), draftPayload('learner-a')))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-provider'), draftPayload('learner-a', { aiProvider: 'openrouter_free' })))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-invalid'), draftPayload('learner-a', { validationStatus: 'meaning_mismatch', validationErrors: ['meaning_mismatch'] })))
  await assertFails(updateDoc(doc(learnerB, 'aiVocabularyDrafts/draft-ok'), {
    reviewStatus: 'rejected',
    rejectedBy: 'learner-b',
    rejectedAt: serverTimestamp(),
    rejectionReason: 'admin_rejected',
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(updateDoc(doc(admin, 'aiVocabularyDrafts/draft-ok'), {
    reviewStatus: 'rejected',
    rejectedBy: 'admin-a',
    rejectedAt: serverTimestamp(),
    rejectionReason: 'admin_rejected',
    updatedAt: serverTimestamp(),
  }))

  console.log('PASS test:panda-telemetry Firestore rules')
} finally {
  await testEnv.cleanup()
}
