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
} from '../services/firestore/notification-service'

export { formatUnreadNotificationCount, resolveUnreadCountAfterRead }

function getContext(roleScope) {
  const authStore = useAuthStore()
  return {
    uid: authStore.profile?.uid || authStore.user?.uid || authStore.firebaseUser?.uid || '',
    roleScope: roleScope || (authStore.isAdmin ? 'admin' : 'user'),
  }
}

export const useNotificationStore = defineStore('notification', {
  state: () => ({
    notifications: [],
    unreadCount: 0,
    isLoading: false,
    error: '',
    activeFilter: 'all',
    currentRoleScope: '',
  }),

  getters: {
    visibleNotifications: (state) => (
      state.activeFilter === 'unread'
        ? state.notifications.filter((notification) => !notification.isRead)
        : state.notifications
    ),
  },

  actions: {
    clearError() {
      this.error = ''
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
      this.error = ''
      this.activeFilter = 'all'
    },

    async fetchNotifications(options = {}) {
      const context = getContext(options.roleScope)
      this.setRoleScope(context.roleScope)

      if (!context.uid) {
        this.notifications = []
        this.unreadCount = 0
        return []
      }

      this.isLoading = true
      this.clearError()

      try {
        const [notifications, unreadCount] = await Promise.all([
          listMyNotifications({
            uid: context.uid,
            roleScope: context.roleScope,
            unreadOnly: this.activeFilter === 'unread',
            limitCount: options.limitCount ?? 30,
          }),
          getMyUnreadNotificationCount(context),
        ])

        this.notifications = notifications
        this.unreadCount = unreadCount
        return this.notifications
      } catch (error) {
        this.error = normalizeNotificationError(error)
        throw new Error(this.error)
      } finally {
        this.isLoading = false
      }
    },

    async fetchUnreadCount(options = {}) {
      const context = getContext(options.roleScope)
      this.setRoleScope(context.roleScope)

      if (!context.uid) {
        this.unreadCount = 0
        return 0
      }

      try {
        this.unreadCount = await getMyUnreadNotificationCount(context)
        return this.unreadCount
      } catch (error) {
        this.error = normalizeNotificationError(error)
        return this.unreadCount
      }
    },

    async markAsRead(notificationId, options = {}) {
      const context = getContext(options.roleScope)
      this.setRoleScope(context.roleScope)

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
            ? { ...notification, isRead: true, readAt: new Date().toISOString() }
            : notification
        ))
        this.unreadCount = resolveUnreadCountAfterRead(this.unreadCount, wasUnread)
      } catch (error) {
        this.error = normalizeNotificationError(error)
      }
    },

    async markAllAsRead(options = {}) {
      const context = getContext(options.roleScope)
      this.setRoleScope(context.roleScope)

      try {
        await markAllNotificationsAsRead(context)
        this.notifications = this.notifications.map((notification) => ({
          ...notification,
          isRead: true,
          readAt: notification.readAt || new Date().toISOString(),
        }))
        this.unreadCount = 0
      } catch (error) {
        this.error = normalizeNotificationError(error)
      }
    },

    async deleteNotification(notificationId, options = {}) {
      const context = getContext(options.roleScope)
      this.setRoleScope(context.roleScope)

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
      } catch (error) {
        this.error = normalizeNotificationError(error)
      }
    },

    async createLocalOrRemoteNotification(data) {
      const notification = await createSystemNotification(data)
      const roleScope = notification.roleScope || data.roleScope || 'user'

      if (this.currentRoleScope && this.currentRoleScope !== roleScope) {
        return notification
      }

      this.setRoleScope(roleScope)
      this.notifications = [notification, ...this.notifications]
      if (!notification.isRead) this.unreadCount += 1
      return notification
    },
  },
})
