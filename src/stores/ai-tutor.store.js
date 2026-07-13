import { defineStore } from 'pinia'
import { collection, doc, getDocs, limit, query, runTransaction, serverTimestamp, setDoc, where } from 'firebase/firestore'

import { USER_STATUSES } from '../constants/roles'
import { askHanyuPanda } from '../services/ai/hanyu-panda/panda-router-service'
import { firestoreDb } from '../services/firebase/firebase-app'
import { COLLECTIONS } from '../services/firestore/firestore-paths'
import { useAuthStore } from './auth.store'
import { useLearningStore } from './learning.store'

const pandaFirestoreAdapter = Object.freeze({
  db: firestoreDb,
  collections: {
    users: COLLECTIONS.USERS,
    aiDailyUsage: COLLECTIONS.AI_DAILY_USAGE,
    aiUsageLogs: COLLECTIONS.AI_USAGE_LOGS,
    lessons: COLLECTIONS.LESSONS,
    vocabularies: COLLECTIONS.VOCABULARIES,
    knowledgeGaps: 'knowledgeGaps',
  },
  firestoreApi: { collection, doc, getDocs, limit, query, runTransaction, serverTimestamp, setDoc, where },
})

function sanitizeMessage(message) {
  return String(message || '').replace(/\s+/g, ' ').trim().slice(0, 500)
}

const PANDA_RESULT_CACHE_LIMIT = 32
const PANDA_RESULT_CACHE_TTL_MS = 2 * 60 * 1000
const pandaResultCache = new Map()

function normalizedRequestKey(uid, message) {
  return String(uid || '') + '|' + sanitizeMessage(message).normalize('NFC').toLowerCase()
}

function readCachedPandaResult(key, now = Date.now()) {
  const cached = pandaResultCache.get(key)
  if (!cached) return null
  if (cached.expiresAt <= now) {
    pandaResultCache.delete(key)
    return null
  }
  pandaResultCache.delete(key)
  pandaResultCache.set(key, cached)
  return cached.answer
}

function writeCachedPandaResult(key, answer, now = Date.now()) {
  if (!key || !answer?.ok) return
  pandaResultCache.delete(key)
  pandaResultCache.set(key, { answer, expiresAt: now + PANDA_RESULT_CACHE_TTL_MS })
  while (pandaResultCache.size > PANDA_RESULT_CACHE_LIMIT) {
    pandaResultCache.delete(pandaResultCache.keys().next().value)
  }
}

function getLessonRows(learningStore) {
  const currentLesson = learningStore.currentLessonDetail?.lesson || learningStore.currentLessonDetail || null
  return [currentLesson, ...(learningStore.recommendedLessons || [])]
    .filter(Boolean)
    .map((lesson) => ({
      id: lesson.id || lesson.lessonId,
      lessonId: lesson.lessonId || lesson.id,
      title: lesson.titleVi || lesson.titleHanzi || lesson.title || lesson.id,
      titleVi: lesson.titleVi,
    }))
}

function normalizeRequestProgress(progress = {}) {
  const state = typeof progress === 'string' ? progress : progress.state
  const supportedStates = new Set([
    'idle',
    'validating',
    'searching_official',
    'searching_local',
    'checking_pending_draft',
    'calling_external_ai',
    'validating_ai_result',
    'success',
    'fallback',
    'error',
  ])

  return {
    state: supportedStates.has(state) ? state : 'validating',
    kind: progress.kind === 'translation' ? 'translation' : 'lookup',
  }
}

function completionState(answer) {
  if (answer?.ok) return 'success'
  if (['fallback', 'rejected', 'timeout', 'rate_limited', 'offline'].includes(answer?.status)) return 'fallback'
  return 'error'
}

export const useAiTutorStore = defineStore('aiTutor', {
  state: () => ({
    result: null,
    isSending: false,
    requestState: 'idle',
    requestKind: 'lookup',
    activeRequestToken: 0,
    error: '',
  }),


  actions: {
    clearError() { this.error = '' },

    cancelPendingRequest() {
      this.activeRequestToken += 1
      this.isSending = false
      this.requestState = 'idle'
      this.requestKind = 'lookup'
    },


    buildContext() {
      const learningStore = useLearningStore()
      return { lessons: getLessonRows(learningStore) }
    },

    async requestPanda(message, { askPanda = askHanyuPanda } = {}) {
      const authStore = useAuthStore()
      const uid = authStore.profile?.uid || authStore.firebaseUser?.uid || ''
      const safeMessage = sanitizeMessage(message)

      if (!safeMessage) return null
      if (!uid || !authStore.isAuthenticated) {
        this.error = 'Bạn cần đăng nhập để dùng Hanyu Panda.'
        this.requestState = 'error'
        throw new Error(this.error)
      }
      if (authStore.profile?.status === USER_STATUSES.BLOCKED) {
        this.error = 'Tài khoản của bạn chưa thể dùng Hanyu Panda.'
        this.requestState = 'error'
        throw new Error(this.error)
      }

      const requestKey = normalizedRequestKey(uid, safeMessage)
      const cachedResult = readCachedPandaResult(requestKey)
      if (cachedResult) {
        this.clearError()
        this.result = cachedResult
        this.requestState = completionState(cachedResult)
        this.requestKind = cachedResult.intent === 'translation' ? 'translation' : 'lookup'
        return cachedResult
      }
      if (this.isSending) return null

      const requestToken = this.activeRequestToken + 1
      this.activeRequestToken = requestToken
      this.clearError()
      this.result = null
      this.isSending = true
      this.requestState = 'validating'
      this.requestKind = 'lookup'

      try {
        const answer = await askPanda({
          message: safeMessage,
          userId: uid,
          context: this.buildContext(),
          adapter: pandaFirestoreAdapter,
          onProgress: (progress) => {
            if (this.activeRequestToken !== requestToken) return
            const normalized = normalizeRequestProgress(progress)
            this.requestState = normalized.state
            this.requestKind = normalized.kind
          },
        })

        if (this.activeRequestToken !== requestToken) return null
        this.requestState = completionState(answer)
        this.result = answer || null
        writeCachedPandaResult(requestKey, answer)
        return answer
      } catch (error) {
        if (this.activeRequestToken === requestToken) {
          console.error('[Hanyu Panda] Request failed', { code: error?.code, name: error?.name, message: error?.message })
          this.error = 'Hanyu Panda chưa thể trả lời lúc này. Vui lòng thử lại.'
          this.requestState = 'error'
        }
        throw new Error(this.error || 'Hanyu Panda chưa thể trả lời lúc này.')
      } finally {
        if (this.activeRequestToken === requestToken) this.isSending = false
      }
    },

  },
})

export const __test__ = {
  normalizeRequestProgress,
  completionState,
  normalizedRequestKey,
  readCachedPandaResult,
  writeCachedPandaResult,
  clearResultCache() { pandaResultCache.clear() },
}
