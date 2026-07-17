import { defineStore } from 'pinia'

import {
  getQuizAttempt,
  getUserQuizAttempts,
  submitQuizAttempt,
} from '../services/firestore/quiz-service'
import { normalizeLearningError } from '../services/firestore/learning-normalizers'
import { useProgressStore } from './progress.store'
import { useNotificationStore } from './notification.store'

function upsertById(items, item) {
  const nextItems = items.filter((existingItem) => existingItem.id !== item.id)
  return [item, ...nextItems]
}

export const useQuizStore = defineStore('quiz', {
  state: () => ({
    attempts: [],
    currentAttempt: null,
    isLoading: false,
    isSubmitting: false,
    error: '',
  }),

  getters: {
    getAttemptByIdFromCache: (state) => (attemptId) => (
      state.currentAttempt?.id === attemptId
        ? state.currentAttempt
        : state.attempts.find((attempt) => attempt.id === attemptId) || null
    ),
  },

  actions: {
    clearError() {
      this.error = ''
    },

    applyAttempt(attempt) {
      if (!attempt?.id) return null

      this.currentAttempt = attempt
      this.attempts = upsertById(this.attempts, attempt)
      return attempt
    },

    async fetchAttempt(uid, attemptId) {
      this.isLoading = true
      this.clearError()

      try {
        const attempt = await getQuizAttempt(uid, attemptId)
        if (attempt) this.applyAttempt(attempt)
        return attempt
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isLoading = false
      }
    },

    async fetchAttempts(uid, limitCount = 20) {
      this.isLoading = true
      this.clearError()

      try {
        this.attempts = await getUserQuizAttempts(uid, limitCount)
        return this.attempts
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isLoading = false
      }
    },

    async submitLessonQuiz(payload) {
      this.isSubmitting = true
      this.clearError()

      try {
        const { attempt, progress, committed } = await submitQuizAttempt(payload)
        if (!committed) throw new Error('Quiz submission was not committed.')
        this.applyAttempt(attempt)

        const progressStore = useProgressStore()
        progressStore.applyProgress(progress)

        // The transaction may create learner notifications (lesson completed or
        // a new personal best). Start a one-shot reconciliation immediately so
        // the badge updates while the realtime listener confirms the same data.
        const notificationStore = useNotificationStore()
        void notificationStore.syncNow({
          uid: payload.uid,
          roleScope: 'user',
        })

        return attempt
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isSubmitting = false
      }
    },
  },
})
