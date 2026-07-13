<script setup>
import { computed } from 'vue'

import NotificationItem from './NotificationItem.vue'
import { NOTIFICATION_ACTION_LABELS } from '../../constants/admin-labels'

const props = defineProps({
  id: {
    type: String,
    default: 'notification-popover',
  },
  notifications: {
    type: Array,
    required: true,
  },
  unreadCount: {
    type: Number,
    default: 0,
  },
  activeFilter: {
    type: String,
    default: 'all',
  },
  isLoading: {
    type: Boolean,
    default: false,
  },
  error: {
    type: String,
    default: '',
  },
})

const emit = defineEmits(['filter', 'mark-all-read', 'open', 'read', 'delete'])

const displayError = computed(() =>
  props.error ? 'Không tải được thông báo. Vui lòng thử lại.' : '',
)
</script>

<template>
  <section :id="id" class="notification-popover" role="dialog" aria-label="Thông báo" tabindex="-1">
    <header class="notification-popover__header">
      <div>
        <h2 class="notification-popover__title">Thông báo</h2>
        <p class="notification-popover__meta">{{ unreadCount }} chưa đọc</p>
      </div>

      <div class="notification-popover__actions">
        <button
          v-if="unreadCount > 0"
          type="button"
          :disabled="isLoading"
          @click="emit('mark-all-read')"
        >
          {{ NOTIFICATION_ACTION_LABELS.markAllRead }}
        </button>
      </div>
    </header>

    <div class="notification-popover__tabs" role="tablist" aria-label="Lọc thông báo">
      <button
        type="button"
        :class="{ 'is-active': activeFilter === 'all' }"
        :aria-selected="activeFilter === 'all'"
        @click="emit('filter', 'all')"
      >
        {{ NOTIFICATION_ACTION_LABELS.all }}
      </button>
      <button
        type="button"
        :class="{ 'is-active': activeFilter === 'unread' }"
        :aria-selected="activeFilter === 'unread'"
        @click="emit('filter', 'unread')"
      >
        {{ NOTIFICATION_ACTION_LABELS.unread }}
      </button>
    </div>

    <p v-if="displayError" class="notification-popover__empty" role="alert">{{ displayError }}</p>
    <p v-else-if="isLoading" class="notification-popover__empty" role="status">Đang tải thông báo...</p>
    <p v-else-if="notifications.length === 0" class="notification-popover__empty">
      Bạn chưa có thông báo nào.
    </p>

    <div v-else class="notification-popover__list">
      <NotificationItem
        v-for="notification in notifications"
        :key="notification.id"
        :notification="notification"
        @open="emit('open', $event)"
        @read="emit('read', $event)"
        @delete="emit('delete', $event)"
      />
    </div>
  </section>
</template>
