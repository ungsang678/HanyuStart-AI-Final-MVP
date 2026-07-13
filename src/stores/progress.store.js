import { defineStore } from 'pinia'

import {
  getUserLessonProgress,
  getUserProgress,
  getUserPracticeAttempts,
  getUserPracticeMastery,
  recordPracticeAttempt,
} from '../services/firestore/progress-service'
import { normalizeLearningError } from '../services/firestore/learning-normalizers'

function upsertById(items, item) {
  const nextItems = items.filter((existingItem) => existingItem.id !== item.id)
  return [item, ...nextItems]
}

export const useProgressStore = defineStore('progress', {
  state: () => ({
    progressByLessonId: {},
    progressList: [],
    practiceAttempts: [],
    masteryByQuestionId: {},
    isLoading: false,
    isSaving: false,
    error: '',
  }),

  getters: {
    getProgressForLesson: (state) => (lessonId) => state.progressByLessonId[lessonId] || null,
    hasProgress: (state) => state.progressList.length > 0,
    getMasteryForQuestion: (state) => (questionId) => state.masteryByQuestionId[questionId] || null,
  },

  actions: {
    clearError() {
      this.error = ''
    },

    applyProgress(progress) {
      if (!progress?.lessonId) return null

      this.progressByLessonId = {
        ...this.progressByLessonId,
        [progress.lessonId]: progress,
      }
      this.progressList = upsertById(this.progressList, {
        ...progress,
        id: progress.lessonId,
      })

      return progress
    },

    async fetchUserProgress(uid) {
      this.isLoading = true
      this.clearError()

      try {
        const progressItems = await getUserProgress(uid)
        this.progressList = progressItems
        this.progressByLessonId = Object.fromEntries(
          progressItems.map((progress) => [progress.lessonId, progress]),
        )
        return progressItems
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isLoading = false
      }
    },

    async fetchLessonProgress(uid, lessonId) {
      this.isLoading = true
      this.clearError()

      try {
        const progress = await getUserLessonProgress(uid, lessonId)
        if (progress) this.applyProgress(progress)
        return progress
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isLoading = false
      }
    },

    async fetchPracticeHistory(uid, lessonId = '') {
      this.isLoading = true
      this.clearError()
      try {
        const [attempts, mastery] = await Promise.all([
          getUserPracticeAttempts(uid),
          getUserPracticeMastery(uid, lessonId),
        ])
        this.practiceAttempts = lessonId ? attempts.filter((attempt) => attempt.lessonId === lessonId) : attempts
        this.masteryByQuestionId = Object.fromEntries(mastery.map((item) => [item.questionId, item]))
        return { attempts: this.practiceAttempts, mastery }
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isLoading = false
      }
    },

    async recordPracticeAnswer(payload) {
      this.isSaving = true
      this.clearError()
      try {
        const result = await recordPracticeAttempt(payload)
        this.applyProgress(result.progress)
        this.practiceAttempts = upsertById(this.practiceAttempts, result.attempt)
        this.masteryByQuestionId = { ...this.masteryByQuestionId, [result.mastery.questionId]: result.mastery }
        return result
      } catch (error) {
        this.error = normalizeLearningError(error)
        throw new Error(this.error)
      } finally {
        this.isSaving = false
      }
    },
  },
})
