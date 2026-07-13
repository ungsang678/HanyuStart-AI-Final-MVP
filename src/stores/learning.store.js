import { defineStore } from 'pinia'

import { getPublishedTopics } from '../services/firestore/topic-service'
import {
  getLessonContent,
  getPublishedLessons,
  getRecommendedLessons,
} from '../services/firestore/lesson-service'
import { normalizeLearningError } from '../services/firestore/learning-normalizers'

function getErrorMessage(error) {
  return normalizeLearningError(error)
}

export const useLearningStore = defineStore('learning', {
  state: () => ({
    topics: [],
    lessons: [],
    recommendedLessons: [],
    currentLessonDetail: null,
    isLoadingTopics: false,
    isLoadingLessons: false,
    isLoadingLessonDetail: false,
    error: '',
  }),

  getters: {
    hasTopics: (state) => state.topics.length > 0,
    hasLessons: (state) => state.lessons.length > 0,
    getLessonByIdFromCache: (state) => (lessonId) => state.lessons.find((lesson) => lesson.id === lessonId) || null,
    lessonsByTopic: (state) => (topicId) => {
      if (!topicId || topicId === 'all') return state.lessons
      return state.lessons.filter((lesson) => lesson.topicId === topicId)
    },
  },

  actions: {
    clearError() {
      this.error = ''
    },

    clearCurrentLesson() {
      this.currentLessonDetail = null
    },

    async fetchTopics() {
      this.isLoadingTopics = true
      this.clearError()

      try {
        this.topics = await getPublishedTopics()
        return this.topics
      } catch (error) {
        this.error = getErrorMessage(error)
        throw new Error(this.error)
      } finally {
        this.isLoadingTopics = false
      }
    },

    async fetchLessons(options = {}) {
      this.isLoadingLessons = true
      this.clearError()

      try {
        this.lessons = await getPublishedLessons(options)
        return this.lessons
      } catch (error) {
        this.error = getErrorMessage(error)
        throw new Error(this.error)
      } finally {
        this.isLoadingLessons = false
      }
    },

    async fetchRecommendedLessons(limitCount = 3) {
      this.isLoadingLessons = true
      this.clearError()

      try {
        this.recommendedLessons = await getRecommendedLessons(limitCount)
        return this.recommendedLessons
      } catch (error) {
        this.error = getErrorMessage(error)
        throw new Error(this.error)
      } finally {
        this.isLoadingLessons = false
      }
    },

    async fetchLessonDetail(lessonId) {
      this.isLoadingLessonDetail = true
      this.clearError()
      this.clearCurrentLesson()

      try {
        this.currentLessonDetail = await getLessonContent(lessonId)
        return this.currentLessonDetail
      } catch (error) {
        this.error = getErrorMessage(error)
        throw new Error(this.error)
      } finally {
        this.isLoadingLessonDetail = false
      }
    },
  },
})