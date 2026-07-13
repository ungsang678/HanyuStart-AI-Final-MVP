import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  where,
} from 'firebase/firestore'

import { LEARNING_STATUSES } from '../../constants/learning'
import { firestoreDb } from '../firebase/firebase-app'
import { COLLECTIONS } from './firestore-paths'
import { normalizeLearningError, normalizeTopicSnapshot } from './learning-normalizers'

function getTopicsCollectionRef() {
  return collection(firestoreDb, COLLECTIONS.TOPICS)
}

function sortBySortOrder(items) {
  return [...items].sort((left, right) => (left.sortOrder || 0) - (right.sortOrder || 0))
}

export async function getPublishedTopics() {
  try {
    const topicsQuery = query(
      getTopicsCollectionRef(),
      where('status', '==', LEARNING_STATUSES.PUBLISHED),
      orderBy('sortOrder', 'asc'),
    )
    const snapshot = await getDocs(topicsQuery)
    return snapshot.docs.map(normalizeTopicSnapshot)
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getTopicById(topicId) {
  if (!topicId) return null

  try {
    const snapshot = await getDoc(doc(firestoreDb, COLLECTIONS.TOPICS, topicId))
    if (!snapshot.exists()) return null

    const topic = normalizeTopicSnapshot(snapshot)
    return topic.status === LEARNING_STATUSES.PUBLISHED ? topic : null
  } catch (error) {
    throw new Error(normalizeLearningError(error))
  }
}

export async function getTopicsForLearningHome() {
  const topics = await getPublishedTopics()
  return sortBySortOrder(topics).slice(0, 6)
}