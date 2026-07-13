import { storeToRefs } from 'pinia'

import { useLearningStore } from '../stores/learning.store'

export function useLearningData() {
  const learningStore = useLearningStore()
  const refs = storeToRefs(learningStore)

  return {
    ...refs,
    fetchTopics: learningStore.fetchTopics,
    fetchLessons: learningStore.fetchLessons,
    fetchRecommendedLessons: learningStore.fetchRecommendedLessons,
    fetchLessonDetail: learningStore.fetchLessonDetail,
    clearCurrentLesson: learningStore.clearCurrentLesson,
    clearError: learningStore.clearError,
  }
}