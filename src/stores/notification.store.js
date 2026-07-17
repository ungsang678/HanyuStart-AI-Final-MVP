import { defineStore } from 'pinia'

import { useAuthStore } from './auth.store'
import { formatUnreadNotificationCount, resolveUnreadCountAfterRead } from './notification-count-utils'
import {
  createSystemNotification,
  getMyUnreadNotificationCount,
  listMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  normalizeNotificationError,
  softDeleteNotification,
  subscribeToMyNotifications,
} from '../services/firestore/notification-service'

export { formatUnreadNotificationCount, resolveUnreadCountAfterRead }

let stopRealtimeListener = null
let activeRealtimeKey = ''

function getContext(roleScope, uidOverride = '') {
  const authStore = useAuthStore()
  return {
    uid: uidOverride
      || authStore.profile?.uid
      || authStore.user?.uid
      || authStore.firebaseUser?.uid
      || '',
    roleScope: roleScope || (authStore.isAdmin ? 'admin' : 'user'),
  }
}

function withoutValue(items, value) {
  return items.filter((item) => item !== value)
}

function makeSubscriptionKey(uid, roleScope) {
  return `${String(uid || '').trim()}:${String(roleScope || 'user').trim()}`
}

export const useNotificationStore = defineStore('notification', {
  state: () => ({
    notifications: [],
    unreadCount: 0,
    isLoading: false,

    loadError: '',
    countError: '',
    mutationError: '',
    realtimeError: '',

    pendingNotificationIds: [],
    isMarkingAll: false,
    activeFilter: 'all',
    currentRoleScope: '',

    isRealtimeConnected: false,
    realtimeSubscriptionKey: '',
    lastSyncedAt: null,
  }),

  getters: {
    visibleNotifications: (state) => (
      state.activeFilter === 'unread'
        ? state.notifications.filter((notification) => !notification.isRead)
        : state.notifications
    ),

    error: (state) => state.loadError,

    isNotificationPending: (state) => (notificationId) => (
      state.pendingNotificationIds.includes(notificationId)
    ),
  },

  actions: {
    clearError() {
      this.loadError = ''
      this.countError = ''
      this.mutationError = ''
      this.realtimeError = ''
    },

    clearLoadError() {
      this.loadError = ''
    },

    clearMutationError() {
      this.mutationError = ''
    },

    setFilter(filter) {
      this.activeFilter = filter === 'unread' ? 'unread' : 'all'
    },

    setRoleScope(roleScope) {
      const nextRoleScope = roleScope || 'user'
      if (this.currentRoleScope === nextRoleScope) return

      this.currentRoleScope = nextRoleScope
      this.notifications = []
      this.unreadCount = 0
      this.isLoading = false
      this.loadError = ''
      this.countError = ''
      this.mutationError = ''
      this.realtimeError = ''
      this.pendingNotificationIds = []
      this.isMarkingAll = false
      this.activeFilter = 'all'
      this.isRealtimeConnected = false
      this.realtimeSubscriptionKey = ''
      this.lastSyncedAt = null
    },

    stopRealtimeSubscription({ clearData = false } = {}) {
      stopRealtimeListener?.()
      stopRealtimeListener = null
      activeRealtimeKey = ''

      this.isRealtimeConnected = false
      this.realtimeSubscriptionKey = ''

      if (clearData) {
        this.notifications = []
        this.unreadCount = 0
        this.lastSyncedAt = null
      }
    },

    startRealtimeSubscription(options = {}) {
      const context = getContext(options.roleScope, options.uid)
      this.setRoleScope(context.roleScope)

      if (!context.uid) {
        this.stopRealtimeSubscription({ clearData: true })
        return false
      }

      const subscriptionKey = makeSubscriptionKey(context.uid, context.roleScope)
      if (stopRealtimeListener && activeRealtimeKey === subscriptionKey) {
        return true
      }

      this.stopRealtimeSubscription()
      this.clearLoadError()
      this.realtimeError = ''
      this.isLoading = this.notifications.length === 0
      activeRealtimeKey = subscriptionKey
      this.realtimeSubscriptionKey = subscriptionKey

      stopRealtimeListener = subscribeToMyNotifications({
        uid: context.uid,
        roleScope: context.roleScope,
        limitCount: options.limitCount ?? 30,
        onData: ({ notifications, unreadCount }) => {
          if (activeRealtimeKey !== subscriptionKey) return

          this.notifications = notifications
          this.unreadCount = unreadCount
          this.isLoading = false
          this.isRealtimeConnected = true
          this.loadError = ''
          this.countError = ''
          this.realtimeError = ''
          this.lastSyncedAt = new Date().toISOString()
        },
        onError: (error) => {
          if (activeRealtimeKey !== subscriptionKey) return

          this.isLoading = false
          this.isRealtimeConnected = false
          this.realtimeError = normalizeNotificationError(error, 'load')

          // Keep any rows already loaded. A real-time reconnect failure should
          // not blank the popover or reset the unread badge.
          if (this.notifications.length === 0) {
            this.loadError = this.realtimeError
          }
        },
      })

      return true
    },

    async fetchNotifications(options = {}) {
      const context = getContext(options.roleScope, options.uid)
      this.setRoleScope(context.roleScope)

      if (!context.uid) {
        this.notifications = []
        this.unreadCount = 0
        this.loadError = ''
        return []
      }

      this.isLoading = this.notifications.length === 0
      this.clearLoadError()

      try {
        const [notifications, unreadCount] = await Promise.all([
          listMyNotifications({
            uid: context.uid,
            roleScope: context.roleScope,
            unreadOnly: false,
            limitCount: options.limitCount ?? 30,
          }),
          getMyUnreadNotificationCount(context),
        ])

        this.notifications = notifications
        this.unreadCount = unreadCount
        this.countError = ''
        this.lastSyncedAt = new Date().toISOString()
        return this.notifications
      } catch (error) {
        this.loadError = normalizeNotificationError(error, 'load')
        throw new Error(this.loadError)
      } finally {
        this.isLoading = false
      }
    },

    async syncNow(options = {}) {
      try {
        await this.fetchNotifications(options)
        return { ok: true, unreadCount: this.unreadCount }
      } catch (error) {
        return {
          ok: false,
          error: this.loadError || normalizeNotificationError(error, 'load'),
        }
      }
    },

    async fetchUnreadCount(options = {}) {
      const context = getContext(options.roleScope, options.uid)
      this.setRoleScope(context.roleScope)

      if (!context.uid) {
        this.unreadCount = 0
        this.countError = ''
        return 0
      }

      try {
        this.unreadCount = await getMyUnreadNotificationCount(context)
        this.countError = ''
        return this.unreadCount
      } catch (error) {
        this.countError = normalizeNotificationError(error, 'count')
        return this.unreadCount
      }
    },

    async markAsRead(notificationId, options = {}) {
      const context = getContext(options.roleScope, options.uid)
      this.setRoleScope(context.roleScope)
      this.clearMutationError()

      if (this.pendingNotificationIds.includes(notificationId)) {
        return { ok: false, error: 'Thông báo đang được xử lý.' }
      }

      this.pendingNotificationIds = [...this.pendingNotificationIds, notificationId]

      try {
        const target = this.notifications.find((notification) => notification.id === notificationId)
        const wasUnread = Boolean(target && !target.isRead)

        await markNotificationAsRead({
          uid: context.uid,
          notificationId,
          roleScope: context.roleScope,
        })

        this.notifications = this.notifications.map((notification) => (
          notification.id === notificationId
            ? {
                ...notification,
                isRead: true,
                readAt: notification.readAt || new Date().toISOString(),
              }
            : notification
        ))
        this.unreadCount = resolveUnreadCountAfterRead(this.unreadCount, wasUnread)
        return { ok: true }
      } catch (error) {
        this.mutationError = normalizeNotificationError(error, 'read')
        return { ok: false, error: this.mutationError }
      } finally {
        this.pendingNotificationIds = withoutValue(this.pendingNotificationIds, notificationId)
      }
    },

    async markAllAsRead(options = {}) {
      const context = getContext(options.roleScope, options.uid)
      this.setRoleScope(context.roleScope)
      this.clearMutationError()

      if (this.isMarkingAll) {
        return { ok: false, error: 'Thông báo đang được xử lý.' }
      }

      this.isMarkingAll = true

      try {
        const updatedCount = await markAllNotificationsAsRead(context)
        this.notifications = this.notifications.map((notification) => ({
          ...notification,
          isRead: true,
          readAt: notification.readAt || new Date().toISOString(),
        }))
        this.unreadCount = 0
        return { ok: true, updatedCount }
      } catch (error) {
        this.mutationError = normalizeNotificationError(error, 'markAll')
        return { ok: false, error: this.mutationError }
      } finally {
        this.isMarkingAll = false
      }
    },

    async deleteNotification(notificationId, options = {}) {
      const context = getContext(options.roleScope, options.uid)
      this.setRoleScope(context.roleScope)
      this.clearMutationError()

      if (this.pendingNotificationIds.includes(notificationId)) {
        return { ok: false, error: 'Thông báo đang được xử lý.' }
      }

      this.pendingNotificationIds = [...this.pendingNotificationIds, notificationId]

      try {
        const target = this.notifications.find((notification) => notification.id === notificationId)
        const wasUnread = Boolean(target && !target.isRead)

        await softDeleteNotification({
          uid: context.uid,
          notificationId,
          roleScope: context.roleScope,
        })

        this.notifications = this.notifications.filter((notification) => notification.id !== notificationId)
        this.unreadCount = resolveUnreadCountAfterRead(this.unreadCount, wasUnread)
        return { ok: true }
      } catch (error) {
        this.mutationError = normalizeNotificationError(error, 'delete')
        return { ok: false, error: this.mutationError }
      } finally {
        this.pendingNotificationIds = withoutValue(this.pendingNotificationIds, notificationId)
      }
    },

    async createLocalOrRemoteNotification(data) {
      const notification = await createSystemNotification(data)
      const roleScope = notification.roleScope || data.roleScope || 'user'

      if (this.currentRoleScope && this.currentRoleScope !== roleScope) {
        return notification
      }

      this.setRoleScope(roleScope)
      const existing = this.notifications.find((item) => item.id === notification.id)
      this.notifications = [
        notification,
        ...this.notifications.filter((item) => item.id !== notification.id),
      ]
      if (!notification.isRead && (!existing || existing.isRead)) {
        this.unreadCount += 1
      }
      return notification
    },
  },
})
