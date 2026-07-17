import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  Timestamp,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'

const PROJECT_ID = 'hanyustart-ai-phase2a-test'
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

function usagePayload(uid, logId, overrides = {}) {
  return {
    requestId: logId,
    uid,
    product: 'hanyu_panda',
    engine: 'hanyu_panda',
    environment: 'production',
    route: '/ai-tutor',
    intent: 'vocabulary',
    direction: 'vi_to_zh',
    queryHash: 'test-query-hash',
    canonicalKey: 'v2|vi_to_zh|a:tra|nt:tra|q:test-query-hash',
    source: 'bundled_knowledge',
    status: 'success',
    validationStatus: 'valid',
    verificationLevel: 'trusted',
    externalAiUsed: false,
    provider: null,
    model: null,
    attempted: true,
    successful: true,
    rejected: false,
    failed: false,
    modelAttempted: false,
    attemptCount: 0,
    retryUsed: false,
    cacheHit: false,
    cacheLayer: null,
    timeout: false,
    rateLimited: false,
    reasonCodes: [],
    warnings: [],
    totalMs: 12,
    modelMs: 0,
    validationMs: 1,
    draftId: null,
    draftCreated: false,
    draftPersistenceAttempted: false,
    draftPersistenceFailed: false,
    draftPersistenceSkipped: false,
    draftPersistenceSkippedReason: null,
    draftPersistenceOperation: null,
    draftPersistenceErrorCode: null,
    draftPersistenceErrorMessage: null,
    knowledgeGapId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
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
  const validationEvidence = {
    direction: 'vi_to_zh',
    query: 'sữa đậu nành',
    queryNoTone: 'sua dau nanh',
    returnedHanzi: '豆浆',
    returnedMeaningVi: 'sữa đậu nành',
    trustedMeaningForReturnedHanzi: 'sữa đậu nành',
    trustedQueryCandidateCount: 1,
  }
  const localValidation = {
    validatorVersion: 3,
    status: 'valid',
    errors: [],
    warnings: [],
    reasonCodes: [],
    schemaValid: true,
    autoChecksPassed: true,
    semanticReviewRequired: false,
    queryAligned: true,
    reverseLookupAligned: true,
    pinyinAligned: true,
    examplesAligned: true,
    evidence: validationEvidence,
  }

  return {
    query: 'sữa đậu nành',
    normalizedQuery: 'v2|vi_to_zh|a:sữa đậu nành|nt:sua dau nanh|q:q2_rules_valid',
    canonicalKey: 'v2|vi_to_zh|a:sữa đậu nành|nt:sua dau nanh|q:q2_rules_valid',
    canonicalQuery: {
      schemaVersion: 2,
      phraseCandidate: 'sữa đậu nành',
      phraseCandidateNoTone: 'sua dau nanh',
      normalizedAccented: 'sữa đậu nành',
      normalizedNoTone: 'sua dau nanh',
      direction: 'vi_to_zh',
      isNoToneInput: false,
      queryHash: 'q2_rules_valid',
    },
    queryHash: 'q2_rules_valid',
    direction: 'vi_to_zh',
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
    engine: 'cloudflare_workers_ai',
    requestId: 'req-draft-rules-valid',
    schemaVersion: 2,
    verificationLevel: 'trusted',
    validatorVersion: 3,
    validationStatus: 'valid',
    validationErrors: [],
    validationWarnings: [],
    validationReasonCodes: [],
    validationEvidence,
    localValidation,
    workerValidation: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    approvedBy: null,
    approvedAt: null,
    publishedLessonId: null,
    publishedVocabularyId: null,
    publishedSignatureId: null,
    ...overrides,
  }
}

function reviewDraftPayload(uid, overrides = {}) {
  const payload = draftPayload(uid)
  const validationEvidence = {
    ...payload.validationEvidence,
    query: 'món thử nghiệm',
    queryNoTone: 'mon thu nghiem',
    returnedHanzi: '测试菜',
    returnedMeaningVi: 'món thử nghiệm',
    trustedMeaningForReturnedHanzi: null,
    trustedQueryCandidateCount: 0,
  }

  return {
    ...payload,
    query: 'món thử nghiệm',
    normalizedQuery: 'v2|vi_to_zh|a:món thử nghiệm|nt:mon thu nghiem|q:q2_rules_review',
    canonicalKey: 'v2|vi_to_zh|a:món thử nghiệm|nt:mon thu nghiem|q:q2_rules_review',
    canonicalQuery: {
      ...payload.canonicalQuery,
      phraseCandidate: 'món thử nghiệm',
      phraseCandidateNoTone: 'mon thu nghiem',
      normalizedAccented: 'món thử nghiệm',
      normalizedNoTone: 'mon thu nghiem',
      queryHash: 'q2_rules_review',
    },
    queryHash: 'q2_rules_review',
    hanzi: '测试菜',
    pinyin: 'cèshì cài',
    meaningVi: 'món thử nghiệm',
    confidence: 'medium',
    requestId: 'req-draft-rules-review',
    verificationLevel: 'review_required',
    reviewStatus: 'requires_review',
    validationStatus: 'requires_review',
    validationWarnings: ['trusted_evidence_missing'],
    validationReasonCodes: ['trusted_evidence_missing', 'requires_review'],
    validationEvidence,
    localValidation: {
      ...payload.localValidation,
      status: 'requires_review',
      warnings: ['trusted_evidence_missing'],
      reasonCodes: ['trusted_evidence_missing', 'requires_review'],
      semanticReviewRequired: true,
      evidence: validationEvidence,
    },
    ...overrides,
  }
}

function sisterInLawDraftPayload(uid, overrides = {}) {
  const payload = reviewDraftPayload(uid)
  const validationEvidence = {
    ...payload.validationEvidence,
    query: 'chị dâu',
    queryNoTone: 'chi dau',
    returnedHanzi: '嫂子',
    returnedMeaningVi: 'chị dâu; vợ của anh trai',
    trustedMeaningForReturnedHanzi: null,
    trustedQueryCandidateCount: 0,
  }

  return {
    ...payload,
    query: 'chị dâu',
    normalizedQuery: 'v2|vi_to_zh|a:chị dâu|nt:chi dau|q:q2_rules_chi_dau',
    canonicalKey: 'v2|vi_to_zh|a:chị dâu|nt:chi dau|q:q2_rules_chi_dau',
    canonicalQuery: {
      ...payload.canonicalQuery,
      rawQuery: 'chị dâu',
      displayQuery: 'chị dâu',
      phraseCandidate: 'chị dâu',
      phraseCandidateNoTone: 'chi dau',
      normalizedAccented: 'chị dâu',
      normalizedNoTone: 'chi dau',
      queryHash: 'q2_rules_chi_dau',
    },
    queryHash: 'q2_rules_chi_dau',
    hanzi: '嫂子',
    pinyin: 'sǎozi',
    meaningVi: 'chị dâu; vợ của anh trai',
    examples: [{
      zh: '这是我嫂子。',
      pinyin: 'Zhè shì wǒ sǎozi.',
      vi: 'Đây là chị dâu của tôi.',
    }],
    requestId: 'req-draft-rules-chi-dau',
    validationWarnings: ['trusted_evidence_missing'],
    validationReasonCodes: ['trusted_evidence_missing', 'requires_review'],
    validationEvidence,
    localValidation: {
      ...payload.localValidation,
      status: 'requires_review',
      warnings: ['trusted_evidence_missing'],
      reasonCodes: ['trusted_evidence_missing', 'requires_review'],
      semanticReviewRequired: true,
      evidence: validationEvidence,
    },
    ...overrides,
  }
}

function officialVocabularyPayload(id, overrides = {}) {
  return {
    id,
    lessonId: 'lesson-published',
    hanzi: '测试菜',
    pinyin: 'cèshì cài',
    meaningVi: 'món thử nghiệm',
    wordType: 'noun',
    lookupKeys: ['测试菜', 'món thử nghiệm', 'mon thu nghiem'],
    lessonStatus: 'published',
    signatureId: 'vocab_signature_rules_review',
    signatureVersion: 2,
    status: 'published',
    source: 'ai_vocabulary_draft',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  }
}

function signaturePayload({
  signatureId,
  vocabularyId,
  draftId,
  meaningVi = 'món thử nghiệm đã được quản trị viên kiểm tra',
} = {}) {
  return {
    id: signatureId,
    signatureVersion: 2,
    signatureKey: `v2|zh:测试菜|vi:${meaningVi}`,
    hanziKey: '测试菜',
    meaningViKey: meaningVi,
    lessonId: 'lesson-published',
    vocabularyId,
    vocabularyPath: `lessons/lesson-published/vocabularies/${vocabularyId}`,
    draftId,
    createdBy: 'admin-a',
    createdAt: serverTimestamp(),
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

    // FIX P0: lifecycle fixtures for Topic/Lesson publish targets and hard-delete.
    await setDoc(doc(db, 'topics', 'food_drinks'), { status: 'published', titleVi: 'Food and drinks' })
    await setDoc(doc(db, 'topics', 'topic-active'), { status: 'published', titleVi: 'Active topic' })
    await setDoc(doc(db, 'topics', 'topic-draft'), { status: 'draft', titleVi: 'Draft topic' })
    await setDoc(doc(db, 'topics', 'topic-archived-empty'), { status: 'archived', titleVi: 'Archived empty topic' })
    await setDoc(doc(db, 'topics', 'topic-archived-target'), { status: 'archived', titleVi: 'Archived target topic' })

    await setDoc(doc(db, 'lessons', 'lesson-published'), {
      status: 'published',
      topicId: 'food_drinks',
      titleVi: 'Published lesson',
    })
    await setDoc(doc(db, 'lessons', 'lesson-draft'), {
      status: 'draft',
      topicId: 'topic-active',
      titleVi: 'Draft lesson',
    })
    await setDoc(doc(db, 'lessons', 'lesson-archived-empty'), {
      status: 'archived',
      topicId: 'topic-active',
      titleVi: 'Archived empty lesson',
    })
    await setDoc(doc(db, 'lessons', 'lesson-archived-content'), {
      status: 'archived',
      topicId: 'topic-active',
      titleVi: 'Archived lesson with child',
    })
    await setDoc(doc(db, 'lessons', 'lesson-archived-content', 'vocabularies', 'child-1'), {
      hanzi: '旧',
      status: 'draft',
    })
    await setDoc(doc(db, 'lessons', 'lesson-existing-archived-topic'), {
      status: 'draft',
      topicId: 'topic-archived-target',
      titleVi: 'Existing lesson in archived topic',
    })
    await setDoc(
      doc(db, 'lessons', 'lesson-published', 'vocabularies', 'vocab-existing'),
      officialVocabularyPayload('vocab-existing', {
        lookupKeys: ['zh:\u6d4b\u8bd5\u83dc', 'vi:m\u00f3n th\u1eed nghi\u1ec7m'],
        lessonStatus: 'published',
      }),
    )
    await setDoc(doc(db, 'lessons', 'lesson-published', 'practiceQuestions', 'question-1'), { type: 'multiple_choice' })
    await setDoc(doc(db, 'lessons', 'lesson-published', 'practiceQuestions', 'question-2'), { type: 'multiple_choice' })
  })

  const learnerA = authed('learner-a')
  const learnerB = authed('learner-b')
  const admin = authed('admin-a')

  const telemetryLogRef = doc(learnerA, 'users/learner-a/aiUsageLogs/log-diagnostics')
  await assertSucceeds(setDoc(telemetryLogRef, usagePayload('learner-a', 'log-diagnostics', {
    draftId: 'draft-telemetry',
    draftCreated: true,
    draftPersistenceFailed: false,
    draftPersistenceOperation: 'create_draft_transaction',
    draftPersistenceErrorCode: null,
    draftPersistenceErrorMessage: null,
  })))
  await assertSucceeds(setDoc(
    doc(learnerA, 'users/learner-a/aiUsageLogs/log-without-diagnostics'),
    usagePayload('learner-a', 'log-without-diagnostics'),
  ))
  await assertFails(setDoc(
    doc(learnerA, 'users/learner-a/aiUsageLogs/log-invalid-failed'),
    usagePayload('learner-a', 'log-invalid-failed', { draftPersistenceFailed: 'yes' }),
  ))
  await assertFails(setDoc(
    doc(learnerA, 'users/learner-a/aiUsageLogs/log-operation-too-long'),
    usagePayload('learner-a', 'log-operation-too-long', { draftPersistenceOperation: 'o'.repeat(121) }),
  ))
  await assertFails(setDoc(
    doc(learnerA, 'users/learner-a/aiUsageLogs/log-code-too-long'),
    usagePayload('learner-a', 'log-code-too-long', { draftPersistenceErrorCode: 'c'.repeat(161) }),
  ))
  await assertFails(setDoc(
    doc(learnerA, 'users/learner-a/aiUsageLogs/log-message-too-long'),
    usagePayload('learner-a', 'log-message-too-long', { draftPersistenceErrorMessage: 'm'.repeat(501) }),
  ))
  await assertFails(setDoc(doc(learnerA, 'users/learner-b/aiUsageLogs/log-cross'), usagePayload('learner-b', 'log-cross')))
  await assertSucceeds(updateDoc(telemetryLogRef, {
    draftPersistenceFailed: true,
    draftPersistenceOperation: 'create_draft_transaction',
    draftPersistenceErrorCode: 'permission-denied',
    draftPersistenceErrorMessage: 'Missing or insufficient permissions.',
    updatedAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(telemetryLogRef, {
    createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00.000Z')),
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/preview_2026-07-11'), dailyPayload('learner-a', '2026-07-11', { environment: 'preview' })))
  await assertSucceeds(setDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/production_2026-07-11'), dailyPayload('learner-a', '2026-07-11')))
  await assertSucceeds(updateDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/production_2026-07-11'), { usedCount: 2, updatedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(learnerA, 'users/learner-a/aiDailyUsage/preview_2026-07-11'), dailyPayload('learner-a', '2026-07-11')))
  await assertSucceeds(getDocs(query(collectionGroup(admin, 'aiUsageLogs'))))

  const duplicateVocabularyQuery = (context) => query(
    collectionGroup(context, 'vocabularies'),
    where('lookupKeys', 'array-contains-any', ['zh:\u6d4b\u8bd5\u83dc']),
    where('lessonStatus', '==', 'published'),
    limit(10),
  )
  await assertSucceeds(getDocs(duplicateVocabularyQuery(admin)))
  await assertSucceeds(getDocs(duplicateVocabularyQuery(learnerA)))
  await assertFails(getDocs(duplicateVocabularyQuery(authed('admin-inactive'))))
  await assertFails(getDocs(query(
    collectionGroup(learnerA, 'vocabularies'),
    where('lookupKeys', 'array-contains-any', ['zh:\u6d4b\u8bd5\u83dc']),
    limit(10),
  )))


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
  await assertSucceeds(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-review'), reviewDraftPayload('learner-a')))
  await assertSucceeds(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-chi-dau'), sisterInLawDraftPayload('learner-a')))
  await assertSucceeds(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-user-publish'), draftPayload('learner-a', {
    requestId: 'req-draft-rules-user-publish',
  })))
  await assertSucceeds(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-inactive-admin'), reviewDraftPayload('learner-a', {
    requestId: 'req-draft-rules-inactive-admin',
  })))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-direction-mismatch'), draftPayload('learner-a', {
    direction: 'zh_to_vi',
  })))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-missing-runtime-fields'), draftPayload('learner-a', {
    engine: null,
  })))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-provider'), draftPayload('learner-a', { aiProvider: 'openrouter_free' })))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-invalid'), draftPayload('learner-a', { validationStatus: 'meaning_mismatch', validationErrors: ['meaning_mismatch'] })))
  await assertFails(setDoc(doc(learnerA, 'aiVocabularyDrafts/draft-forged-review'), reviewDraftPayload('learner-a', {
    reviewStatus: 'pending',
  })))
  await assertFails(updateDoc(doc(learnerB, 'aiVocabularyDrafts/draft-ok'), {
    reviewStatus: 'rejected',
    rejectedBy: 'learner-b',
    rejectedAt: serverTimestamp(),
    rejectionReason: 'admin_rejected',
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(updateDoc(doc(admin, 'aiVocabularyDrafts/draft-review'), {
    meaningVi: 'món thử nghiệm đã được quản trị viên kiểm tra',
    suggestedLessonId: 'lesson-published',
    validationStatus: 'requires_review',
    validationErrors: [],
    validationWarnings: ['trusted_evidence_missing'],
    validationReasonCodes: ['trusted_evidence_missing', 'requires_review'],
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(updateDoc(doc(admin, 'aiVocabularyDrafts/draft-ok'), {
    reviewStatus: 'rejected',
    rejectedBy: 'admin-a',
    rejectedAt: serverTimestamp(),
    rejectionReason: 'admin_rejected',
    updatedAt: serverTimestamp(),
  }))

  const deniedUserPublishBatch = writeBatch(learnerA)
  deniedUserPublishBatch.set(
    doc(learnerA, 'lessons/lesson-published/vocabularies/vocab-user-denied'),
    officialVocabularyPayload('vocab-user-denied'),
  )
  deniedUserPublishBatch.update(doc(learnerA, 'aiVocabularyDrafts/draft-user-publish'), {
    reviewStatus: 'approved',
    approvedBy: 'learner-a',
    approvedAt: serverTimestamp(),
    publishedLessonId: 'lesson-published',
    targetLessonId: 'lesson-published',
    publishedVocabularyId: 'vocab-user-denied',
    publishedSignatureId: 'vocab_signature_user_denied',
    validatorVersion: 3,
    validationStatus: 'valid',
    validationErrors: [],
    validationWarnings: [],
    validationReasonCodes: [],
    updatedAt: serverTimestamp(),
  })
  await assertFails(deniedUserPublishBatch.commit())

  const publishBatch = writeBatch(admin)
  const publishSignatureId = 'vocab_signature_rules_review'
  publishBatch.set(
    doc(admin, 'lessons/lesson-published/vocabularies/vocab-draft-review'),
    officialVocabularyPayload('vocab-draft-review', {
      meaningVi: 'món thử nghiệm đã được quản trị viên kiểm tra',
      signatureId: publishSignatureId,
    }),
  )
  publishBatch.set(
    doc(admin, `officialVocabularySignatures/${publishSignatureId}`),
    signaturePayload({
      signatureId: publishSignatureId,
      vocabularyId: 'vocab-draft-review',
      draftId: 'draft-review',
    }),
  )
  publishBatch.update(doc(admin, 'aiVocabularyDrafts/draft-review'), {
    reviewStatus: 'approved',
    approvedBy: 'admin-a',
    approvedAt: serverTimestamp(),
    publishedLessonId: 'lesson-published',
    targetLessonId: 'lesson-published',
    publishedVocabularyId: 'vocab-draft-review',
    publishedSignatureId: publishSignatureId,
    validatorVersion: 3,
    validationStatus: 'valid',
    validationErrors: [],
    validationWarnings: [],
    validationReasonCodes: [],
    updatedAt: serverTimestamp(),
  })
  await assertSucceeds(publishBatch.commit())
  await assertSucceeds(getDoc(doc(admin, `officialVocabularySignatures/${publishSignatureId}`)))
  await assertFails(getDocs(collection(admin, 'officialVocabularySignatures')))
  await assertFails(getDoc(doc(learnerA, `officialVocabularySignatures/${publishSignatureId}`)))

  // A second registry create for the same deterministic ID must fail.
  const duplicateSignatureBatch = writeBatch(admin)
  duplicateSignatureBatch.set(
    doc(admin, 'officialVocabularySignatures/vocab_signature_rules_review'),
    signaturePayload({
      signatureId: publishSignatureId,
      vocabularyId: 'vocab-duplicate',
      draftId: 'draft-chi-dau',
    }),
  )
  await assertFails(duplicateSignatureBatch.commit())


  const inactiveAdmin = authed('admin-inactive')
  const deniedPublishBatch = writeBatch(inactiveAdmin)
  deniedPublishBatch.set(
    doc(inactiveAdmin, 'lessons/lesson-published/vocabularies/vocab-inactive-admin'),
    officialVocabularyPayload('vocab-inactive-admin', {
      lookupKeys: ['测试菜'],
    }),
  )
  deniedPublishBatch.update(doc(inactiveAdmin, 'aiVocabularyDrafts/draft-inactive-admin'), {
    reviewStatus: 'approved',
    approvedBy: 'admin-inactive',
    approvedAt: serverTimestamp(),
    publishedLessonId: 'lesson-published',
    targetLessonId: 'lesson-published',
    publishedVocabularyId: 'vocab-inactive-admin',
    publishedSignatureId: 'vocab_signature_inactive_admin',
    validatorVersion: 3,
    validationStatus: 'valid',
    validationErrors: [],
    validationWarnings: [],
    validationReasonCodes: [],
    updatedAt: serverTimestamp(),
  })
  await assertFails(deniedPublishBatch.commit())

  // FIX P0 - Topic/Lesson lifecycle rules.
  await assertFails(deleteDoc(doc(admin, 'topics/topic-active')))
  await assertFails(deleteDoc(doc(learnerA, 'topics/topic-archived-empty')))
  await assertSucceeds(deleteDoc(doc(admin, 'topics/topic-archived-empty')))

  await assertFails(setDoc(doc(admin, 'lessons/lesson-new-in-archived-topic'), {
    status: 'draft',
    topicId: 'topic-archived-target',
    titleVi: 'Should be denied',
  }))
  await assertSucceeds(setDoc(doc(admin, 'lessons/lesson-new-active-topic'), {
    status: 'draft',
    topicId: 'topic-active',
    titleVi: 'Allowed lesson',
  }))
  await assertFails(setDoc(doc(admin, 'lessons/lesson-published-in-draft-topic'), {
    status: 'published',
    topicId: 'topic-draft',
    titleVi: 'Published lesson in draft topic',
  }))
  await assertSucceeds(setDoc(doc(admin, 'lessons/lesson-draft-in-draft-topic'), {
    status: 'draft',
    topicId: 'topic-draft',
    titleVi: 'Draft lesson in draft topic',
  }))
  await assertFails(updateDoc(doc(admin, 'lessons/lesson-new-active-topic'), {
    topicId: 'topic-archived-target',
  }))
  await assertSucceeds(updateDoc(doc(admin, 'lessons/lesson-existing-archived-topic'), {
    status: 'archived',
    titleVi: 'Archived safely',
  }))

  await assertFails(deleteDoc(doc(admin, 'lessons/lesson-draft')))
  await assertFails(deleteDoc(doc(learnerA, 'lessons/lesson-archived-empty')))
  await assertSucceeds(deleteDoc(doc(admin, 'lessons/lesson-archived-empty')))

  await assertFails(setDoc(
    doc(admin, 'lessons/lesson-archived-content/vocabularies/child-2'),
    { hanzi: '新' },
  ))
  await assertFails(updateDoc(
    doc(admin, 'lessons/lesson-archived-content/vocabularies/child-1'),
    { hanzi: '改' },
  ))
  await assertSucceeds(deleteDoc(
    doc(admin, 'lessons/lesson-archived-content/vocabularies/child-1'),
  ))
  await assertSucceeds(deleteDoc(doc(admin, 'lessons/lesson-archived-content')))

  console.log('PASS test:panda-telemetry Firestore rules')
} finally {
  await testEnv.cleanup()
}
