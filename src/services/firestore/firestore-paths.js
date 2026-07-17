export const COLLECTIONS = {
  USERS: 'users',
  TOPICS: 'topics',
  LESSONS: 'lessons',
  VOCABULARIES: 'vocabularies',
  SENTENCE_PATTERNS: 'sentencePatterns',
  DIALOGUES: 'dialogues',
  PRACTICE_QUESTIONS: 'practiceQuestions',
  PROGRESS: 'progress',
  QUIZ_ATTEMPTS: 'quizAttempts',
  PRACTICE_ATTEMPTS: 'practiceAttempts',
  PRACTICE_MASTERY: 'practiceMastery',
  AI_DAILY_USAGE: 'aiDailyUsage',
  AI_USAGE_LOGS: 'aiUsageLogs',
  AI_VOCABULARY_DRAFTS: 'aiVocabularyDrafts',
  OFFICIAL_VOCABULARY_SIGNATURES: 'officialVocabularySignatures',
}

export function getTopicPath(topicId) {
  return `${COLLECTIONS.TOPICS}/${topicId}`
}

export function getLessonPath(lessonId) {
  return `${COLLECTIONS.LESSONS}/${lessonId}`
}

export function getLessonVocabulariesPath(lessonId) {
  return `${getLessonPath(lessonId)}/${COLLECTIONS.VOCABULARIES}`
}

export function getLessonSentencePatternsPath(lessonId) {
  return `${getLessonPath(lessonId)}/${COLLECTIONS.SENTENCE_PATTERNS}`
}

export function getLessonDialoguesPath(lessonId) {
  return `${getLessonPath(lessonId)}/${COLLECTIONS.DIALOGUES}`
}

export function getLessonPracticeQuestionsPath(lessonId) {
  return `${getLessonPath(lessonId)}/${COLLECTIONS.PRACTICE_QUESTIONS}`
}
