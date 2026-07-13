import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as limitQuery,
  orderBy,
  query,
  where,
} from 'firebase/firestore'

import { LEARNING_STATUSES, QUESTION_USAGE } from '../../constants/learning'
import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import {
  normalizeDialogueSnapshot,
  normalizeLearningError,
  normalizeLessonSnapshot,
  normalizePracticeQuestionSnapshot,
  normalizeSentencePatternSnapshot,
  normalizeVocabularySnapshot,
} from './learning-normalizers'

function getLessonsCollectionRef() {
  return collection(firestoreDb, COLLECTIONS.LESSONS)
}

function getLessonSubcollectionRef(lessonId, subcollectionName) {
  return collection(firestoreDb, COLLECTIONS.LESSONS, lessonId, subcollectionName)
}

function sortBySortOrder(items) {
  return [...items].sort((left, right) => (left.sortOrder || 0) - (right.sortOrder || 0))
}

async function getSortedSubcollection(lessonId, subcollectionName, normalizer) {
  const snapshot = await getDocs(query(
    getLessonSubcollectionRef(lessonId, subcollectionName),
    orderBy('sortOrder', 'asc'),
  ))

  return sortBySortOrder(snapshot.docs.map(normalizer))
}

export async function getPublishedLessons(options = {}) {
  try {
    const constraints = [where('status', '==', LEARNING_STATUSES.PUBLISHED)]

    if (options.topicId && options.topicId !== 'all') {
      constraints.push(where('topicId', '==', options.topicId))
    }

    constraints.push(orderBy('sortOrder', 'asc'))

    if (options.limitCount) {
      constraints.push(limitQuery(options.limitCount))
    }

    const snapshot = await getDocs(query(getLessonsCollectionRef(), ...constraints))
    return snapshot.docs.map(normalizeLessonSnapshot)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getPublishedLessonsByTopic(topicId) {
  return getPublishedLessons({ topicId })
}

export async function getLessonById(lessonId) {
  if (!lessonId) return null

  try {
    const snapshot = await getDoc(doc(firestoreDb, COLLECTIONS.LESSONS, lessonId))
    if (!snapshot.exists()) return null

    const lesson = normalizeLessonSnapshot(snapshot)
    return lesson.contentStatus === LEARNING_STATUSES.PUBLISHED ? lesson : null
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getLessonVocabularies(lessonId) {
  try {
    return getSortedSubcollection(lessonId, COLLECTIONS.VOCABULARIES, normalizeVocabularySnapshot)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getLessonSentencePatterns(lessonId) {
  try {
    return getSortedSubcollection(lessonId, COLLECTIONS.SENTENCE_PATTERNS, normalizeSentencePatternSnapshot)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getLessonDialogues(lessonId) {
  try {
    return getSortedSubcollection(lessonId, COLLECTIONS.DIALOGUES, normalizeDialogueSnapshot)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getLessonPracticeQuestions(lessonId) {
  try {
    return getSortedSubcollection(lessonId, COLLECTIONS.PRACTICE_QUESTIONS, normalizePracticeQuestionSnapshot)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getLessonContent(lessonId) {
  const lesson = await getLessonById(lessonId)
  if (!lesson) return null

  try {
    const [vocabularies, sentencePatterns, dialogues, practiceQuestions] = await Promise.all([
      getLessonVocabularies(lessonId),
      getLessonSentencePatterns(lessonId),
      getLessonDialogues(lessonId),
      getLessonPracticeQuestions(lessonId),
    ])

    return {
      lesson,
      vocabularies,
      sentencePatterns,
      dialogues,
      practiceQuestions,
    }
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getPracticeQuestionsForPractice(lessonId) {
  const questions = await getLessonPracticeQuestions(lessonId)
  return questions.filter((question) => question.usage.includes(QUESTION_USAGE.PRACTICE))
}

export async function getPracticeQuestionsForQuiz(lessonId) {
  const questions = await getLessonPracticeQuestions(lessonId)
  return questions.filter((question) => question.usage.includes(QUESTION_USAGE.QUIZ))
}

export async function getRecommendedLessons(limitCount = 3) {
  return getPublishedLessons({ limitCount })
}