import { storeToRefs } from 'pinia'

import { useProgressStore } from '../stores/progress.store'

export function useProgressData() {
  const progressStore = useProgressStore()
  const refs = storeToRefs(progressStore)

  return {
    ...refs,
    fetchUserProgress: progressStore.fetchUserProgress,
    fetchLessonProgress: progressStore.fetchLessonProgress,
    recordPracticeAnswer: progressStore.recordPracticeAnswer,
    applyProgress: progressStore.applyProgress,
    clearError: progressStore.clearError,
  }
}
