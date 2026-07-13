import { defineStore } from 'pinia'

import {
  adminArchiveTopic,
  adminCreateTopic,
  adminListTopics,
  adminPublishTopic,
  adminUnarchiveTopic,
  adminUnpublishTopic,
  adminUpdateTopic,
} from '../services/firestore/admin-topic-service'
import {
  adminArchiveLesson,
  adminCreateLesson,
  adminGetLessonContent,
  adminListLessons,
  adminPublishLesson,
  adminRecalculateLessonCounts,
  adminUnarchiveLesson,
  adminUnpublishLesson,
  adminUpdateLesson,
  adminValidateLessonForPublish,
} from '../services/firestore/admin-lesson-service'
import {
  adminCreateVocabulary,
  adminDeleteVocabulary,
  adminUpdateVocabulary,
} from '../services/firestore/admin-vocabulary-service'
import {
  adminCreateSentencePattern,
  adminDeleteSentencePattern,
  adminUpdateSentencePattern,
} from '../services/firestore/admin-sentence-pattern-service'
import {
  adminCreateDialogue,
  adminDeleteDialogue,
  adminUpdateDialogue,
} from '../services/firestore/admin-dialogue-service'
import {
  adminCreatePracticeQuestion,
  adminDeletePracticeQuestion,
  adminUpdatePracticeQuestion,
} from '../services/firestore/admin-question-service'

function replaceById(items, nextItem) {
  if (!nextItem?.id) return items
  const exists = items.some((item) => item.id === nextItem.id)
  return exists
    ? items.map((item) => (item.id === nextItem.id ? nextItem : item))
    : [nextItem, ...items]
}

function emptyLessonContent() {
  return {
    lesson: null,
    vocabularies: [],
    sentencePatterns: [],
    dialogues: [],
    practiceQuestions: [],
  }
}

export const useAdminCmsStore = defineStore('adminCms', {
  state: () => ({
    topics: [],
    lessons: [],
    currentLessonContent: emptyLessonContent(),
    publishValidation: null,
    isLoading: false,
    isSaving: false,
    error: '',
  }),

  getters: {
    currentLesson: (state) => state.currentLessonContent.lesson,
    topicById: (state) => (topicId) => state.topics.find((topic) => topic.id === topicId) || null,
  },

  actions: {
    clearError() {
      this.error = ''
    },

    clearCurrentLesson() {
      this.currentLessonContent = emptyLessonContent()
      this.publishValidation = null
    },

    async fetchTopics(options) {
      this.isLoading = true
      this.clearError()

      try {
        this.topics = await adminListTopics(options)
        return this.topics
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isLoading = false
      }
    },

    async saveTopic(topicId, payload) {
      this.isSaving = true
      this.clearError()

      try {
        const topic = topicId
          ? await adminUpdateTopic(topicId, payload)
          : await adminCreateTopic(payload)
        this.topics = replaceById(this.topics, topic)
        return topic
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async changeTopicStatus(topic, action) {
      const handlers = {
        publish: adminPublishTopic,
        unpublish: adminUnpublishTopic,
        archive: adminArchiveTopic,
        unarchive: adminUnarchiveTopic,
      }
      const nextTopic = await handlers[action](topic.id)
      this.topics = replaceById(this.topics, nextTopic)
      return nextTopic
    },

    async fetchLessons(options) {
      this.isLoading = true
      this.clearError()

      try {
        this.lessons = await adminListLessons(options)
        return this.lessons
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isLoading = false
      }
    },

    async fetchLessonContent(lessonId) {
      this.isLoading = true
      this.clearError()
      this.publishValidation = null

      try {
        this.currentLessonContent = await adminGetLessonContent(lessonId) || emptyLessonContent()
        return this.currentLessonContent
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isLoading = false
      }
    },

    async saveLesson(lessonId, payload) {
      this.isSaving = true
      this.clearError()

      try {
        const lesson = lessonId
          ? await adminUpdateLesson(lessonId, payload)
          : await adminCreateLesson(payload)
        this.lessons = replaceById(this.lessons, lesson)
        this.currentLessonContent = {
          ...this.currentLessonContent,
          lesson,
        }
        return lesson
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async changeLessonStatus(lesson, action) {
      const handlers = {
        publish: adminPublishLesson,
        unpublish: adminUnpublishLesson,
        archive: adminArchiveLesson,
        unarchive: adminUnarchiveLesson,
      }
      const nextLesson = await handlers[action](lesson.id)
      this.lessons = replaceById(this.lessons, nextLesson)
      if (this.currentLessonContent.lesson?.id === nextLesson.id) {
        this.currentLessonContent = { ...this.currentLessonContent, lesson: nextLesson }
      }
      return nextLesson
    },

    async validateCurrentLessonForPublish(lessonId) {
      this.publishValidation = await adminValidateLessonForPublish(lessonId)
      return this.publishValidation
    },

    async recalculateLessonCounts(lessonId) {
      return adminRecalculateLessonCounts(lessonId)
    },

    async saveVocabulary(lessonId, vocabId, payload) {
      const item = vocabId
        ? await adminUpdateVocabulary(lessonId, vocabId, payload)
        : await adminCreateVocabulary(lessonId, payload)
      await this.fetchLessonContent(lessonId)
      return item
    },

    async deleteVocabulary(lessonId, vocabId) {
      await adminDeleteVocabulary(lessonId, vocabId)
      await this.fetchLessonContent(lessonId)
    },

    async saveSentencePattern(lessonId, patternId, payload) {
      const item = patternId
        ? await adminUpdateSentencePattern(lessonId, patternId, payload)
        : await adminCreateSentencePattern(lessonId, payload)
      await this.fetchLessonContent(lessonId)
      return item
    },

    async deleteSentencePattern(lessonId, patternId) {
      await adminDeleteSentencePattern(lessonId, patternId)
      await this.fetchLessonContent(lessonId)
    },

    async saveDialogue(lessonId, dialogueId, payload) {
      const item = dialogueId
        ? await adminUpdateDialogue(lessonId, dialogueId, payload)
        : await adminCreateDialogue(lessonId, payload)
      await this.fetchLessonContent(lessonId)
      return item
    },

    async deleteDialogue(lessonId, dialogueId) {
      await adminDeleteDialogue(lessonId, dialogueId)
      await this.fetchLessonContent(lessonId)
    },

    async savePracticeQuestion(lessonId, questionId, payload) {
      const item = questionId
        ? await adminUpdatePracticeQuestion(lessonId, questionId, payload)
        : await adminCreatePracticeQuestion(lessonId, payload)
      await this.fetchLessonContent(lessonId)
      return item
    },

    async deletePracticeQuestion(lessonId, questionId) {
      await adminDeletePracticeQuestion(lessonId, questionId)
      await this.fetchLessonContent(lessonId)
    },
  },
})
