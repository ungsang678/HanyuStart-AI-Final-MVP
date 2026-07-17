import { defineStore } from 'pinia'

import {
  adminArchiveTopic,
  adminCreateTopic,
  adminDeleteTopic,
  adminGetTopicDeleteInspection,
  adminListTopics,
  adminPublishTopic,
  adminUnarchiveTopic,
  adminUnpublishTopic,
  adminUpdateTopic,
} from '../services/firestore/admin-topic-service'
import {
  adminArchiveLesson,
  adminCreateLesson,
  adminDeleteLesson,
  adminGetLessonContent,
  adminGetLessonDeleteInspection,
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

function removeById(items, itemId) {
  return items.filter((item) => item.id !== itemId)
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
    isSavingContent: false,
    contentError: '',
    pendingContentKey: '',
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

    clearContentError() {
      this.contentError = ''
    },

    beginContentMutation(key = '') {
      this.isSavingContent = true
      this.pendingContentKey = key
      this.clearContentError()
    },

    finishContentMutation() {
      this.isSavingContent = false
      this.pendingContentKey = ''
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
      this.isSaving = true
      this.clearError()

      try {
        const handlers = {
          publish: adminPublishTopic,
          unpublish: adminUnpublishTopic,
          archive: adminArchiveTopic,
          unarchive: adminUnarchiveTopic,
        }
        const handler = handlers[action]
        if (!handler) throw new Error(`Unsupported topic action: ${action}`)

        const nextTopic = await handler(topic.id)
        this.topics = replaceById(this.topics, nextTopic)
        return nextTopic
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async inspectTopicDelete(topicId) {
      this.clearError()
      try {
        return await adminGetTopicDeleteInspection(topicId)
      } catch (error) {
        this.error = error.message
        throw error
      }
    },

    /**
     * FIX P0 - immediate list consistency:
     * Sau hard-delete thành công, loại topic khỏi Pinia ngay để table, pagination
     * và bộ đếm trạng thái cập nhật mà không cần reload hoặc đọc Firestore lần nữa.
     */
    async deleteTopic(topicId) {
      this.isSaving = true
      this.clearError()

      try {
        const result = await adminDeleteTopic(topicId)
        this.topics = removeById(this.topics, topicId)
        return result
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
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

    async fetchLessonContent(lessonId, { silent = false } = {}) {
      if (!silent) this.isLoading = true
      this.clearError()
      this.publishValidation = null

      try {
        this.currentLessonContent = await adminGetLessonContent(lessonId) || emptyLessonContent()
        return this.currentLessonContent
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        if (!silent) this.isLoading = false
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
      this.isSaving = true
      this.clearError()

      try {
        const handlers = {
          publish: adminPublishLesson,
          unpublish: adminUnpublishLesson,
          archive: adminArchiveLesson,
          unarchive: adminUnarchiveLesson,
        }
        const handler = handlers[action]
        if (!handler) throw new Error(`Unsupported lesson action: ${action}`)

        const nextLesson = await handler(lesson.id)
        this.lessons = replaceById(this.lessons, nextLesson)
        if (this.currentLessonContent.lesson?.id === nextLesson.id) {
          this.currentLessonContent = {
            ...this.currentLessonContent,
            lesson: nextLesson,
          }
        }
        return nextLesson
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async inspectLessonDelete(lessonId) {
      this.clearError()
      try {
        return await adminGetLessonDeleteInspection(lessonId)
      } catch (error) {
        this.error = error.message
        throw error
      }
    },

    /**
     * FIX P0 - immediate list consistency:
     * Xóa local state chỉ sau khi Firestore delete thành công. Nếu lesson đang mở
     * trong editor, clearCurrentLesson() để không giữ stale document trong store.
     */
    async deleteLesson(lessonId) {
      this.isSaving = true
      this.clearError()

      try {
        const removedLesson = this.lessons.find((lesson) => lesson.id === lessonId) || null
        const result = await adminDeleteLesson(lessonId)
        this.lessons = removeById(this.lessons, lessonId)

        const topicId = result.topicId || removedLesson?.topicId || null
        if (topicId) {
          this.topics = this.topics.map((topic) => {
            if (topic.id !== topicId) return topic

            const nextLessonCount = Number.isFinite(Number(result.topicLessonCount))
              ? Number(result.topicLessonCount)
              : Math.max(0, Number(topic.lessonCount || 0) - 1)

            return {
              ...topic,
              lessonCount: nextLessonCount,
            }
          })
        }

        if (this.currentLessonContent.lesson?.id === lessonId) {
          this.clearCurrentLesson()
        }
        return result
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.isSaving = false
      }
    },

    async validateCurrentLessonForPublish(lessonId) {
      this.publishValidation = await adminValidateLessonForPublish(lessonId)
      return this.publishValidation
    },

    async recalculateLessonCounts(lessonId) {
      return adminRecalculateLessonCounts(lessonId)
    },

    async saveVocabulary(lessonId, vocabId, payload) {
      this.beginContentMutation(vocabId || 'new:vocabulary')

      try {
        const item = vocabId
          ? await adminUpdateVocabulary(lessonId, vocabId, payload)
          : await adminCreateVocabulary(lessonId, payload)
        await this.fetchLessonContent(lessonId, { silent: true })
        return item
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async deleteVocabulary(lessonId, vocabId) {
      this.beginContentMutation(vocabId)

      try {
        const result = await adminDeleteVocabulary(lessonId, vocabId)
        await this.fetchLessonContent(lessonId, { silent: true })
        return result
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async saveSentencePattern(lessonId, patternId, payload) {
      this.beginContentMutation(patternId || 'new:sentence-pattern')

      try {
        const item = patternId
          ? await adminUpdateSentencePattern(lessonId, patternId, payload)
          : await adminCreateSentencePattern(lessonId, payload)
        await this.fetchLessonContent(lessonId, { silent: true })
        return item
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async deleteSentencePattern(lessonId, patternId) {
      this.beginContentMutation(patternId)

      try {
        const result = await adminDeleteSentencePattern(lessonId, patternId)
        await this.fetchLessonContent(lessonId, { silent: true })
        return result
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async saveDialogue(lessonId, dialogueId, payload) {
      this.beginContentMutation(dialogueId || 'new:dialogue')

      try {
        const item = dialogueId
          ? await adminUpdateDialogue(lessonId, dialogueId, payload)
          : await adminCreateDialogue(lessonId, payload)
        await this.fetchLessonContent(lessonId, { silent: true })
        return item
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async deleteDialogue(lessonId, dialogueId) {
      this.beginContentMutation(dialogueId)

      try {
        const result = await adminDeleteDialogue(lessonId, dialogueId)
        await this.fetchLessonContent(lessonId, { silent: true })
        return result
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async savePracticeQuestion(lessonId, questionId, payload) {
      this.beginContentMutation(questionId || 'new:practice-question')

      try {
        const item = questionId
          ? await adminUpdatePracticeQuestion(lessonId, questionId, payload)
          : await adminCreatePracticeQuestion(lessonId, payload)
        await this.fetchLessonContent(lessonId, { silent: true })
        return item
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },

    async deletePracticeQuestion(lessonId, questionId) {
      this.beginContentMutation(questionId)

      try {
        const result = await adminDeletePracticeQuestion(lessonId, questionId)
        await this.fetchLessonContent(lessonId, { silent: true })
        return result
      } catch (error) {
        this.contentError = error.message
        throw error
      } finally {
        this.finishContentMutation()
      }
    },
  },
})
